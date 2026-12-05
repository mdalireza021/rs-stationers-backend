import { Injectable } from '@nestjs/common';
import { CategoryRepository } from './category.repository.js';
import { ManufacturerRepository } from './manufacturer.repository.js';
import { ProductRepository } from './product.repository.js';
import {
  type CatalogKind,
  firstFreeSeName,
  type SeNameUse,
} from './se-name.js';

/** The item a seName is chosen for; `id` is null for a new one. */
export interface SeNameOwner {
  kind: CatalogKind;
  id: number | null;
}

/** An administrator asked for a seName that another catalog item uses. */
export class SeNameTakenError extends Error {
  constructor(
    readonly seName: string,
    readonly usedBy: CatalogKind,
  ) {
    super(`A ${usedBy} uses the seName ${seName}`);
  }
}

/**
 * Keeps seNames unique across products, categories and brands, as
 * nopCommerce's URL records do: they share one URL space
 * (`https://<store>/<seName>`). Deleted items keep their seName.
 *
 * Two administrators saving the same new seName at the same moment, for
 * items of different kinds, can still both get it: the unique index of each
 * collection only covers its own kind.
 */
@Injectable()
export class SeNameService {
  constructor(
    private readonly products: ProductRepository,
    private readonly categories: CategoryRepository,
    private readonly manufacturers: ManufacturerRepository,
  ) {}

  /**
   * The seName for `owner`. One derived from its name becomes the first of
   * `seName`, `seName-2`, `seName-3`, ... that no other item uses, keeping
   * `current` (its stored seName) when that is one of them. One the
   * administrator chose is kept as it is.
   * @throws SeNameTakenError when the administrator chose a seName another
   *   item uses.
   */
  async choose(
    seName: string,
    owner: SeNameOwner,
    { derived, current = null }: { derived: boolean; current?: string | null },
  ): Promise<string> {
    const others = (await this.family(seName)).filter(
      (use) => !(use.kind === owner.kind && use.id === owner.id),
    );
    if (!derived) {
      const user = others.find((use) => use.seName === seName);
      if (user) throw new SeNameTakenError(seName, user.kind);
      return seName;
    }
    return firstFreeSeName(
      seName,
      new Set(others.map((use) => use.seName)),
      current,
    );
  }

  /** Every item, of any kind, whose seName is `base` or `base-<n>`. */
  private async family(base: string): Promise<SeNameUse[]> {
    const [products, categories, manufacturers] = await Promise.all([
      this.products.findSeNameFamily(base),
      this.categories.findSeNameFamily(base),
      this.manufacturers.findSeNameFamily(base),
    ]);
    return [
      ...products.map((use) => ({ kind: 'product' as const, ...use })),
      ...categories.map((use) => ({ kind: 'category' as const, ...use })),
      ...manufacturers.map((use) => ({
        kind: 'manufacturer' as const,
        ...use,
      })),
    ];
  }
}
