/**
 * A URL slug in any script: `Back to School` → `back-to-school`,
 * `স্কুল ব্যাগ` → `স্কুল-ব্যাগ`. Letters (with their combining marks, which
 * Bangla needs) and digits are kept; everything else becomes one hyphen.
 */
export const slugify = (text: string): string =>
  text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
