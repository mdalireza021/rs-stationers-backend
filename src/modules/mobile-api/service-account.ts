import { createPrivateKey } from 'node:crypto';

/** The fields of a Firebase service account file the server relies on. */
export interface ServiceAccount {
  type: 'service_account';
  project_id: string;
  private_key_id: string;
  private_key: string;
  client_email: string;
  client_id: string;
  token_uri: string;
}

/**
 * Where Google issues access tokens. Any other address is refused: the server
 * would send a signed login there.
 */
export const GOOGLE_TOKEN_URI = 'https://oauth2.googleapis.com/token';

const CLIENT_EMAIL =
  /^[^@\s]{1,100}@[A-Za-z0-9.-]{1,150}\.gserviceaccount\.com$/;
const REQUIRED = [
  'project_id',
  'private_key_id',
  'private_key',
  'client_email',
  'client_id',
  'token_uri',
] as const;

/** Why a file was refused. Never quotes what the file holds. */
export class InvalidServiceAccountError extends Error {
  constructor(readonly problems: string[]) {
    super('Not a Firebase service account file');
  }
}

function isRsaPrivateKey(pem: string): boolean {
  try {
    return createPrivateKey(pem).asymmetricKeyType === 'rsa';
  } catch {
    return false;
  }
}

/**
 * Reads a service account key file as Firebase Console downloads it.
 * @throws InvalidServiceAccountError naming every problem.
 */
export function parseServiceAccount(file: Buffer): ServiceAccount {
  let value: unknown;
  try {
    value = JSON.parse(file.toString('utf8'));
  } catch {
    // The parser's own message quotes the file.
    throw new InvalidServiceAccountError(['The file is not valid JSON']);
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new InvalidServiceAccountError(['The file is not a JSON object']);
  }

  const account = value as Record<string, unknown>;
  const problems: string[] = [];
  if (account.type !== 'service_account') {
    problems.push('type must be "service_account"');
  }
  const missing = REQUIRED.filter(
    (field) => typeof account[field] !== 'string' || account[field] === '',
  );
  problems.push(...missing.map((field) => `${field} is required`));

  const given = (field: (typeof REQUIRED)[number]): string | null =>
    missing.includes(field) ? null : (account[field] as string);
  const email = given('client_email');
  if (email !== null && !CLIENT_EMAIL.test(email)) {
    problems.push('client_email must be a gserviceaccount.com address');
  }
  const key = given('private_key');
  if (key !== null && !isRsaPrivateKey(key)) {
    problems.push('private_key is not a usable RSA private key');
  }
  const tokenUri = given('token_uri');
  if (tokenUri !== null && tokenUri !== GOOGLE_TOKEN_URI) {
    problems.push(`token_uri must be ${GOOGLE_TOKEN_URI}`);
  }

  if (problems.length) throw new InvalidServiceAccountError(problems);
  return account as unknown as ServiceAccount;
}
