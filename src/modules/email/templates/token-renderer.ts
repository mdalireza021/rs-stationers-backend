import { sanitizeEmailHtml } from '../../../common/utils/html-sanitizer.js';
import { escapeHtml, renderEmailHtml } from '../email-layout.js';
import type {
  EmailContent,
  MessageTokens,
  StoreIdentity,
  TokenValue,
} from '../email-message.js';
import { htmlToText } from '../html-to-text.js';

/** A token as templates write it: `%Order.OrderNumber%`, `%Store.Name%`. */
const TOKEN = /%([A-Za-z][A-Za-z0-9]*(?:\.[A-Za-z][A-Za-z0-9]*)+)%/g;

/** How a template writes the token named `name`. */
export const tokenText = (name: string): string => `%${name}%`;

/** The names of the tokens `text` uses, each once, in order. */
export function tokensIn(text: string): string[] {
  return [...new Set(Array.from(text.matchAll(TOKEN), (match) => match[1]))];
}

/** A token's value as plain text. */
export const plainText = (value: TokenValue): string =>
  typeof value === 'string' ? value : htmlToText(value.html);

const valueOf = (tokens: MessageTokens, name: string): TokenValue | null =>
  Object.hasOwn(tokens, name) ? tokens[name] : null;

/**
 * A subject with its tokens filled in, on one line. Tokens without a value
 * are left as they are written.
 */
export function renderSubject(subject: string, tokens: MessageTokens): string {
  return subject
    .replace(TOKEN, (whole, name: string) => {
      const value = valueOf(tokens, name);
      return value === null ? whole : plainText(value);
    })
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * A body (sanitized HTML) with its tokens filled in. In text, a text value
 * is escaped and an HTML value (the items table) goes in as it is; inside a
 * tag, such as a link's address, every value goes in as escaped text.
 * Tokens without a value are left as they are written.
 */
export function renderBody(html: string, tokens: MessageTokens): string {
  return html.replace(/(<[^>]*>)|([^<]+)/g, (whole, tag?: string) =>
    whole.replace(TOKEN, (token, name: string) => {
      const value = valueOf(tokens, name);
      if (value === null) return token;
      if (typeof value === 'string') return escapeHtml(value);
      return tag ? escapeHtml(plainText(value)) : value.html;
    }),
  );
}

/** What an administrator saved for an email. */
export interface TemplateText {
  subject: string;
  body: string;
}

/**
 * The email a template makes with these token values: the body filled in,
 * sanitized again (so a value cannot add a script or a `javascript:` link),
 * then put in the store's layout. Null when the subject or the body comes
 * out empty, so the coded email goes instead.
 */
export function composeEmail(
  template: TemplateText,
  tokens: MessageTokens,
  store: StoreIdentity,
): EmailContent | null {
  const subject = renderSubject(template.subject, tokens);
  const inner = sanitizeEmailHtml(renderBody(template.body, tokens));
  if (subject === '' || inner === '') return null;
  return renderEmailHtml(store, subject, inner);
}
