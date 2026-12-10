import { slugify } from '../../common/utils/slug.util.js';
import { CatalogErrorCode, CatalogException } from './catalog.errors.js';

export const MAX_SLUG_LENGTH = 200;

/** A slug the admin typed, which must already be one. */
export function checkSlug(slug: string): string {
  if (slug !== slugify(slug) || slug.length === 0) {
    throw new CatalogException(
      CatalogErrorCode.Invalid,
      'slug may have lower-case letters, digits and single hyphens between them',
    );
  }
  return slug;
}

/**
 * A free slug made from the name: `pens`, then `pens-2`, `pens-3`…
 * `taken` lists the used slugs that start with the given text.
 */
export async function slugFromName(
  name: string,
  taken: (base: string) => Promise<string[]>,
): Promise<string> {
  const base = slugify(name).slice(0, MAX_SLUG_LENGTH - 8) || 'item';
  const used = new Set(await taken(base));
  if (!used.has(base)) return base;
  let n = 2;
  while (used.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}
