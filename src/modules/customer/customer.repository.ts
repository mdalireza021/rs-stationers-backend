import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, mongo } from 'mongoose';
import type { CustomerProfile } from './interfaces/customer-profile.interface.js';
import { Counter } from './schemas/counter.schema.js';
import { Customer } from './schemas/customer.schema.js';

const CUSTOMER_ID_SEQUENCE = 'customerId';
const DUPLICATE_KEY_ERROR = 11000;

/** The contact details that must be unique across customers. */
export type CustomerContactField = 'email' | 'phone';

/** Another customer already uses this email or phone. */
export class DuplicateCustomerContactError extends Error {
  constructor(readonly field: CustomerContactField) {
    super(`A customer with this ${field} already exists`);
  }
}

/** Wrong passwords allowed before sign-in is locked. */
export const MAX_FAILED_LOGIN_ATTEMPTS = 5;
/** How long sign-in stays locked after too many wrong passwords. */
export const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;

/** A customer with the password hash loaded, for checking a sign-in. */
export type CustomerWithPassword = Customer & { passwordHash: string | null };

/**
 * MongoDB access for customers. Returns plain objects, not documents, and
 * never the password hash except from `findForLogin`.
 */
@Injectable()
export class CustomerRepository {
  constructor(
    @InjectModel(Customer.name) private readonly customers: Model<Customer>,
    @InjectModel(Counter.name) private readonly counters: Model<Counter>,
  ) {}

  /** @throws DuplicateCustomerContactError when the email or phone is taken. */
  async create(
    profile: CustomerProfile,
    passwordHash: string,
  ): Promise<Customer> {
    const customerId = await this.nextCustomerId();
    try {
      const created = await this.customers.create({
        ...profile,
        customerId,
        passwordHash,
      });
      // `select: false` only applies to queries; drop the hash here too.
      const customer: Customer = created.toObject();
      delete customer.passwordHash;
      return customer;
    } catch (error) {
      throw this.toDuplicateError(error) ?? error;
    }
  }

  /** The customer with this (normalized) email, including the password hash. */
  findForLogin(email: string): Promise<CustomerWithPassword | null> {
    return this.customers
      .findOne({ email })
      .select('+passwordHash')
      .lean<CustomerWithPassword>()
      .exec();
  }

  /**
   * Counts a wrong password. On the MAX_FAILED_LOGIN_ATTEMPTS-th, locks
   * sign-in for LOGIN_LOCKOUT_MS and starts counting again.
   */
  async recordFailedLogin(customerId: number, now: Date): Promise<void> {
    const updated = await this.customers
      .findOneAndUpdate(
        { customerId },
        { $inc: { failedLoginAttempts: 1 } },
        { returnDocument: 'after', projection: { failedLoginAttempts: 1 } },
      )
      .lean<Pick<Customer, 'failedLoginAttempts'>>()
      .exec();

    if (updated && updated.failedLoginAttempts >= MAX_FAILED_LOGIN_ATTEMPTS) {
      await this.customers
        .updateOne(
          { customerId },
          {
            $set: {
              failedLoginAttempts: 0,
              lockedUntil: new Date(now.getTime() + LOGIN_LOCKOUT_MS),
            },
          },
        )
        .exec();
    }
  }

  /** Clears the wrong-password count and any lockout after a sign-in. */
  async resetFailedLogins(customerId: number): Promise<void> {
    await this.customers
      .updateOne(
        { customerId },
        { $set: { failedLoginAttempts: 0, lockedUntil: null } },
      )
      .exec();
  }

  findByCustomerId(customerId: number): Promise<Customer | null> {
    return this.customers.findOne({ customerId }).lean<Customer>().exec();
  }

  /**
   * Replaces the customer's profile and returns the stored customer, or null
   * when there is no such customer.
   * @throws DuplicateCustomerContactError when the email or phone is taken.
   */
  async updateProfile(
    customerId: number,
    profile: CustomerProfile,
  ): Promise<Customer | null> {
    try {
      return await this.customers
        .findOneAndUpdate(
          { customerId },
          { $set: profile },
          { returnDocument: 'after', runValidators: true },
        )
        .lean<Customer>()
        .exec();
    } catch (error) {
      throw this.toDuplicateError(error) ?? error;
    }
  }

  /**
   * The first of `email` / `phone` (non-empty values only) that another
   * customer already uses, or null. The unique indexes are the final guard
   * against races; this gives a clear error in the common case.
   */
  async findTakenContactField(
    profile: Pick<CustomerProfile, CustomerContactField>,
    exceptCustomerId?: number,
  ): Promise<CustomerContactField | null> {
    for (const field of ['email', 'phone'] as const) {
      const value = profile[field];
      if (!value) continue;

      const taken = await this.customers.exists({
        [field]: value,
        ...(exceptCustomerId === undefined
          ? {}
          : { customerId: { $ne: exceptCustomerId } }),
      });
      if (taken) return field;
    }
    return null;
  }

  /** Atomically allocates the next customer id: 1, 2, 3, ... */
  private async nextCustomerId(): Promise<number> {
    const counter = await this.counters
      .findOneAndUpdate(
        { _id: CUSTOMER_ID_SEQUENCE },
        { $inc: { seq: 1 } },
        { upsert: true, returnDocument: 'after' },
      )
      .lean<Counter>()
      .exec();
    return counter.seq;
  }

  private toDuplicateError(
    error: unknown,
  ): DuplicateCustomerContactError | null {
    if (
      !(error instanceof mongo.MongoServerError) ||
      error.code !== DUPLICATE_KEY_ERROR
    ) {
      return null;
    }
    const keys = Object.keys(
      (error.keyPattern as Record<string, unknown> | undefined) ?? {},
    );
    if (keys.includes('email'))
      return new DuplicateCustomerContactError('email');
    if (keys.includes('phone'))
      return new DuplicateCustomerContactError('phone');
    return null;
  }
}
