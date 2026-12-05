import type { Model } from 'mongoose';

/** A collection whose schema indexes `db:indexes` builds. */
export interface IndexSyncTarget {
  model: Pick<Model<unknown>, 'createIndexes' | 'listIndexes' | 'collection'>;
  /** Readies its documents first, e.g. what a new unique index needs. */
  prepare?: () => Promise<void>;
  /** Indexes newer ones replaced: dropped once those are built. */
  replaced?: readonly string[];
}

/** How one collection's indexes went. */
export type IndexSyncResult =
  | { collection: string; indexes: string[] }
  | { collection: string; error: string };

interface Log {
  log(message: string): void;
  error(message: string): void;
}

const indexNames = async (model: IndexSyncTarget['model']): Promise<string[]> =>
  ((await model.listIndexes()) as { name?: string }[]).flatMap(
    (index) => index.name ?? [],
  );

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * Builds the declared indexes of every target, one collection at a time,
 * and drops the ones they replaced. A failure is logged and the rest still
 * run, so one bad collection does not hide the state of the others.
 */
export async function syncIndexesOf(
  targets: readonly IndexSyncTarget[],
  logger: Log,
): Promise<IndexSyncResult[]> {
  const results: IndexSyncResult[] = [];
  for (const { model, prepare, replaced = [] } of targets) {
    const collection = model.collection.collectionName;
    try {
      await prepare?.();
      await model.createIndexes();
      const existing = await indexNames(model);
      for (const name of replaced.filter((index) => existing.includes(index))) {
        await model.collection.dropIndex(name);
        logger.log(
          `${collection}: dropped ${name}, which a newer index replaced`,
        );
      }
      const indexes = await indexNames(model);
      logger.log(`${collection}: ${indexes.join(', ')}`);
      results.push({ collection, indexes });
    } catch (error) {
      logger.error(`${collection}: ${messageOf(error)}`);
      results.push({ collection, error: messageOf(error) });
    }
  }
  return results;
}

/** One line on how the run went. */
export function indexSyncSummary(results: readonly IndexSyncResult[]): string {
  const failed = results.filter((result) => 'error' in result);
  if (failed.length === 0) {
    return `Indexes are in place on all ${results.length} collections`;
  }
  return `Indexes failed on ${failed.length} of ${results.length} collections: ${failed
    .map((result) => result.collection)
    .join(', ')}`;
}
