import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../../config/configuration.js';
import { open, seal } from './credential-cipher.js';
import type { FirebaseServiceAccountStatusDto } from './dto/firebase-service-account.dto.js';
import { FirebaseServiceAccountRepository } from './firebase-service-account.repository.js';
import {
  InvalidServiceAccountError,
  parseServiceAccount,
  type ServiceAccount,
} from './service-account.js';

/** Real key files are about 2.5 KB. */
export const MAX_SERVICE_ACCOUNT_BYTES = 32 * 1024;

const PURPOSE = 'firebase-service-account';

/** The parts of a multipart file the upload uses. */
export interface UploadedServiceAccountFile {
  buffer: Buffer;
  size: number;
}

/**
 * Keeps the Firebase service account encrypted in PostgreSQL: Vercel has no
 * private disk, and the key to it lives in the environment, not beside it.
 */
@Injectable()
export class FirebaseServiceAccountService {
  constructor(
    private readonly accounts: FirebaseServiceAccountRepository,
    private readonly config: ConfigService<AppConfig, true>,
  ) {}

  async status(): Promise<FirebaseServiceAccountStatusDto> {
    const record = await this.accounts.find();
    return {
      configured: record !== null,
      encryptionAvailable: this.key() !== null,
      projectId: record?.projectId ?? null,
      clientEmail: record?.clientEmail ?? null,
      privateKeyId: record?.privateKeyId ?? null,
      uploadedAt: record?.updatedAt ?? null,
      uploadedByCustomerId: record?.uploadedByCustomerId ?? null,
    };
  }

  /**
   * Checks the file and stores it, replacing any before.
   * @throws ServiceUnavailableException without an encryption key.
   * @throws BadRequestException when it is not a service account file.
   */
  async upload(
    file: UploadedServiceAccountFile | undefined,
    customerId: number,
  ): Promise<FirebaseServiceAccountStatusDto> {
    const key = this.key();
    if (!key) {
      throw new ServiceUnavailableException({
        message: 'Firebase credentials cannot be stored',
        errors: ['Set CREDENTIALS_ENCRYPTION_KEY to store them'],
      });
    }
    if (!file || file.size === 0) {
      throw new BadRequestException({
        message: 'No file was sent',
        errors: ['Send the JSON key file as the multipart field "file"'],
      });
    }
    const account = this.parse(file.buffer);
    await this.accounts.save({
      projectId: account.project_id,
      clientEmail: account.client_email,
      privateKeyId: account.private_key_id,
      ...seal(JSON.stringify(account), key, PURPOSE),
      uploadedByCustomerId: customerId,
    });
    return this.status();
  }

  /**
   * The decrypted service account, for server code that signs in to Firebase;
   * null when none was uploaded. Never send or log what this returns.
   * @throws Error without the key the account was encrypted with.
   */
  async credentials(): Promise<ServiceAccount | null> {
    const record = await this.accounts.find();
    if (!record) return null;
    const key = this.key();
    if (!key) throw new Error('CREDENTIALS_ENCRYPTION_KEY is not set');
    return JSON.parse(open(record, key, PURPOSE)) as ServiceAccount;
  }

  private parse(buffer: Buffer): ServiceAccount {
    try {
      return parseServiceAccount(buffer);
    } catch (error) {
      if (!(error instanceof InvalidServiceAccountError)) throw error;
      throw new BadRequestException({
        message: error.message,
        errors: error.problems,
      });
    }
  }

  private key(): Buffer | null {
    const key = this.config.get('security.credentialsEncryptionKey', {
      infer: true,
    });
    return key ? Buffer.from(key, 'base64') : null;
  }
}
