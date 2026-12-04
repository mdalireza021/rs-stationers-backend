/**
 * Masks credentials embedded in connection strings
 * (e.g. `mongodb+srv://user:secret@host` -> `mongodb+srv://***@host`).
 */
export function redactCredentials(text: string): string {
  return text.replace(/([a-z][a-z0-9+.-]*:\/\/)[^@/\s]+@/gi, '$1***@');
}
