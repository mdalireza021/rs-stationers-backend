import { inflateSync } from 'node:zlib';

/** The deflated streams of a PDF, such as its pages' drawing commands. */
const streams = (pdf: Buffer): string[] =>
  [...pdf.toString('latin1').matchAll(/stream\n([\s\S]*?)\nendstream/g)].map(
    ([, body]) => inflateSync(Buffer.from(body, 'latin1')).toString('latin1'),
  );

/**
 * The text of a PDF drawn with the built-in fonts, one drawn line per row.
 * Enough to check what pdfkit wrote; not a general PDF reader.
 */
export const pdfText = (pdf: Buffer): string =>
  streams(pdf)
    .flatMap((stream) => [...stream.matchAll(/\[([^\]]*)\] TJ/g)])
    .map(([, parts]) =>
      [...parts.matchAll(/<([0-9a-f]*)>/g)]
        .map(([, hex]) => Buffer.from(hex, 'hex').toString('latin1'))
        .join(''),
    )
    .join('\n');

export const pdfPageCount = (pdf: Buffer): number =>
  pdf.toString('latin1').match(/\/Type \/Page\b/g)?.length ?? 0;
