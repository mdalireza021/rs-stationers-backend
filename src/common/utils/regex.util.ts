/** Text to match literally in a regular expression, e.g. a search box value. */
export const escapeRegex = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
