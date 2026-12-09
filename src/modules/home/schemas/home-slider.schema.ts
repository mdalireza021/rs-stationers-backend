import type { WithOptionalTimestamps } from '../../../database/schema/common.js';
import type { homeSliders } from '../../../database/schema/content.js';

/**
 * A slide of the home page slider, as nopCommerce's Nivo slider: a picture
 * that may lead to a product, category, brand, topic or URL, shown while
 * published and between its dates (a row of `home_sliders`).
 */
export type HomeSlider = WithOptionalTimestamps<
  typeof homeSliders.$inferSelect
>;
