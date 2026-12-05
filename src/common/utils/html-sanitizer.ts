import sanitizeHtml from 'sanitize-html';

/**
 * HTML an administrator writes for a page the store shows (a topic): text
 * formatting, headings, lists, tables, links and pictures. Scripts, styles,
 * event handlers, frames and forms are dropped, and links and pictures
 * may only use these schemes. Links that open a new tab get
 * `rel="noopener noreferrer"`.
 */
const CONTENT_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    ...sanitizeHtml.defaults.allowedTags,
    'img',
    'h1',
    'h2',
    'span',
  ],
  allowedAttributes: {
    a: ['href', 'name', 'target', 'title', 'rel'],
    img: ['src', 'alt', 'title', 'width', 'height'],
    td: ['colspan', 'rowspan'],
    th: ['colspan', 'rowspan', 'scope'],
  },
  allowedSchemes: ['http', 'https', 'mailto', 'tel'],
  allowedSchemesByTag: { img: ['https'] },
  allowProtocolRelative: false,
  transformTags: {
    a: (tagName, attribs) => ({
      tagName,
      attribs:
        attribs.target === '_blank'
          ? { ...attribs, rel: 'noopener noreferrer' }
          : attribs,
    }),
  },
};

/** `html` with only what a store page may show; see CONTENT_OPTIONS. */
export const sanitizeContentHtml = (html: string): string =>
  sanitizeHtml(html, CONTENT_OPTIONS).trim();
