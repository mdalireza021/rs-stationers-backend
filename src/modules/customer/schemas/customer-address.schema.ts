import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

/**
 * An address in a customer's address book, as nopCommerce's `Address`:
 * where to deliver an order and who receives it. Embedded in the customer.
 */
@Schema({ _id: false })
export class CustomerAddress {
  /** Numbered per customer from 1; never reused, even after a delete. */
  @Prop({ type: Number, required: true })
  addressId: number;

  @Prop({ type: String, required: true })
  firstName: string;

  @Prop({ type: String, required: true })
  lastName: string;

  @Prop({ type: String, default: null })
  email: string | null;

  /** Normalized like the profile phone: digits, optionally a leading `+`. */
  @Prop({ type: String, required: true })
  phone: string;

  @Prop({ type: Number, required: true })
  districtId: number;

  /** Null only for a district without cities. */
  @Prop({ type: Number, default: null })
  cityId: number | null;

  @Prop({ type: String, default: null })
  area: string | null;

  @Prop({ type: String, required: true })
  streetAddress: string;

  @Prop({ type: String, default: null })
  zipPostalCode: string | null;

  @Prop({ type: Date, required: true })
  createdAt: Date;
}

export const CustomerAddressSchema =
  SchemaFactory.createForClass(CustomerAddress);

/** What a customer enters for an address; the id and date are the store's. */
export type CustomerAddressInput = Omit<
  CustomerAddress,
  'addressId' | 'createdAt'
>;
