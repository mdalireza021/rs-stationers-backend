#!/usr/bin/env node
// Writes docs/coupons/coupon-openapi.json and docs/coupons/rs-stationers-coupons.postman_collection.json
// from the API's OpenAPI document, keeping only the coupon endpoints.
//
//   node scripts/generate-coupon-artifacts.mjs <openapi.json | url>
//
// Get the source from a running build with `SWAGGER_PATH=docs` (`GET /docs-json`), or from the live API
// once it has the coupon routes (https://rs-stationers-api.vercel.app/api/docs-json). The output is
// generated: change the DTO decorators or this script and run it again.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE_URL = 'https://rs-stationers-api.vercel.app/api/v1';
const PREFIX = '/api/v1';
const OUT = join(import.meta.dirname, '..', 'docs', 'coupons');

const source = process.argv[2];
if (!source)
  throw new Error('usage: generate-coupon-artifacts.mjs <openapi.json | url>');
const spec = JSON.parse(
  /^https?:/.test(source)
    ? await (await fetch(source)).text()
    : readFileSync(source, 'utf8'),
);
const METHODS = ['get', 'post', 'put', 'patch', 'delete'];
const isCouponPath = (p) =>
  p.startsWith(`${PREFIX}/admin/coupons`) ||
  p === `${PREFIX}/storefront/coupons/available` ||
  /^\/api\/v1\/storefront\/checkout\/(apply-coupon|validate-coupon|coupon)$/.test(
    p,
  );

// ---------------------------------------------------------------- filter the spec

const paths = {};
for (const [path, item] of Object.entries(spec.paths)) {
  if (isCouponPath(path)) paths[path.slice(PREFIX.length)] = item;
}

const schemas = spec.components.schemas;
const keep = new Set();
const walk = (value) => {
  if (Array.isArray(value)) return value.forEach(walk);
  if (!value || typeof value !== 'object') return;
  if (typeof value.$ref === 'string') {
    const name = value.$ref.split('/').pop();
    if (!keep.has(name)) {
      keep.add(name);
      walk(schemas[name]);
    }
  }
  Object.values(value).forEach(walk);
};
walk(paths);

const tags = new Set();
for (const item of Object.values(paths)) {
  for (const m of METHODS) for (const t of item[m]?.tags ?? []) tags.add(t);
}

const openapi = {
  openapi: spec.openapi,
  info: {
    title: 'Rs Stationers coupon API',
    description:
      'The coupon endpoints of the Rs Stationers API: coupon management for the admin app and coupon application at checkout for the storefront apps. Every request needs the `deviceId` header; the `Token` header carries the signed-in customer (administrators need the `ManageCoupons` permission).',
    version: spec.info.version,
  },
  servers: [{ url: BASE_URL }],
  tags: [...tags].sort().map((name) => ({ name })),
  paths,
  components: {
    securitySchemes: {
      deviceId: spec.components.securitySchemes.deviceId,
      token: spec.components.securitySchemes.token,
    },
    schemas: Object.fromEntries([...keep].sort().map((n) => [n, schemas[n]])),
  },
};
mkdirSync(OUT, { recursive: true });
writeFileSync(
  join(OUT, 'coupon-openapi.json'),
  JSON.stringify(openapi, null, 2) + '\n',
);

// ---------------------------------------------------------------- Postman collection

/** Request bodies, as in the handover documents. */
const BODIES = {
  'POST /admin/coupons': {
    code: 'EID25',
    name: 'Eid sale',
    description: '25% off, up to tk 200',
    discountType: 'PERCENTAGE',
    discountValue: '25',
    minimumOrderAmount: '500.00',
    maximumDiscountAmount: '200.00',
    startsAt: '2026-12-01',
    expiresAt: '2026-12-31',
    totalUsageLimit: 100,
    perCustomerUsageLimit: 1,
    firstOrderOnly: false,
    applicabilityScope: 'ALL_PRODUCTS',
    customerEligibility: 'ALL_CUSTOMERS',
    isPublic: true,
    status: 'ACTIVE',
  },
  'PATCH /admin/coupons/{id}': { name: 'Eid sale 2026', totalUsageLimit: 200 },
  'PATCH /admin/coupons/{id}/status': { status: 'INACTIVE' },
  'POST /storefront/checkout/apply-coupon': {
    Data: { CouponCode: 'EID25', ShippingAddressId: 1 },
  },
  'POST /storefront/checkout/validate-coupon': {
    Data: { CouponCode: 'EID25', ShippingAddressId: 1 },
  },
};

