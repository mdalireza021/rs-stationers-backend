/**
 * The plain-text part of an email, from its HTML: what a mail client shows
 * when it does not show HTML. Blocks are separated by a blank line, table
 * rows are lines with their cells joined (`label: value` for two cells),
 * list items start with `- `, and links show their address: `label: url`
 * when the link is alone on its line (a button), `label (url)` in a
 * sentence. Scripts, styles and the head are left out.
 *
 * It reads the HTML this API writes and sanitized HTML, which are well
 * formed; it is not a general HTML parser.
 */
export function htmlToText(html: string): string {
  const out = new TextWriter();
  let skipped = 0;
  let cell = 0;
  for (const match of html.matchAll(MARKUP)) {
    const [whole, closing, rawName, attributes, text] = match;
    if (text !== undefined) {
      if (skipped === 0) out.text(decodeEntities(text));
      continue;
    }
    if (rawName === undefined) {
      // A comment, or a `<` that starts no tag.
      if (whole === '<' && skipped === 0) out.text('<');
      continue;
    }
    const name = rawName.toLowerCase();
    if (SKIPPED_TAGS.has(name)) {
      skipped = closing ? Math.max(0, skipped - 1) : skipped + 1;
      continue;
    }
    if (skipped > 0) continue;

    if (BLOCK_TAGS.has(name)) {
      out.endBlock();
    } else if (name === 'br') {
      out.endLine();
    } else if (name === 'tr') {
      out.endLine();
      cell = 0;
    } else if (name === 'li') {
      out.endLine();
      if (!closing) out.text('- ');
    } else if ((name === 'td' || name === 'th') && !closing) {
      if (cell++ > 0) out.cellBreak();
    } else if (name === 'a') {
      if (closing) out.closeLink();
      else out.openLink(attribute(attributes, 'href'));
    } else if (name === 'img' && !closing) {
      out.text(attribute(attributes, 'alt'));
    }
  }
  return out.toString();
}

/** A tag (with quoted attribute values), a comment, text, or a lone `<`. */
const MARKUP =
  /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|<!--[\s\S]*?(?:-->|$)|([^<]+)|</g;

/** Tags that start and end a paragraph of text. */
const BLOCK_TAGS = new Set([
  'address',
  'article',
  'aside',
  'blockquote',
  'caption',
  'dd',
  'div',
  'dl',
  'dt',
  'figcaption',
  'figure',
  'footer',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'hr',
  'main',
  'nav',
  'ol',
  'p',
  'pre',
  'section',
  'table',
  'ul',
]);

/** Tags whose content is not text a reader sees. */
const SKIPPED_TAGS = new Set(['head', 'script', 'style', 'template', 'title']);

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

const MAX_CODE_POINT = 0x10ffff;

/** Text with its character references (`&amp;`, `&#39;`, `&#x2014;`) decoded. */
export function decodeEntities(text: string): string {
  return text.replace(
    /&(#[xX][0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g,
    (whole, name: string) => {
      if (!name.startsWith('#')) return NAMED_ENTITIES[name] ?? whole;
      const code =
        name[1] === 'x' || name[1] === 'X'
          ? Number.parseInt(name.slice(2), 16)
          : Number.parseInt(name.slice(1), 10);
      return code > 0 && code <= MAX_CODE_POINT
        ? String.fromCodePoint(code)
        : whole;
    },
  );
}

/** An attribute's value in a tag's attributes, decoded; '' when absent. */
function attribute(attributes: string, name: string): string {
  const match = new RegExp(
    `(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`,
    'i',
  ).exec(attributes);
  return match ? decodeEntities(match[1] ?? match[2] ?? match[3]) : '';
}

interface Link {
  url: string;
  label: string;
}

/** A piece of a line: text, a link, or the break between two table cells. */
type Segment = string | Link | typeof CELL_BREAK;

const CELL_BREAK = Symbol('cell break');

/** Collects lines into blocks, as `htmlToText` walks the HTML. */
class TextWriter {
  private readonly blocks: string[] = [];
  private lines: string[] = [];
  private segments: Segment[] = [];
  private link: Link | null = null;

  text(value: string): void {
    const text = value.replace(/\s+/g, ' ');
    if (this.link) this.link.label += text;
    else this.segments.push(text);
  }

  openLink(url: string): void {
    this.link = { url, label: '' };
    this.segments.push(this.link);
  }

  closeLink(): void {
    this.link = null;
  }

  cellBreak(): void {
    this.link = null;
    this.segments.push(CELL_BREAK);
  }

  endLine(): void {
    this.link = null;
    const line = renderLine(this.segments);
    this.segments = [];
    if (line !== '') this.lines.push(line);
  }

  endBlock(): void {
    this.endLine();
    if (this.lines.length > 0) this.blocks.push(this.lines.join('\n'));
    this.lines = [];
  }

  toString(): string {
    this.endBlock();
    return this.blocks.join('\n\n');
  }
}

/** A line's text: its cells joined, its links with their addresses. */
function renderLine(segments: readonly Segment[]): string {
  const content = segments.filter(
    (segment) => typeof segment !== 'string' || segment.trim() !== '',
  );
  const alone = content.length === 1 && isLink(content[0]);
  const cells: string[] = [''];
  for (const segment of segments) {
    if (segment === CELL_BREAK) cells.push('');
    else
      cells[cells.length - 1] +=
        typeof segment === 'string' ? segment : linkText(segment, alone);
  }
  const filled = cells
    .map((text) => text.replace(/ {2,}/g, ' ').trim())
    .filter((text) => text !== '');
  return filled.join(cells.length === 2 ? ': ' : ' | ');
}

const isLink = (segment: Segment | undefined): segment is Link =>
  typeof segment === 'object';

/** A link as text: `label: url` alone on its line, else `label (url)`. */
function linkText(link: Link, alone: boolean): string {
  const label = link.label.trim();
  const address = link.url.replace(/^(?:mailto|tel):/i, '');
  if (link.url === '' || label === link.url || label === address) {
    return link.label;
  }
  if (label === '') return ` ${address} `;
  if (alone) return `${label}: ${link.url}`;
  const before = /^\s/.test(link.label) ? ' ' : '';
  const after = /\s$/.test(link.label) ? ' ' : '';
  return `${before}${label} (${link.url})${after}`;
}
