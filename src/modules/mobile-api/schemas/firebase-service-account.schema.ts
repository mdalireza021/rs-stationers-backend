import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

/** `_id` of the one document holding the service account. */
export const FIREBASE_SERVICE_ACCOUNT_ID = 'firebase';

/**
 * The Firebase service account: the file encrypted (`CredentialCipher`'s
 * parts), and what the admin may see of it in the clear.
 */
@Schema({
  collection: 'firebase_service_account',
  timestamps: true,
  versionKey: false,
})
export class FirebaseServiceAccountRecord {
  @Prop({ type: String })
  _id: string;

  @Prop({ type: String, required: true })
  projectId: string;

  @Prop({ type: String, required: true })
  clientEmail: string;

  @Prop({ type: String, required: true })
  privateKeyId: string;

  @Prop({ type: String, required: true })
  iv: string;

  @Prop({ type: String, required: true })
  authTag: string;

  @Prop({ type: String, required: true })
  ciphertext: string;

  @Prop({ type: Number, required: true })
  uploadedByCustomerId: number;

  /** Set by `timestamps`; `updatedAt` is when the file was last uploaded. */
  createdAt: Date;
  updatedAt: Date;
}

export const FirebaseServiceAccountSchema = SchemaFactory.createForClass(
  FirebaseServiceAccountRecord,
);
