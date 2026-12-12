import { Injectable } from '@nestjs/common';
import { totalPages } from '../../common/paging.js';
import { slugify } from '../../common/utils/slug.util.js';
import { isDuplicateKeyOn } from '../../database/duplicate-key.js';
import { TransactionRunner } from '../../database/transaction-runner.js';
import type { Executor } from '../attributes/attribute.repository.js';
import type { ProductQueryDto } from '../product-management/dto/product.dto.js';
import type { ProductRow } from '../product-management/product.repository.js';
import { ProductsService } from '../product-management/products.service.js';
import type { AdminPageQueryDto } from '../../common/dto/admin-page-query.dto.js';
import type {
  CreateWidgetZoneDto,
  UpdateWidgetZoneDto,
  WidgetZoneCandidatePageDto,
  WidgetZoneContentDto,
  WidgetZoneDto,
  WidgetZoneListQueryDto,
  WidgetZonePageDto,
  WidgetZoneProductDto,
  WidgetZoneProductPageDto,
} from './dto/widget-zone.dto.js';
import { DEFAULT_ZONES } from './default-zones.js';
import {
  MAX_PRODUCTS_PER_ZONE,
  MAX_SYSTEM_NAME_LENGTH,
  MAX_ZONES,
  SYSTEM_NAME_PATTERN,
} from './widget-zone.constants.js';
import {
  WidgetZoneErrorCode as Code,
  WidgetZoneException,
} from './widget-zone.errors.js';
import { isLive } from './widget-zone-live.js';
import {
  type ZoneInput,
  type ZoneProductRow,
  type ZoneRow,
  WidgetZoneRepository,
} from './widget-zone.repository.js';

const toZoneDto = (
  zone: ZoneRow,
  counts: { productCount: number; unavailableCount: number } | undefined,
  at: Date,
): WidgetZoneDto => ({
  zoneId: zone.zoneId,
  name: zone.name,
  systemName: zone.systemName,
  description: zone.description,
  isActive: zone.isActive,
  isLive: isLive(zone, at),
  displayOrder: zone.displayOrder,
  startsAt: zone.startsAt?.toISOString() ?? null,
  endsAt: zone.endsAt?.toISOString() ?? null,
  productCount: counts?.productCount ?? 0,
  unavailableCount: counts?.unavailableCount ?? 0,
  createdAt: zone.createdAt.toISOString(),
  updatedAt: zone.updatedAt.toISOString(),
});

const countsOf = (members: ZoneProductRow[]) => ({
  productCount: members.length,
  unavailableCount: members.filter((m) => m.product.status !== 'ACTIVE').length,
});

const listed = (ids: number[]): string => ids.join(', ');

/** Widget zones and their products, for administrators. */
@Injectable()
export class WidgetZoneAdminService {
  constructor(
    private readonly zones: WidgetZoneRepository,
    private readonly products: ProductsService,
    private readonly transactions: TransactionRunner,
  ) {}

  // Zones.

  /** @throws WidgetZoneException when the name or system name is taken, the window is wrong, or there are too many zones. */
  async create(form: CreateWidgetZoneDto): Promise<WidgetZoneDto> {
    const input: ZoneInput = {
      name: form.name,
      systemName: '',
      description: form.description ?? null,
      isActive: form.isActive ?? true,
      displayOrder: form.displayOrder ?? 0,
      startsAt: form.startsAt ?? null,
      endsAt: form.endsAt ?? null,
    };
    checkWindow(input.startsAt, input.endsAt);
    if ((await this.zones.countZones()) >= MAX_ZONES) {
      throw new WidgetZoneException(Code.TooManyZones);
    }
    const zoneId = await this.zones.nextId();
    input.systemName =
      form.systemName ?? (await this.freeSystemName(form.name, zoneId));
    try {
      const zone = await this.zones.insert(zoneId, input);
      return toZoneDto(zone, undefined, new Date());
    } catch (error) {
      throw translated(error);
    }
  }

