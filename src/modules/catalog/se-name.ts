import { escapeRegex } from '../../common/utils/regex.util.js';

/** The kinds of catalog item that have a seName, as the admin API names them. */
export type CatalogKind = 'category' | 'manufacturer' | 'product';

/** A catalog item that uses a seName. */
export interface SeNameUse {
  kind: CatalogKind;
  id: number;
  seName: string;
}

/**
 * Matches `base` and `base-2`, `base-3` and so on: the seNames an item
 * named like `base` may get. Anchored, so PostgreSQL can use the seName index.
 */
export const seNameFamily = (base: string): RegExp =>
  new RegExp(`^${escapeRegex(base)}(-\\d+)?$`);

/**
 * The first of `base`, `base-2`, `base-3`, ... that is not in `taken`; or
 * `current`, when it is one of them and free, so an item keeps its URL.
 */
export function firstFreeSeName(
  base: string,
  taken: ReadonlySet<string>,
  current: string | null = null,
): string {
  if (current !== null && seNameFamily(base).test(current)) {
    if (!taken.has(current)) return current;
  }
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base}-${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}
