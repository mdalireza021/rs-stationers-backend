import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import { firebaseServiceAccount } from '../../database/schema/system.js';
import {
  FIREBASE_SERVICE_ACCOUNT_ID,
  type FirebaseServiceAccountRecord,
} from './schemas/firebase-service-account.schema.js';

export type StoredServiceAccount = Omit<
  FirebaseServiceAccountRecord,
  'id' | 'createdAt' | 'updatedAt'
>;

/** PostgreSQL access for the Firebase service account. */
@Injectable()
export class FirebaseServiceAccountRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async find(): Promise<FirebaseServiceAccountRecord | null> {
    const [record] = await this.db
      .select()
      .from(firebaseServiceAccount)
      .where(eq(firebaseServiceAccount.id, FIREBASE_SERVICE_ACCOUNT_ID));
    return record ?? null;
  }

  /** Replaces the stored account, or saves the first one. */
  async save(account: StoredServiceAccount): Promise<void> {
    await this.db
      .insert(firebaseServiceAccount)
      .values({ id: FIREBASE_SERVICE_ACCOUNT_ID, ...account })
      .onConflictDoUpdate({
        target: firebaseServiceAccount.id,
        set: account,
      });
  }
}
