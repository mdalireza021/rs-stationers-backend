import { DEFAULT_SUCCESS_MESSAGE } from '../../shared/constants/app.constants.js';
import { DeviceAssociationService } from '../mobile-api/device-association.service.js';
import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { EmailTemplate } from '../email/email-message.js';
import { EmailOutbox } from '../email/email-outbox.service.js';
import { CustomerRepository } from './customer.repository.js';
import { PasswordHasher } from './password-hasher.js';
import {
  hashRecoveryToken,
  INVALID_RECOVERY_LINK_MESSAGE,
  newRecoveryToken,
  PASSWORD_RECOVERED_MESSAGE,
  PASSWORD_RECOVERY_COOLDOWN_MS,
  PASSWORD_RECOVERY_SENT_MESSAGE,
  PASSWORD_RECOVERY_TOKEN_TTL_MS,
  PasswordRecoveryService,
} from './password-recovery.service.js';

const now = new Date('2026-12-05T12:00:00Z');
const jane = {
  customerId: 5,
  email: 'jane@example.com',
  firstName: 'Jane',
  lastName: 'Doe',
};
const TOKEN = 'mJx1v0bq3l3dHq3S2xY8m3oQnA7p1kq3Rw9tGd4LZb0';

const devices = { signedOutEverywhere: vi.fn() };

