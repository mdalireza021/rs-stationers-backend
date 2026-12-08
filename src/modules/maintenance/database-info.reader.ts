import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';

/** What the system information shows of MongoDB: no address or credentials. */
export interface DatabaseInfo {
  mongoVersion: string;
  /** Whether MongoDB runs as a replica set, which transactions need. */
  replicaSet: boolean;
  /** The app's collections with their estimated document counts, by name. */
  collections: { name: string; documents: number }[];
}

/** Reads `DatabaseInfo` from the shared connection. */
@Injectable()
export class DatabaseInfoReader {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  /** @throws ServiceUnavailableException when MongoDB is not connected. */
  async read(): Promise<DatabaseInfo> {
    const db = this.connection.db;
    if (!db) {
      throw new ServiceUnavailableException({
        message: 'The database is not connected',
        errors: ['Try again in a moment'],
      });
    }
    const [build, hello] = await Promise.all([
      db.command({ buildInfo: 1 }),
      db.command({ hello: 1 }),
    ]);
    const collections = await Promise.all(
      this.connection.modelNames().map(async (modelName) => {
        const model = this.connection.model(modelName);
        return {
          name: model.collection.collectionName,
          documents: await model.estimatedDocumentCount().exec(),
        };
      }),
    );
    return {
      mongoVersion: String(build.version),
      replicaSet: typeof hello.setName === 'string',
      collections: collections.sort((a, b) => a.name.localeCompare(b.name)),
    };
  }
}
