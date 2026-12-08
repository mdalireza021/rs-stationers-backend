import type { EmailContent, StoreIdentity } from './email-message.js';
import { htmlToText } from './html-to-text.js';

const HTML_ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Text made safe to put in HTML, including attribute values. */
export const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);

/** A row of a table: a label and its value, e.g. an item and its price. */
export type EmailRow = readonly [label: string, value: string];

/**
 * An email's body. Every string is plain text: `renderEmail` escapes it for
 * the HTML version, so names and notes customers typed cannot inject markup.
 */
export interface EmailBody {
  heading: string;
  paragraphs: readonly string[];
  /** Rows shown as a two-column table, e.g. items and totals. */
  rows?: readonly EmailRow[];
  /** Rows shown in bold below `rows`, e.g. the order total. */
  totalRows?: readonly EmailRow[];
  /** A button, e.g. a link to reset the password. */
  action?: { label: string; url: string };
  /** Paragraphs after the table and button. */
  closing?: readonly string[];
}

/** The inline styles of the layout's parts, for templates to match. */
export const EMAIL_STYLES = {
  heading: 'font-size:20px;margin:0 0 16px',
  paragraph: 'margin:0 0 16px',
  table: 'width:100%;border-collapse:collapse;margin:0 0 16px',
  button:
    'display:inline-block;padding:10px 18px;background:#1565c0;color:#fff;text-decoration:none;border-radius:4px',
} as const;

const CELL_STYLE = 'padding:6px 8px;border-bottom:1px solid #eee';
const VALUE_CELL_STYLE = `${CELL_STYLE};text-align:right;white-space:nowrap`;
const BOLD = ';font-weight:bold';

/** A heading, `text` escaped. */
export const headingHtml = (text: string): string =>
  `<h1 style="${EMAIL_STYLES.heading}">${escapeHtml(text)}</h1>`;

/** A paragraph, `text` escaped. */
export const paragraphHtml = (text: string): string =>
  `<p style="${EMAIL_STYLES.paragraph}">${escapeHtml(text)}</p>`;

/** A button that opens `url`; both escaped. */
export const buttonHtml = (label: string, url: string): string =>
  `<p style="${EMAIL_STYLES.paragraph}"><a href="${escapeHtml(url)}" style="${EMAIL_STYLES.button}">${escapeHtml(label)}</a></p>`;

const rowHtml = ([label, value]: EmailRow, bold: boolean): string => {
  const weight = bold ? BOLD : '';
  return `<tr><td style="${CELL_STYLE}${weight}">${escapeHtml(label)}</td><td style="${VALUE_CELL_STYLE}${weight}">${escapeHtml(value)}</td></tr>`;
};

/** A two-column table of `rows`, then `totalRows` in bold; '' for none. */
export function emailTable(
  rows: readonly EmailRow[],
  totalRows: readonly EmailRow[] = [],
): string {
  if (rows.length + totalRows.length === 0) return '';
  return `<table role="presentation" style="${EMAIL_STYLES.table}">${[
    ...rows.map((r) => rowHtml(r, false)),
    ...totalRows.map((r) => rowHtml(r, true)),
  ].join('')}</table>`;
}

/** The HTML of a body, inside the layout: heading, text, table, button. */
export function bodyHtml(body: EmailBody): string {
  return [
    headingHtml(body.heading),
    ...body.paragraphs.map(paragraphHtml),
    emailTable(body.rows ?? [], body.totalRows ?? []),
    body.action ? buttonHtml(body.action.label, body.action.url) : '',
    ...(body.closing ?? []).map(paragraphHtml),
  ].join('');
}

/** The line every email ends with: the store's name and website. */
const signatureOf = (store: StoreIdentity): string =>
  `${store.name}${store.websiteUrl ? ` · ${store.websiteUrl}` : ''}`;

/**
 * A whole HTML email: `innerHtml`, which must be safe, in the store's one
 * simple, inline-styled layout, signed with the store's name.
 */
export function renderLayout(
  store: StoreIdentity,
  subject: string,
  innerHtml: string,
): string {
  return [
    '<!DOCTYPE html>',
    `<html><head><meta charset="utf-8"><title>${escapeHtml(subject)}</title></head>`,
    '<body style="margin:0;padding:24px;background:#f5f5f5;font-family:Arial,Helvetica,sans-serif;color:#222;font-size:14px;line-height:1.5">',
    '<div style="max-width:600px;margin:0 auto;background:#fff;padding:24px;border-radius:6px">',
    innerHtml,
    `<p style="margin:24px 0 0;color:#777;font-size:12px">${escapeHtml(signatureOf(store))}</p>`,
    '</div></body></html>',
  ].join('');
}

/** The email of `innerHtml` (safe HTML): in the layout, and as plain text. */
export function renderEmailHtml(
  store: StoreIdentity,
  subject: string,
  innerHtml: string,
): EmailContent {
  const text = htmlToText(innerHtml);
  const signature = signatureOf(store);
  return {
    subject,
    html: renderLayout(store, subject, innerHtml),
    text: text === '' ? signature : `${text}\n\n${signature}`,
  };
}

/** The email in HTML (one simple, inline-styled layout) and plain text. */
export function renderEmail(
  store: StoreIdentity,
  subject: string,
  body: EmailBody,
): EmailContent {
  return renderEmailHtml(store, subject, bodyHtml(body));
}