const QUERIES = {
  'GET /admin/coupons': [
    ['pageNumber', '1'],
    ['pageSize', '20'],
    ['search', 'eid'],
    ['status', 'ACTIVE'],
    ['validity', 'CURRENT'],
    ['sortBy', 'expiresAt'],
    ['sortOrder', 'asc'],
  ],
  'GET /admin/coupons/{id}/redemptions': [
    ['pageNumber', '1'],
    ['pageSize', '20'],
    ['status', 'REDEEMED'],
  ],
  'GET /storefront/checkout/coupon': [['ShippingAddressId', '1']],
  'DELETE /storefront/checkout/coupon': [['ShippingAddressId', '1']],
};

const variableFor = (path) =>
  path.startsWith('/admin/') ? '{{adminToken}}' : '{{customerToken}}';

const requests = { admin: [], storefront: [] };
for (const [path, item] of Object.entries(paths)) {
  for (const method of METHODS) {
    const op = item[method];
    if (!op) continue;
    const key = `${method.toUpperCase()} ${path}`;
    const body = BODIES[key];
    const query = QUERIES[key] ?? [];
    const segments = path
      .split('/')
      .filter(Boolean)
      .map((s) => (s === '{id}' ? '{{couponId}}' : s));
    const url = {
      raw: `{{baseUrl}}/${segments.join('/')}${query.length ? '?' + query.map(([k, v]) => `${k}=${v}`).join('&') : ''}`,
      host: ['{{baseUrl}}'],
      path: segments,
      ...(query.length
        ? { query: query.map(([key, value]) => ({ key, value })) }
        : {}),
    };
    requests[path.startsWith('/admin/') ? 'admin' : 'storefront'].push({
      name: op.summary,
      request: {
        method: method.toUpperCase(),
        description: op.description,
        header: [
          { key: 'deviceId', value: '{{deviceId}}' },
          { key: 'Token', value: variableFor(path) },
          ...(body ? [{ key: 'Content-Type', value: 'application/json' }] : []),
        ],
        ...(body
          ? {
              body: {
                mode: 'raw',
                raw: JSON.stringify(body, null, 2),
                options: { raw: { language: 'json' } },
              },
            }
          : {}),
        url,
      },
    });
  }
}

const collection = {
  info: {
    name: 'Rs Stationers coupons',
    description:
      'Coupon endpoints for the admin app and the storefront apps. Set `adminToken` to the Token of an administrator with the ManageCoupons permission, `customerToken` to a customer Token, and `couponId` to the `id` of a coupon from the list.',
    schema:
      'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  item: [
    { name: 'Admin - Coupons', item: requests.admin },
    { name: 'Storefront - Coupons', item: requests.storefront },
  ],
  variable: [
    { key: 'baseUrl', value: BASE_URL },
    { key: 'deviceId', value: 'postman-device-1' },
    { key: 'adminToken', value: '' },
    { key: 'customerToken', value: '' },
    { key: 'couponId', value: '' },
  ],
};
writeFileSync(
  join(OUT, 'rs-stationers-coupons.postman_collection.json'),
  JSON.stringify(collection, null, 2) + '\n',
);

const count = Object.values(paths).reduce(
  (n, item) => n + METHODS.filter((m) => item[m]).length,
  0,
);
console.log(`${count} operations, ${keep.size} schemas`);
