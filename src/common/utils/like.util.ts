/** Escapes `\`, `%` and `_` so user text matches literally in a LIKE pattern. */
export const escapeLike = (text: string): string =>
  text.replace(/[\\%_]/g, '\\$&');

/** An ILIKE pattern for "contains `text`". */
export const containsPattern = (text: string): string =>
  `%${escapeLike(text)}%`;

/** An ILIKE pattern for "starts with `text`". */
export const prefixPattern = (text: string): string => `${escapeLike(text)}%`;
