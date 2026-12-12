import { Injectable } from '@nestjs/common';
import {
  WidgetZoneRepository,
  type ZoneRow,
} from '../widget-zone/widget-zone.repository.js';
import { isLive } from '../widget-zone/widget-zone-live.js';
import type {
  StorefrontWidgetZoneDto,
  StorefrontWidgetZoneListDto,
  StorefrontWidgetZoneProductsDto,
} from './dto/widget-zone.dto.js';
import { StorefrontProductsService } from './products.service.js';
import {
  StorefrontErrorCode,
  StorefrontException,
} from './storefront.errors.js';

const toZone = (zone: ZoneRow): StorefrontWidgetZoneDto => ({
  ZoneId: zone.zoneId,
  Name: zone.name,
  SystemName: zone.systemName,
  Description: zone.description,
  DisplayOrder: zone.displayOrder,
});

/** The widget zones customers see: active, inside their window. */
@Injectable()
export class StorefrontWidgetZonesService {
  constructor(
    private readonly zones: WidgetZoneRepository,
    private readonly products: StorefrontProductsService,
  ) {}

  async list(): Promise<StorefrontWidgetZoneListDto> {
    const rows = await this.zones.liveZones(new Date());
    return { Items: rows.map(toZone) };
  }

  /**
   * The zone's products that customers can buy, in the zone's order.
   * @throws StorefrontException when there is no such zone, or it is off or outside its window.
   */
  async listProducts(
    systemName: string,
    query: { PageNumber: number; PageSize: number },
  ): Promise<StorefrontWidgetZoneProductsDto> {
    const zone = await this.zones.findBySystemName(systemName);
    if (!zone || !isLive(zone, new Date())) {
      throw new StorefrontException(StorefrontErrorCode.WidgetZoneNotFound);
    }
    return {
      Zone: toZone(zone),
      ...(await this.products.zoneProducts(zone.zoneId, query)),
    };
  }
}
