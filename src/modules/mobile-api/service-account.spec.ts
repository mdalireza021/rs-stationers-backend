import { generateKeyPairSync } from 'node:crypto';
import {
  GOOGLE_TOKEN_URI,
  InvalidServiceAccountError,
  parseServiceAccount,
} from './service-account.js';

const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
const valid = {
  type: 'service_account',
  project_id: 'rs-test',
  private_key_id: 'key-1',
  private_key: privateKey,
  client_email: 'firebase-adminsdk@rs-test.iam.gserviceaccount.com',
  client_id: '1234',
  token_uri: GOOGLE_TOKEN_URI,
};
const file = (value: unknown) => Buffer.from(JSON.stringify(value));

function problemsOf(buffer: Buffer): string[] {
  try {
    parseServiceAccount(buffer);
  } catch (error) {
    expect(error).toBeInstanceOf(InvalidServiceAccountError);
    return (error as InvalidServiceAccountError).problems;
  }
  throw new Error('the file was accepted');
}

describe('parseServiceAccount', () => {
  it('reads a key file', () => {
    expect(parseServiceAccount(file(valid))).toEqual(valid);
  });

  it('refuses text that is not JSON without quoting it', () => {
    const problems = problemsOf(Buffer.from('{"private_key": SECRET'));

    expect(problems).toEqual(['The file is not valid JSON']);
  });

  it.each([null, [], 'text', 7])('refuses %j', (value) => {
    expect(problemsOf(file(value))).toEqual(['The file is not a JSON object']);
  });

  it('names every missing field', () => {
    expect(problemsOf(file({}))).toEqual([
      'type must be "service_account"',
      'project_id is required',
      'private_key_id is required',
      'private_key is required',
      'client_email is required',
      'client_id is required',
      'token_uri is required',
    ]);
  });

  it.each([
    [{ type: 'authorized_user' }, 'type must be'],
    [{ client_email: 'someone@example.com' }, 'client_email must be'],
    [{ private_key: 'not a key SECRET' }, 'private_key is not a usable'],
    [{ token_uri: 'https://evil.example/token' }, 'token_uri must be'],
  ])('refuses %j', (change, problem) => {
    const problems = problemsOf(file({ ...valid, ...change }));

    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(problem);
    expect(problems[0]).not.toContain('SECRET');
  });
});
