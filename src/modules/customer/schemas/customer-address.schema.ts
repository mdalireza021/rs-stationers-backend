import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  ADDRESS_TYPES,
  AddressType,
} from '../../directory/address.constants.js';

/**
 * An address in a customer's address book, as nopCommerce's `Address`:
 * where to deliver an order and who receives it. Embedded in the customer.
 * Read the name, type and street through `addressText`: addresses saved
 * before `fullName` have the legacy fields instead.
 */
@Schema({ _id: false })
export class CustomerAddress {
  /** Numbered per customer from 1; never reused, even after a delete. */
  @Prop({ type: Number, required: true })
  addressId: number;

  @Prop({ type: Number, enum: ADDRESS_TYPES })
  addressType?: AddressType;

  @Prop({ type: String })
  fullName?: string;

  /** Legacy, only on addresses not saved since `fullName`. */
  @Prop({ type: String })
  firstName?: string;

  /** Legacy, as `firstName`. */
  @Prop({ type: String })
  lastName?: string;

  @Prop({ type: String, default: null })
  email: string | null;

  /**
   * Normalized like the profile phone: digits, optionally a leading `+`.
   * Null only when the store does not require one.
   */
  @Prop({ type: String, default: null })
  phone: string | null;

  @Prop({ type: Number, required: true })
  districtId: number;

  /** The area. Null only for a district without areas. */
  @Prop({ type: Number, default: null })
  cityId: number | null;

  /** Legacy typed area, as `firstName`. */
  @Prop({ type: String })
  area?: string | null;

  @Prop({ type: String, default: null })
  streetAddress: string | null;

  @Prop({ type: String, default: null })
  zipPostalCode: string | null;

  @Prop({ type: Date, required: true })
  createdAt: Date;
}

export const CustomerAddressSchema =
  SchemaFactory.createForClass(CustomerAddress);

/** What a customer enters for an address; the id and date are the store's. */
export interface CustomerAddressInput {
  addressType: AddressType;
  fullName: string;
  email: string | null;
  phone: string | null;
  districtId: number;
  cityId: number | null;
  streetAddress: string | null;
  zipPostalCode: string | null;
}

/** The fields saving an address removes. */
export const LEGACY_ADDRESS_FIELDS = ['firstName', 'lastName', 'area'] as const;
