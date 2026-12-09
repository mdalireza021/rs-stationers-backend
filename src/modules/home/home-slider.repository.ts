import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, gt, isNull, lte, or } from 'drizzle-orm';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import { homeSliders } from '../../database/schema/content.js';
import type { HomeSlider } from './schemas/home-slider.schema.js';

/** What an administrator saves of a slide. */
export type HomeSliderInput = Omit<
  HomeSlider,
  'sliderId' | 'createdAt' | 'updatedAt'
>;

const IN_ORDER = [asc(homeSliders.displayOrder), asc(homeSliders.sliderId)];

/** PostgreSQL access for home page slides. */
@Injectable()
export class HomeSliderRepository {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly ids: IdSequenceService,
  ) {}

  /** Every slide, published or not, in display order. */
  findAll(): Promise<HomeSlider[]> {
    return this.db
      .select()
      .from(homeSliders)
      .orderBy(...IN_ORDER);
  }

  async findById(sliderId: number): Promise<HomeSlider | null> {
    const [slider] = await this.db
      .select()
      .from(homeSliders)
      .where(eq(homeSliders.sliderId, sliderId));
    return slider ?? null;
  }

  /** Up to `limit` published slides showing at `now`, in display order. */
  findShowing(now: Date, limit: number): Promise<HomeSlider[]> {
    return this.db
      .select()
      .from(homeSliders)
      .where(
        and(
          eq(homeSliders.published, true),
          or(isNull(homeSliders.startDate), lte(homeSliders.startDate, now)),
          or(isNull(homeSliders.endDate), gt(homeSliders.endDate, now)),
        ),
      )
      .orderBy(...IN_ORDER)
      .limit(limit);
  }

  async create(input: HomeSliderInput): Promise<HomeSlider> {
    const sliderId = await this.ids.next(ID_SEQUENCES.HOME_SLIDER);
    const [created] = await this.db
      .insert(homeSliders)
      .values({ ...input, sliderId })
      .returning();
    return created;
  }

  /** Returns null when there is no such slide. */
  async replace(
    sliderId: number,
    input: HomeSliderInput,
  ): Promise<HomeSlider | null> {
    const [updated] = await this.db
      .update(homeSliders)
      .set(input)
      .where(eq(homeSliders.sliderId, sliderId))
      .returning();
    return updated ?? null;
  }

  /** Returns whether there was such a slide. */
  async delete(sliderId: number): Promise<boolean> {
    const deleted = await this.db
      .delete(homeSliders)
      .where(eq(homeSliders.sliderId, sliderId))
      .returning({ id: homeSliders.sliderId });
    return deleted.length > 0;
  }
}