  async list(query: WidgetZoneListQueryDto): Promise<WidgetZonePageDto> {
    const { rows, total } = await this.zones.page(query);
    const counts = await this.zones.counts(rows.map((row) => row.zoneId));
    const at = new Date();
    return {
      pageNumber: query.pageNumber,
      pageSize: query.pageSize,
      totalCount: total,
      totalPages: totalPages(total, query.pageSize),
      items: rows.map((row) => toZoneDto(row, counts.get(row.zoneId), at)),
    };
  }

  /** @throws WidgetZoneException when there is no such zone. */
  async get(zoneId: number): Promise<WidgetZoneDto> {
    return this.zoneDto(zoneId, await this.require(zoneId));
  }

  /** @throws WidgetZoneException when there is no such zone, a name is taken, or the window is wrong. */
  async update(
    zoneId: number,
    form: UpdateWidgetZoneDto,
  ): Promise<WidgetZoneDto> {
    const current = await this.require(zoneId);
    const changes: Partial<ZoneInput> = {};
    if (form.name != null) changes.name = form.name;
    if (form.systemName != null) changes.systemName = form.systemName;
    if (form.description !== undefined) changes.description = form.description;
    if (form.displayOrder != null) changes.displayOrder = form.displayOrder;
    if (form.startsAt !== undefined) changes.startsAt = form.startsAt;
    if (form.endsAt !== undefined) changes.endsAt = form.endsAt;
    checkWindow(
      changes.startsAt === undefined ? current.startsAt : changes.startsAt,
      changes.endsAt === undefined ? current.endsAt : changes.endsAt,
    );
    try {
      const zone = await this.zones.update(zoneId, changes);
      if (!zone) throw notFound(zoneId);
      return this.zoneDto(zoneId, zone);
    } catch (error) {
      throw translated(error);
    }
  }

  /** Switches the zone on or off; its products stay. */
  async setStatus(zoneId: number, isActive: boolean): Promise<WidgetZoneDto> {
    const zone = await this.zones.update(zoneId, { isActive });
    if (!zone) throw notFound(zoneId);
    return this.zoneDto(zoneId, zone);
  }

  /** Deletes the zone and its product list (the products stay). */
  async delete(zoneId: number): Promise<void> {
    if (!(await this.zones.delete(zoneId))) throw notFound(zoneId);
  }

  /** Sets the order of the zones: `zoneIds` must list every zone once. */
  async reorderZones(zoneIds: number[]): Promise<WidgetZoneDto[]> {
    await this.transactions.run(async (tx) => {
      const existing = await this.zones.allIds(tx, true);
      const same =
        existing.length === zoneIds.length &&
        existing.every((id) => zoneIds.includes(id));
      if (!same) {
        throw new WidgetZoneException(
          Code.OrderMismatch,
          `zoneIds must list each of the ${existing.length} zones once: ${listed(existing)}`,
        );
      }
      await this.zones.setDisplayOrders(zoneIds, tx);
    });
    const rows = await this.zones.all();
    const counts = await this.zones.counts(rows.map((row) => row.zoneId));
    const at = new Date();
    return rows.map((row) => toZoneDto(row, counts.get(row.zoneId), at));
  }

  /**
   * Adds the starter zones that are missing (by system name or name), active
   * and empty. Existing zones are never changed. Returns the system names added.
   */
  async insertMissingDefaults(): Promise<string[]> {
    const added: string[] = [];
    for (const [index, zone] of DEFAULT_ZONES.entries()) {
      if (await this.zones.findBySystemName(zone.systemName)) continue;
      try {
        await this.create({ ...zone, displayOrder: index });
        added.push(zone.systemName);
      } catch (error) {
        // A zone of that name already exists under another system name.
        if (!isConflict(error)) throw error;
      }
    }
    return added;
  }

  // Products of a zone.

  /** The zone's products in display order, a page at a time. */
  async listProducts(
    zoneId: number,
    query: AdminPageQueryDto,
  ): Promise<WidgetZoneProductPageDto> {
    const zone = await this.require(zoneId);
    const skip = (query.pageNumber - 1) * query.pageSize;
    const [rows, counts] = await Promise.all([
      this.zones.members(zoneId, undefined, { skip, take: query.pageSize }),
      this.zones.counts([zoneId]),
    ]);
    const total = counts.get(zone.zoneId)?.productCount ?? 0;
    return {
      pageNumber: query.pageNumber,
      pageSize: query.pageSize,
      totalCount: total,
      totalPages: totalPages(total, query.pageSize),
      items: await this.toProductDtos(rows, skip),
    };
  }

