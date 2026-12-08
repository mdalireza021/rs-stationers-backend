import sanitizeHtml from 'sanitize-html';

/** Links that open a new tab get `rel="noopener noreferrer"`. */
const SAFE_NEW_TAB_LINKS: sanitizeHtml.IOptions['transformTags'] = {
  a: (tagName, attribs) => ({
    tagName,
    attribs:
      attribs.target === '_blank'
        ? { ...attribs, rel: 'noopener noreferrer' }
        : attribs,
  }),
};

const LINK_ATTRIBUTES = ['href', 'name', 'target', 'title', 'rel'];
const IMAGE_ATTRIBUTES = ['src', 'alt', 'title', 'width', 'height'];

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
    a: LINK_ATTRIBUTES,
    img: IMAGE_ATTRIBUTES,
    td: ['colspan', 'rowspan'],
    th: ['colspan', 'rowspan', 'scope'],
  },
  allowedSchemes: ['http', 'https', 'mailto', 'tel'],
  allowedSchemesByTag: { img: ['https'] },
  allowProtocolRelative: false,
  transformTags: SAFE_NEW_TAB_LINKS,
};

/** `html` with only what a store page may show; see CONTENT_OPTIONS. */
export const sanitizeContentHtml = (html: string): string =>
  sanitizeHtml(html, CONTENT_OPTIONS).trim();

/**
 * A CSS value an email may use: words, numbers, units, colours, commas and
 * quotes, or an `rgb()` / `hsl()` colour. No `url(...)` or `expression(...)`.
 */
const CSS_VALUE = [/^[-#.,%\s\w"']+$/, /^(?:rgba?|hsla?)\([\d\s.,%]+\)$/i];

/** The inline styles emails may keep: layout, spacing, borders and type. */
const EMAIL_STYLE_PROPERTIES = [
  'background',
  'background-color',
  'border',
  'border-bottom',
  'border-collapse',
  'border-left',
  'border-radius',
  'border-right',
  'border-top',
  'color',
  'display',
  'font-family',
  'font-size',
  'font-style',
  'font-weight',
  'height',
  'line-height',
  'margin',
  'margin-bottom',
  'margin-left',
  'margin-right',
  'margin-top',
  'max-width',
  'padding',
  'padding-bottom',
  'padding-left',
  'padding-right',
  'padding-top',
  'text-align',
  'text-decoration',
  'vertical-align',
  'white-space',
  'width',
];

/**
 * HTML an administrator writes for an email (a message template): what a
 * store page may hold, plus inline styles and the table attributes email
 * layouts use, since email clients ignore style sheets. Style values that
 * load something (`url(...)`) are dropped.
 */
const EMAIL_OPTIONS: sanitizeHtml.IOptions = {
  ...CONTENT_OPTIONS,
  allowedAttributes: {
    '*': ['style', 'align'],
    a: LINK_ATTRIBUTES,
    img: IMAGE_ATTRIBUTES,
    table: ['role', 'width', 'border', 'cellpadding', 'cellspacing'],
    td: ['colspan', 'rowspan', 'width', 'valign'],
    th: ['colspan', 'rowspan', 'scope', 'width', 'valign'],
  },
  allowedStyles: {
    '*': Object.fromEntries(
      EMAIL_STYLE_PROPERTIES.map((property) => [property, CSS_VALUE]),
    ),
  },
};

/** `html` with only what an email may show; see EMAIL_OPTIONS. */
export const sanitizeEmailHtml = (html: string): string =>
  sanitizeHtml(html, EMAIL_OPTIONS).trim();
