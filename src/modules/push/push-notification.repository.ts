import { Inject, Injectable } from '@nestjs/common';
import { and, count, desc, eq, sql } from 'drizzle-orm';
import { type Page, type PageRequest, skipOf } from '../../common/paging.js';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import { pushNotifications } from '../../database/schema/system.js';
import type { PushNotification, PushStatus } from './schemas/push.schema.js';

/** What a send records when it starts. */
export type PushNotificationInput = Omit<
  PushNotification,
  'pushNotificationId' | 'createdAt' | 'updatedAt'
>;

/** PostgreSQL access for the push history. */
@Injectable()
export class PushNotificationRepository {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly ids: IdSequenceService,
  ) {}

  /**
   * Records a send. Throws PostgreSQL's unique violation when another send
   * already used the idempotency key.
   */
  async create(input: PushNotificationInput): Promise<PushNotification> {
    const pushNotificationId = await this.ids.next(
      ID_SEQUENCES.PUSH_NOTIFICATION,
    );
    const [created] = await this.db
      .insert(pushNotifications)
      .values({ ...input, pushNotificationId })
      .returning();
    return created;
  }

  async findById(id: number): Promise<PushNotification | null> {
    const [row] = await this.db
      .select()
      .from(pushNotifications)
      .where(eq(pushNotifications.pushNotificationId, id));
    return row ?? null;
  }

  async findByIdempotencyKey(key: string): Promise<PushNotification | null> {
    const [row] = await this.db
      .select()
      .from(pushNotifications)
      .where(eq(pushNotifications.idempotencyKey, key));
    return row ?? null;
  }

  /**
   * Takes the next batch of a campaign: moves its cursor from `from` to
   * `to`, only while it still stands at `from` and is sending, so two
   * requests never send the same batch. Returns null when it lost.
   */
  async claimBatch(
    id: number,
    from: number,
    to: number,
  ): Promise<PushNotification | null> {
    const [row] = await this.db
      .update(pushNotifications)
      .set({ cursor: to })
      .where(
        and(
          eq(pushNotifications.pushNotificationId, id),
          eq(pushNotifications.cursor, from),
          eq(pushNotifications.status, 'sending'),
        ),
      )
      .returning();
    return row ?? null;
  }

  /** Adds a batch's counts and sets the status and the first error. */
  async recordBatch(
    id: number,
    batch: { sent: number; failed: number; error: string | null },
    status: PushStatus,
  ): Promise<PushNotification> {
    const [row] = await this.db
      .update(pushNotifications)
      .set({
        sentCount: sql`${pushNotifications.sentCount} + ${batch.sent}`,
        failedCount: sql`${pushNotifications.failedCount} + ${batch.failed}`,
        error: sql`coalesce(${pushNotifications.error}, ${batch.error})`,
        status,
      })
      .where(eq(pushNotifications.pushNotificationId, id))
      .returning();
    return row;
  }

  /** A page of the history, newest first. */
  async findPage(
    filter: { status?: PushStatus; kind?: string },
    page: PageRequest,
  ): Promise<Page<PushNotification>> {
    const where = and(
      filter.status ? eq(pushNotifications.status, filter.status) : undefined,
      filter.kind ? eq(pushNotifications.kind, filter.kind) : undefined,
    );
    const [items, [total]] = await Promise.all([
      this.db
        .select()
        .from(pushNotifications)
        .where(where)
        .orderBy(
          desc(pushNotifications.createdAt),
          desc(pushNotifications.pushNotificationId),
        )
        .offset(skipOf(page))
        .limit(page.pageSize),
      this.db.select({ value: count() }).from(pushNotifications).where(where),
    ]);
    return { items, totalCount: total.value };
  }
}