  /**
   * Adds products at the end, in the order given.
   * @throws WidgetZoneException for an unknown or deleted product (404), a product the zone already holds (409) or a zone that would pass its limit (409).
   */
  addProducts(
    zoneId: number,
    productIds: number[],
  ): Promise<WidgetZoneContentDto> {
    return this.change(zoneId, async (current, tx) => {
      const wanted = await this.existing(productIds, tx);
      const held = current.filter((m) => productIds.includes(m.product.code));
      if (held.length > 0) {
        throw new WidgetZoneException(
          Code.ProductAlreadyAssigned,
          ...held.map(
            (m) => `Product ${m.product.code} is already in this zone`,
          ),
        );
      }
      return [...current.map((m) => m.product), ...wanted];
    });
  }

  /** @throws WidgetZoneException for a product the zone does not hold (404). */
  removeProducts(
    zoneId: number,
    productIds: number[],
  ): Promise<WidgetZoneContentDto> {
    return this.change(zoneId, (current) => {
      this.requireAssigned(current, productIds);
      return current
        .map((m) => m.product)
        .filter((product) => !productIds.includes(product.code));
    });
  }

  /** Replaces the whole list, in the order given; an empty list empties the zone. */
  replaceProducts(
    zoneId: number,
    productIds: number[],
  ): Promise<WidgetZoneContentDto> {
    return this.change(zoneId, (_current, tx) => this.existing(productIds, tx));
  }

  /**
   * Puts the products in a new order.
   * @throws WidgetZoneException unless `productIds` is exactly what the zone holds.
   */
  reorderProducts(
    zoneId: number,
    productIds: number[],
  ): Promise<WidgetZoneContentDto> {
    return this.change(zoneId, (current) => {
      const held = current.map((m) => m.product);
      const same =
        held.length === productIds.length &&
        held.every((product) => productIds.includes(product.code));
      if (!same) {
        throw new WidgetZoneException(
          Code.OrderMismatch,
          `productIds must list each of the zone's ${held.length} products once: ${listed(held.map((p) => p.code))}`,
        );
      }
      return productIds.map((code) =>
        held.find((product) => product.code === code)!,
      );
    });
  }

  /** Moves one product to `position` (past the end means last). */
  moveProduct(
    zoneId: number,
    productId: number,
    position: number,
  ): Promise<WidgetZoneContentDto> {
    return this.change(zoneId, (current) => {
      this.requireAssigned(current, [productId]);
      const rest = current
        .map((m) => m.product)
        .filter((product) => product.code !== productId);
      const moved = current.find((m) => m.product.code === productId)!.product;
      rest.splice(Math.min(position, rest.length), 0, moved);
      return rest;
    });
  }

  /**
   * Products to choose from: the product list's search and filters, each
   * marked with whether the zone holds it.
   */
  async candidates(
    zoneId: number,
    query: ProductQueryDto,
  ): Promise<WidgetZoneCandidatePageDto> {
    await this.require(zoneId);
    const page = await this.products.list(query);
    const held = await this.zones.assignedCodes(
      zoneId,
      page.items.map((item) => item.productId),
    );
    return {
      pageNumber: query.pageNumber,
      pageSize: query.pageSize,
      totalCount: page.totalCount,
      totalPages: totalPages(page.totalCount, query.pageSize),
      items: page.items.map((item) => ({
        ...item,
        assigned: held.has(item.productId),
      })),
    };
  }

  // Helpers.

  /**
   * Runs one edit of a zone's list under a lock on the zone: `edit` gets
   * the current products and returns the list the zone should hold.
   */
  private async change(
    zoneId: number,
    edit: (
      current: ZoneProductRow[],
      tx: Executor,
    ) => ProductRow[] | Promise<ProductRow[]>,
  ): Promise<WidgetZoneContentDto> {
    await this.transactions.run(async (tx) => {
      if (!(await this.zones.find(zoneId, tx, true))) throw notFound(zoneId);
      const current = await this.zones.members(zoneId, tx);
      const target = await edit(current, tx);
      if (target.length > MAX_PRODUCTS_PER_ZONE) {
        throw new WidgetZoneException(
          Code.Full,
          `A zone holds at most ${MAX_PRODUCTS_PER_ZONE} products`,
        );
      }
      await this.zones.writeList(
        zoneId,
        target.map((product) => product.id),
        tx,
      );
    });
    return this.content(zoneId);
  }

