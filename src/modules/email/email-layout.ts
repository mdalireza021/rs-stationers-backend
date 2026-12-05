import type { EmailContent, StoreIdentity } from './email-message.js';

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

const paragraph = (text: string): string =>
  `<p style="margin:0 0 16px">${escapeHtml(text)}</p>`;

const row = ([label, value]: EmailRow, bold: boolean): string => {
  const weight = bold ? 'font-weight:bold;' : '';
  return `<tr><td style="padding:6px 8px;border-bottom:1px solid #eee;${weight}">${escapeHtml(label)}</td><td style="padding:6px 8px;border-bottom:1px solid #eee;text-align:right;white-space:nowrap;${weight}">${escapeHtml(value)}</td></tr>`;
};

const textRows = (rows: readonly EmailRow[]): string[] =>
  rows.map(([label, value]) => `${label}: ${value}`);

/** The email in HTML (one simple, inline-styled layout) and plain text. */
export function renderEmail(
  store: StoreIdentity,
  subject: string,
  body: EmailBody,
): EmailContent {
  const rows = body.rows ?? [];
  const totalRows = body.totalRows ?? [];
  const closing = body.closing ?? [];
  const signature = `${store.name}${store.websiteUrl ? ` · ${store.websiteUrl}` : ''}`;

  const table =
    rows.length + totalRows.length > 0
      ? `<table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 16px">${[
          ...rows.map((r) => row(r, false)),
          ...totalRows.map((r) => row(r, true)),
        ].join('')}</table>`
      : '';
  const button = body.action
    ? `<p style="margin:0 0 16px"><a href="${escapeHtml(body.action.url)}" style="display:inline-block;padding:10px 18px;background:#1565c0;color:#fff;text-decoration:none;border-radius:4px">${escapeHtml(body.action.label)}</a></p>`
    : '';

  const html = [
    '<!DOCTYPE html>',
    `<html><head><meta charset="utf-8"><title>${escapeHtml(subject)}</title></head>`,
    '<body style="margin:0;padding:24px;background:#f5f5f5;font-family:Arial,Helvetica,sans-serif;color:#222;font-size:14px;line-height:1.5">',
    '<div style="max-width:600px;margin:0 auto;background:#fff;padding:24px;border-radius:6px">',
    `<h1 style="font-size:20px;margin:0 0 16px">${escapeHtml(body.heading)}</h1>`,
    ...body.paragraphs.map(paragraph),
    table,
    button,
    ...closing.map(paragraph),
    `<p style="margin:24px 0 0;color:#777;font-size:12px">${escapeHtml(signature)}</p>`,
    '</div></body></html>',
  ].join('');

  const text = [
    body.heading,
    '',
    ...body.paragraphs.flatMap((p) => [p, '']),
    ...(rows.length + totalRows.length > 0
      ? [...textRows(rows), ...textRows(totalRows), '']
      : []),
    ...(body.action ? [`${body.action.label}: ${body.action.url}`, ''] : []),
    ...closing.flatMap((p) => [p, '']),
    signature,
  ].join('\n');

  return { subject, html, text };
}
