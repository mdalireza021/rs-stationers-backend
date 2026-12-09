import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  pgTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type { SliderLinkType } from '../../modules/home/home-slider-link.js';
import { timestamps, tstz } from './common.js';

export const topics = pgTable(
  'topics',
  {
    topicId: integer('topic_id').primaryKey(),
    systemName: text('system_name').notNull(),
    title: text('title').notNull(),
    body: text('body').notNull().default(''),
    seName: text('se_name').notNull(),
    published: boolean('published').notNull().default(true),
    includeInFooter: boolean('include_in_footer').notNull().default(false),
    includeInTopMenu: boolean('include_in_top_menu').notNull().default(false),
    displayOrder: integer('display_order').notNull().default(0),
    metaTitle: text('meta_title'),
    metaDescription: text('meta_description'),
    metaKeywords: text('meta_keywords'),
    system: boolean('system').notNull().default(false),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('topics_se_name_uq').on(t.seName),
    uniqueIndex('topics_system_name_uq').on(sql`lower(${t.systemName})`),
  ],
);

export const homeSliders = pgTable(
  'home_sliders',
  {
    sliderId: integer('slider_id').primaryKey(),
    pictureUrl: text('picture_url').notNull(),
    mobilePictureUrl: text('mobile_picture_url'),
    title: text('title'),
    linkType: text('link_type')
      .$type<SliderLinkType>()
      .notNull()
      .default('None' as SliderLinkType),
    entityId: integer('entity_id'),
    url: text('url'),
    displayOrder: integer('display_order').notNull().default(0),
    published: boolean('published').notNull().default(true),
    startDate: tstz('start_date'),
    endDate: tstz('end_date'),
    ...timestamps,
  },
  (t) => [
    index('home_sliders_published_order_idx').on(
      t.published,
      t.displayOrder,
      t.sliderId,
    ),
  ],
);
