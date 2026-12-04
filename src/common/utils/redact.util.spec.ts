import { redactCredentials } from './redact.util.js';

describe('redactCredentials', () => {
  it('masks user and password in connection strings', () => {
    expect(
      redactCredentials(
        'failed: mongodb+srv://admin:s3cr3t@cluster0.mongodb.net/db',
      ),
    ).toBe('failed: mongodb+srv://***@cluster0.mongodb.net/db');
  });

  it('leaves strings without credentials unchanged', () => {
    const message = 'connect ECONNREFUSED 127.0.0.1:27017';
    expect(redactCredentials(message)).toBe(message);
  });
});