describe('recovery tokens', () => {
  it('are 32 random bytes in base64url, stored as their SHA-256', () => {
    const token = newRecoveryToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newRecoveryToken()).not.toBe(token);
    expect(hashRecoveryToken('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});

describe('PasswordRecoveryService', () => {
  let service: PasswordRecoveryService;
  const customers = {
    startPasswordRecovery: vi.fn(),
    findByPasswordRecoveryToken: vi.fn(),
    completePasswordRecovery: vi.fn(),
  };
  const passwords = { hash: vi.fn() };
  const outbox = {
    enabled: true,
    store: {
      name: 'Rs Stationers',
      websiteUrl: 'https://rs.example' as string | null,
    },
    sendPrivately: vi.fn(),
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    outbox.enabled = true;
    outbox.store.websiteUrl = 'https://rs.example';
    passwords.hash.mockResolvedValue('new-hash');
    const moduleRef = await Test.createTestingModule({
      providers: [
        PasswordRecoveryService,
        { provide: CustomerRepository, useValue: customers },
        { provide: PasswordHasher, useValue: passwords },
        { provide: EmailOutbox, useValue: outbox },
        { provide: DeviceAssociationService, useValue: devices },
      ],
    }).compile();
    service = moduleRef.get(PasswordRecoveryService);
  });

  describe('request', () => {
    const ask = (Email = 'Jane@Example.com') =>
      service.request({ Data: { Email } }, now);

    it('stores the hash of a new token and emails its link', async () => {
      customers.startPasswordRecovery.mockResolvedValue(jane);

      await expect(ask()).resolves.toEqual({
        Message: PASSWORD_RECOVERY_SENT_MESSAGE,
        ErrorList: [''],
      });

      const [key, tokenHash, expiresAt, at, cooldown] = customers
        .startPasswordRecovery.mock.calls[0] as [
        { email: string },
        string,
        Date,
        Date,
        number,
      ];
      expect([key, at, cooldown]).toEqual([
        { email: 'jane@example.com' },
        now,
        PASSWORD_RECOVERY_COOLDOWN_MS,
      ]);
      expect(expiresAt).toEqual(
        new Date(now.getTime() + PASSWORD_RECOVERY_TOKEN_TTL_MS),
      );

      // Sent privately: the body, with the token, is never stored.
      expect(outbox.sendPrivately).toHaveBeenCalledTimes(1);
      const [[message, sentAt]] = outbox.sendPrivately.mock.calls as [
        [{ template: string; to: string; text: string }, Date],
      ];
      expect(sentAt).toBe(now);
      expect(message).toMatchObject({
        template: EmailTemplate.PasswordRecovery,
        to: 'jane@example.com',
      });
      // The email holds the token whose hash was stored, and nothing else does.
      const token = /token=([A-Za-z0-9_-]{43})/.exec(message.text)![1];
      expect(hashRecoveryToken(token)).toBe(tokenHash);
      expect(message.text).toContain(
        `https://rs.example/passwordrecovery/confirm?token=${token}`,
      );
    });

    it('answers the same, sending nothing, for an unknown email or too soon again', async () => {
      customers.startPasswordRecovery.mockResolvedValue(null);

      await expect(ask('nobody@example.com')).resolves.toEqual({
        Message: PASSWORD_RECOVERY_SENT_MESSAGE,
        ErrorList: [''],
      });
      expect(outbox.sendPrivately).not.toHaveBeenCalled();
    });

    it.each([
      ['email is off', () => (outbox.enabled = false)],
      [
        'there is no website for the link',
        () => (outbox.store.websiteUrl = null),
      ],
    ])('is unavailable while %s', async (_case, turnOff) => {
      turnOff();
      await expect(ask()).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(customers.startPasswordRecovery).not.toHaveBeenCalled();
    });
  });

  describe('check', () => {
    it('names the account of a working link', async () => {
      customers.findByPasswordRecoveryToken.mockResolvedValue(jane);

      await expect(service.check(TOKEN, now)).resolves.toEqual({
        Data: { Email: 'jane@example.com' },
        Message: DEFAULT_SUCCESS_MESSAGE,
        ErrorList: [''],
      });
      expect(customers.findByPasswordRecoveryToken).toHaveBeenCalledWith(
        hashRecoveryToken(TOKEN),
        now,
      );
    });

    it('refuses a wrong, used or expired link, and a malformed one unlooked-up', async () => {
      customers.findByPasswordRecoveryToken.mockResolvedValue(null);
      await expect(service.check(TOKEN, now)).rejects.toMatchObject({
        message: INVALID_RECOVERY_LINK_MESSAGE,
      });

      await expect(service.check('short', now)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(customers.findByPasswordRecoveryToken).toHaveBeenCalledTimes(1);
    });
  });

  describe('confirm', () => {
    const confirm = (change: object = {}) =>
      service.confirm(
        {
          Data: {
            Token: TOKEN,
            NewPassword: 'n3w-secret',
            ConfirmNewPassword: 'n3w-secret',
            ...change,
          },
        },
        now,
      );

    it('sets the new password with the token', async () => {
      customers.findByPasswordRecoveryToken.mockResolvedValue(jane);
      customers.completePasswordRecovery.mockResolvedValue(5);

      await expect(confirm()).resolves.toEqual({
        Message: PASSWORD_RECOVERED_MESSAGE,
        ErrorList: [''],
      });
      expect(passwords.hash).toHaveBeenCalledWith('n3w-secret');
      expect(customers.completePasswordRecovery).toHaveBeenCalledWith(
        hashRecoveryToken(TOKEN),
        'new-hash',
        now,
      );
    });

    it('needs the new password twice', async () => {
      await expect(
        confirm({ ConfirmNewPassword: 'other' }),
      ).rejects.toMatchObject({
        response: {
          errors: ['Data.ConfirmNewPassword must match Data.NewPassword'],
        },
      });
      expect(customers.findByPasswordRecoveryToken).not.toHaveBeenCalled();
    });

    it('refuses a wrong token before hashing the password', async () => {
      customers.findByPasswordRecoveryToken.mockResolvedValue(null);

      await expect(confirm()).rejects.toMatchObject({
        message: INVALID_RECOVERY_LINK_MESSAGE,
      });
      expect(passwords.hash).not.toHaveBeenCalled();
      expect(customers.completePasswordRecovery).not.toHaveBeenCalled();
    });

    it('refuses a token used by another request in between', async () => {
      customers.findByPasswordRecoveryToken.mockResolvedValue(jane);
      customers.completePasswordRecovery.mockResolvedValue(null);

      await expect(confirm()).rejects.toMatchObject({
        message: INVALID_RECOVERY_LINK_MESSAGE,
      });
    });
  });
});
