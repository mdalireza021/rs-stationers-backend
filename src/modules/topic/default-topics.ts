/** A topic the store starts with: `npm run db:seed:topics` adds the missing ones. */
export interface DefaultTopic {
  systemName: string;
  title: string;
  body: string;
  displayOrder: number;
}

const placeholder = (what: string): string =>
  `<p>Put your ${what} here. Edit this page in the admin API (Admin - Topics).</p>`;

/**
 * The system topics, as nopCommerce's: the site links them in its footer,
 * and they cannot be deleted. Seeding never changes an existing topic.
 */
export const DEFAULT_TOPICS: readonly DefaultTopic[] = [
  {
    systemName: 'AboutUs',
    title: 'About us',
    body: placeholder('"About us" information'),
    displayOrder: 1,
  },
  {
    systemName: 'ShippingInfo',
    title: 'Shipping information',
    body: placeholder('shipping information'),
    displayOrder: 2,
  },
  {
    systemName: 'ReturnPolicy',
    title: 'Return policy',
    body: placeholder('return policy'),
    displayOrder: 3,
  },
  {
    systemName: 'PrivacyInfo',
    title: 'Privacy notice',
    body: placeholder('privacy notice'),
    displayOrder: 4,
  },
  {
    systemName: 'ConditionsOfUse',
    title: 'Conditions of use',
    body: placeholder('conditions of use'),
    displayOrder: 5,
  },
];
