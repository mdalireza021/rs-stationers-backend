import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { DEVICE_TYPES, DeviceType } from '../device-type.js';

/** One install of the mobile app, as `POST /appstart` registered it. */
@Schema({
  collection: 'mobile_devices',
  timestamps: true,
  versionKey: false,
})
export class MobileDevice {
  /** Public numeric id. */
  @Prop({ type: Number, required: true, unique: true })
  mobileDeviceId: number;

  /** The `deviceId` header: one per install, whatever its token. */
  @Prop({ type: String, required: true, unique: true })
  deviceId: string;

  /** The Firebase Cloud Messaging token; it changes from time to time. */
  @Prop({ type: String, required: true, unique: true })
  subscriptionId: string;

  @Prop({ type: Number, required: true, enum: DEVICE_TYPES })
  deviceType: DeviceType;

  /** Who is signed in on the device; null for a guest. */
  @Prop({ type: Number, default: null, index: true })
  customerId: number | null;

  /** Set by `timestamps`. */
  createdAt: Date;
  updatedAt: Date;
}

export const MobileDeviceSchema = SchemaFactory.createForClass(MobileDevice);

// The admin list, newest update first, with or without a platform filter.
MobileDeviceSchema.index({ updatedAt: -1, mobileDeviceId: -1 });
MobileDeviceSchema.index({ deviceType: 1, updatedAt: -1, mobileDeviceId: -1 });
