import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import {
  FIREBASE_SERVICE_ACCOUNT_ID,
  FirebaseServiceAccountRecord,
} from './schemas/firebase-service-account.schema.js';

export type StoredServiceAccount = Omit<
  FirebaseServiceAccountRecord,
  '_id' | 'createdAt' | 'updatedAt'
>;

/** MongoDB access for the Firebase service account. */
@Injectable()
export class FirebaseServiceAccountRepository {
  constructor(
    @InjectModel(FirebaseServiceAccountRecord.name)
    private readonly records: Model<FirebaseServiceAccountRecord>,
  ) {}

  find(): Promise<FirebaseServiceAccountRecord | null> {
    return this.records
      .findById(FIREBASE_SERVICE_ACCOUNT_ID)
      .lean<FirebaseServiceAccountRecord>()
      .exec();
  }

  /** Replaces the stored account, or saves the first one. */
  async save(account: StoredServiceAccount): Promise<void> {
    await this.records
      .updateOne(
        { _id: FIREBASE_SERVICE_ACCOUNT_ID },
        { $set: account },
        { upsert: true, runValidators: true },
      )
      .exec();
  }
}
