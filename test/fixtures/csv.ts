import type { StreamableFile } from '@nestjs/common';

/** The lines of an export, the BOM taken off the first. */
export async function csvLines(file: StreamableFile): Promise<string[]> {
  const chunks: Buffer[] = [];
  for await (const chunk of file.getStream()) {
    chunks.push(Buffer.from(chunk as Uint8Array));
  }
  return Buffer.concat(chunks)
    .toString('utf8')
    .replace(/^\uFEFF/, '')
    .split('\r\n');
}
