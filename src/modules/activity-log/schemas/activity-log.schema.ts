import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

/** Entries are removed after a year. */
export const ACTIVITY_LOG_RETENTION_SECONDS = 365 * 24 * 60 * 60;

/**
 * One change an administrator made through the admin API, as nopCommerce's
 * activity log: who, what and when. Request bodies are not kept.
 */
@Schema({
  collection: 'activity_log',
  timestamps: { createdAt: true, updatedAt: false },
  versionKey: false,
})
export class ActivityLog {
  @Prop({ type: Number, required: true, unique: true })
  activityLogId: number;

  /** The administrator who made the change. */
  @Prop({ type: Number, required: true })
  customerId: number;

  /** The permission the route requires, e.g. `ManageOrders`. */
  @Prop({ type: String, required: true })
  permission: string;

  /** What the route does, from its API docs, e.g. "Ship an order". */
  @Prop({ type: String, default: null })
  summary: string | null;

  @Prop({ type: String, required: true })
  method: string;

  /** The route, e.g. `/api/v1/admin/orders/:orderId/ship`. */
  @Prop({ type: String, required: true })
  route: string;

  /** The route's parameters, e.g. `{ orderId: '7' }`. */
  @Prop({ type: Object, default: {} })
  params: Record<string, string>;

  /** The query string of a logged read, e.g. `{ orderStatus: 'Pending' }`. */
  @Prop({ type: Object })
  query?: Record<string, string>;

  @Prop({ type: String, default: null })
  ipAddress: string | null;

  /** Set by `timestamps`. */
  createdAt?: Date;
}

export type ActivityLogDocument = HydratedDocument<ActivityLog>;
export const ActivityLogSchema = SchemaFactory.createForClass(ActivityLog);

ActivityLogSchema.index({ customerId: 1, activityLogId: -1 });
ActivityLogSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: ACTIVITY_LOG_RETENTION_SECONDS },
);