  private async content(zoneId: number): Promise<WidgetZoneContentDto> {
    const zone = await this.require(zoneId);
    const members = await this.zones.members(zoneId);
    return {
      zone: toZoneDto(zone, countsOf(members), new Date()),
      products: await this.toProductDtos(members, 0),
    };
  }

  private async toProductDtos(
    rows: ZoneProductRow[],
    firstPosition: number,
  ): Promise<WidgetZoneProductDto[]> {
    const items = await this.products.toListItems(rows.map((r) => r.product));
    return items.map((item, index) => ({
      ...item,
      position: firstPosition + index,
      isAvailable: item.status === 'ACTIVE',
      assignedAt: rows[index].assignedAt.toISOString(),
    }));
  }

  /** The products with these public ids, in that order. */
  private async existing(
    codes: number[],
    executor: Executor,
  ): Promise<ProductRow[]> {
    const rows = await this.zones.productsByCode(codes, executor);
    const missing = codes.filter((code) => !rows.some((r) => r.code === code));
    if (missing.length > 0) {
      throw new WidgetZoneException(
        Code.ProductNotFound,
        ...missing.map(
          (code) => `Product ${code} does not exist or was deleted`,
        ),
      );
    }
    return codes.map((code) => rows.find((r) => r.code === code)!);
  }

  private requireAssigned(current: ZoneProductRow[], codes: number[]): void {
    const absent = codes.filter(
      (code) => !current.some((m) => m.product.code === code),
    );
    if (absent.length > 0) {
      throw new WidgetZoneException(
        Code.ProductNotAssigned,
        ...absent.map((code) => `Product ${code} is not in this zone`),
      );
    }
  }

  private async require(zoneId: number): Promise<ZoneRow> {
    const zone = await this.zones.find(zoneId);
    if (!zone) throw notFound(zoneId);
    return zone;
  }

  private async zoneDto(zoneId: number, zone: ZoneRow): Promise<WidgetZoneDto> {
    const counts = await this.zones.counts([zoneId]);
    return toZoneDto(zone, counts.get(zoneId), new Date());
  }

  /** `featured-products` from "Featured products"; `zone-7` when the name has no Latin letters or digits. */
  private async freeSystemName(name: string, zoneId: number): Promise<string> {
    const ascii = slugify(name)
      .replace(/[^a-z0-9-]+/g, '')
      .replace(/-{2,}/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, MAX_SYSTEM_NAME_LENGTH - 8);
    const base = SYSTEM_NAME_PATTERN.test(ascii) ? ascii : `zone-${zoneId}`;
    const used = new Set(await this.zones.systemNamesLike(base));
    if (!used.has(base)) return base;
    let n = 2;
    while (used.has(`${base}-${n}`)) n++;
    return `${base}-${n}`;
  }
}

const isConflict = (error: unknown): boolean =>
  error instanceof WidgetZoneException && error.getStatus() === 409;

const notFound = (zoneId: number): WidgetZoneException =>
  new WidgetZoneException(Code.NotFound, `There is no widget zone ${zoneId}`);

function checkWindow(startsAt: Date | null, endsAt: Date | null): void {
  if (startsAt && endsAt && endsAt <= startsAt) {
    throw new WidgetZoneException(
      Code.Invalid,
      'endsAt must be after startsAt',
    );
  }
}

/** What two requests can race past the checks, from the database's last word. */
function translated(error: unknown): unknown {
  if (isDuplicateKeyOn(error, 'widget_zones_name_uq')) {
    return new WidgetZoneException(Code.NameInUse);
  }
  if (isDuplicateKeyOn(error, 'widget_zones_system_name_uq')) {
    return new WidgetZoneException(Code.SystemNameInUse);
  }
  return error;
}
