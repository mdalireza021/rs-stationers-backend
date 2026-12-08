import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import { ShippingMethod } from './schemas/shipping-method.schema.js';

/** What an administrator sets on a shipping method. */
export type ShippingMethodInput = Pick<
  ShippingMethod,
  'name' | 'description' | 'displayOrder' | 'active'
>;

const DISPLAY_ORDER = { displayOrder: 1, name: 1 } as const;

/** MongoDB access for shipping methods. Returns plain objects. */
@Injectable()
export class ShippingMethodRepository {
  constructor(
    @InjectModel(ShippingMethod.name)
    private readonly methods: Model<ShippingMethod>,
    private readonly ids: IdSequenceService,
  ) {}

  /** The methods offered to customers, in display order, then by name. */
  findActive(): Promise<ShippingMethod[]> {
    return this.methods
      .find({ active: true })
      .sort(DISPLAY_ORDER)
      .lean<ShippingMethod[]>()
      .exec();
  }

  /** Every method, active or not, in display order, then by name. */
  findAll(): Promise<ShippingMethod[]> {
    return this.methods
      .find()
      .sort(DISPLAY_ORDER)
      .lean<ShippingMethod[]>()
      .exec();
  }

  findById(shippingMethodId: number): Promise<ShippingMethod | null> {
    return this.methods
      .findOne({ shippingMethodId })
      .lean<ShippingMethod>()
      .exec();
  }

  async create(input: ShippingMethodInput): Promise<ShippingMethod> {
    const shippingMethodId = await this.ids.next(ID_SEQUENCES.SHIPPING_METHOD);
    const created = await this.methods.create({ ...input, shippingMethodId });
    return created.toObject<ShippingMethod>();
  }

  /** Replaces what an administrator sets; null when there is no such method. */
  update(
    shippingMethodId: number,
    input: ShippingMethodInput,
  ): Promise<ShippingMethod | null> {
    return this.methods
      .findOneAndUpdate(
        { shippingMethodId },
        { $set: input },
        { returnDocument: 'after', runValidators: true },
      )
      .lean<ShippingMethod>()
      .exec();
  }

  /** Deletes the method; false when there is no such method. */
  async delete(shippingMethodId: number): Promise<boolean> {
    const result = await this.methods.deleteOne({ shippingMethodId }).exec();
    return result.deletedCount > 0;
  }
}
