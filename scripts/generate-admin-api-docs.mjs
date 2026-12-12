#!/usr/bin/env node
// Generates docs/admin-api/ (Markdown reference + filtered OpenAPI) from the API's OpenAPI document.
//
//   node scripts/generate-admin-api-docs.mjs [--scope=admin|storefront] [source]
//
// `--scope=admin` (default) writes docs/admin-api/, `--scope=storefront` writes docs/storefront-api/
// (the storefront app's routes; the hand-written developer-guide.md there is kept).
// `source` is a file path or URL of the OpenAPI JSON. Default: the live API,
// https://rs-stationers-api.vercel.app/api/docs-json. The generated files are not edited by hand:
// change the DTO decorators or this script and regenerate.
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const DEFAULT_SOURCE = 'https://rs-stationers-api.vercel.app/api/docs-json';
const BASE_URL = 'https://rs-stationers-api.vercel.app';
const METHODS = ['get', 'post', 'put', 'patch', 'delete'];

const args = process.argv.slice(2);
const scope = (args.find((a) => a.startsWith('--scope=')) ?? '--scope=admin').slice(8);
if (!['admin', 'storefront'].includes(scope)) throw new Error(`unknown scope: ${scope}`);
const STORE = scope === 'storefront';
const OUT = join(import.meta.dirname, '..', 'docs', STORE ? 'storefront-api' : 'admin-api');
const NPM_SCRIPT = STORE ? 'docs:storefront-api' : 'docs:admin-api';
const OPENAPI_FILE = STORE ? 'openapi-storefront.json' : 'openapi-admin.json';
const source = args.find((a) => !a.startsWith('--')) ?? DEFAULT_SOURCE;
const spec = JSON.parse(
  /^https?:/.test(source)
    ? await (await fetch(source)).text()
    : readFileSync(source, 'utf8'),
);
const schemas = spec.components.schemas;

// ---------------------------------------------------------------- schema helpers

const refName = (ref) => ref.split('/').pop();
const deref = (s) => (s?.$ref ? schemas[refName(s.$ref)] : s);

/** The first usable branch of allOf / oneOf / anyOf, merged with the schema's own keys. */
function simplify(s) {
  s = deref(s) ?? {};
  const branch = s.allOf ?? s.oneOf ?? s.anyOf;
  if (!branch) return s;
  const { allOf, oneOf, anyOf, ...own } = s;
  const parts = (allOf ?? [branch.find((b) => b.type !== 'null') ?? branch[0]])
    .map((b) => simplify(b));
  const merged = Object.assign({}, ...parts, own);
  if (allOf) {
    merged.properties = Object.assign({}, ...parts.map((p) => p.properties ?? {}));
    merged.required = parts.flatMap((p) => p.required ?? []);
  }
  return merged;
}

function placeholder(s) {
  switch (s.type) {
    case 'integer':
    case 'number':
      return s.minimum ?? 0;
    case 'boolean':
      return false;
    case 'string':
      if (s.format === 'date-time') return '2026-01-01T00:00:00.000Z';
      if (s.format === 'date') return '2026-01-01';
      if (s.format === 'binary') return '(binary file)';
      return 'string';
    default:
      return null;
  }
}

function example(schema, depth = 0, seen = new Set()) {
  if (schema?.$ref) {
    const name = refName(schema.$ref);
    if (seen.has(name) || depth > 9) return null;
    seen = new Set(seen).add(name);
  }
  const s = simplify(schema);
  if (s.example !== undefined) return s.example;
  if (s.default !== undefined) return s.default;
  if (s.enum) return s.enum[0];
  if (s.type === 'array') return [example(s.items, depth + 1, seen)];
  if (s.type === 'object' || s.properties) {
    if (!s.properties) return s.additionalProperties ? {} : null;
    return Object.fromEntries(
      Object.entries(s.properties).map(([k, v]) => [k, example(v, depth + 1, seen)]),
    );
  }
  return placeholder(s);
}

function typeOf(schema) {
  const s = simplify(schema);
  let t;
  if (s.type === 'array') t = `${typeOf(s.items)}[]`;
  else if (s.enum) t = `enum`;
  else if (s.type === 'object' || s.properties) t = 'object';
  else t = s.format && s.type === 'string' ? `string (${s.format})` : (s.type ?? 'any');
  return s.nullable ? `${t} or null` : t;
}

function constraints(schema) {
  const s = simplify(schema);
  const c = [];
  if (s.enum) c.push(`one of ${s.enum.map((v) => `\`${v}\``).join(', ')}`);
  if (s.minimum !== undefined) c.push(`min ${s.minimum}`);
  if (s.maximum !== undefined) c.push(`max ${s.maximum}`);
  if (s.minLength !== undefined) c.push(`min length ${s.minLength}`);
  if (s.maxLength !== undefined) c.push(`max length ${s.maxLength}`);
  if (s.minItems !== undefined) c.push(`min ${s.minItems} items`);
  if (s.maxItems !== undefined) c.push(`max ${s.maxItems} items`);
  if (s.pattern) c.push(`pattern \`${s.pattern}\``);
  if (s.default !== undefined) c.push(`default \`${JSON.stringify(s.default)}\``);
  if (s.type === 'array' && simplify(s.items).enum)
    c.push(`items: ${simplify(s.items).enum.map((v) => `\`${v}\``).join(', ')}`);
  return c.join('; ');
}

/** Flattens a schema into [path, schema, required] rows (arrays as `name[]`). */
function flatten(schema, prefix = '', depth = 0, maxDepth = 4, seen = new Set()) {
  if (schema?.$ref) {
    const name = refName(schema.$ref);
    if (seen.has(name)) return [];
    seen = new Set(seen).add(name);
  }
  const s = simplify(schema);
  const rows = [];
  const required = new Set(s.required ?? []);
  for (const [key, prop] of Object.entries(s.properties ?? {})) {
    const path = prefix ? `${prefix}.${key}` : key;
    rows.push({ path, schema: prop, required: required.has(key) });
    if (depth + 1 >= maxDepth) continue;
    const p = simplify(prop);
    const inner = p.type === 'array' ? p.items : prop;
    const innerSimple = simplify(inner);
    if (innerSimple.properties) {
      const childPrefix = p.type === 'array' ? `${path}[]` : path;
      rows.push(...flatten(inner, childPrefix, depth + 1, maxDepth, seen));
    }
  }
  return rows;
}

const esc = (t) => String(t ?? '').replace(/\|/g, '\\|').replace(/\n+/g, ' ').trim();

function fieldTable(rows, withRequired) {
  if (rows.length === 0) return '';
  const head = withRequired
    ? '| Field | Type | Required | Rules | Description |\n| --- | --- | --- | --- | --- |'
    : '| Field | Type | Rules | Description |\n| --- | --- | --- | --- |';
  const body = rows.map((r) => {
    const s = simplify(r.schema);
    const desc = esc(s.description ?? r.schema.description);
    const common = [`\`${r.path}\``, esc(typeOf(r.schema))];
    return withRequired
      ? `| ${[...common, r.required ? 'yes' : 'no', esc(constraints(r.schema)), desc].join(' | ')} |`
      : `| ${[...common, esc(constraints(r.schema)), desc].join(' | ')} |`;
  });
  return `${head}\n${body.join('\n')}\n`;
}

const json = (v) => '```json\n' + JSON.stringify(v, null, 2) + '\n```\n';

// ---------------------------------------------------------------- collect operations

/** `Token` required, optional or not used, from the OpenAPI security alternatives. */
function tokenUse(op) {
  const alts = op.security ?? [];
  const withToken = alts.filter((a) => 'token' in a).length;
  if (withToken === 0) return 'none';
  return withToken === alts.length ? 'required' : 'optional';
}

const operations = [];
for (const [path, item] of Object.entries(spec.paths)) {
  const isAdmin = path.includes('/admin/');
  if (STORE ? isAdmin || /\/(internal|health)(\/|$)/.test(path) : !isAdmin) continue;
  for (const method of METHODS) {
    const op = item[method];
    if (!op) continue;
    const tag = (op.tags?.[0] ?? 'Admin').replace(/^Admin - /, '');
    // Admin: the permission the route needs. Storefront: how the Token is used.
    const permission = STORE
      ? tokenUse(op)
      : (/`([\w.]+)` permission/.exec(op.responses?.['403']?.description ?? '')?.[1] ??
        /`([\w.]+)` permission/.exec(op.description ?? '')?.[1] ??
        '');
    operations.push({ method: method.toUpperCase(), path, op, tag, permission });
  }
}

const slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const groups = new Map();
for (const o of operations) {
  if (!groups.has(o.tag)) groups.set(o.tag, []);
  groups.get(o.tag).push(o);
}
// Keep the order of the first appearance but put reports first (the dashboard is the first screen).
const FIRST = STORE ? 'Home' : 'Reports';
const tags = [...groups.keys()].sort((a, b) => (a === FIRST ? -1 : b === FIRST ? 1 : 0));

// GitHub's heading anchor: lowercase, drop punctuation except `-` and `_`, spaces become `-`.
const anchorOf = (o) =>
  `${o.method} ${o.path.replace('/api/v1', '')}`
    .toLowerCase()
    .replace(/[^\w\- ]/g, '')
    .replace(/ /g, '-');

// ---------------------------------------------------------------- per-operation markdown

function bodySection(o) {
  const rb = o.op.requestBody;
  if (!rb) return '';
  const [type, content] = Object.entries(rb.content)[0];
  const schema = content.schema;
  let out = `**Request body** (\`${type}\`${rb.required ? ', required' : ''})\n\n`;
  if (type === 'multipart/form-data') {
    out += fieldTable(flatten(schema, '', 0, 2), true) + '\n';
    return out;
  }
  out += fieldTable(flatten(schema, '', 0, 4), true) + '\nExample:\n\n' + json(example(schema));
  return out;
}

function paramsSection(o) {
  const params = o.op.parameters ?? [];
  if (params.length === 0) return '';
  const rows = params.map((p) => {
    const s = simplify(p.schema);
    return `| \`${p.name}\` | ${p.in} | ${esc(typeOf(p.schema))} | ${p.required ? 'yes' : 'no'} | ${esc(constraints(p.schema))} | ${esc(p.description ?? s.description)} |`;
  });
  return (
    '**Parameters**\n\n| Name | In | Type | Required | Rules | Description |\n| --- | --- | --- | --- | --- | --- |\n' +
    rows.join('\n') +
    '\n\n'
  );
}

/** Response schemas whose field table was already written in the file being generated. */
let fieldTablesShown = new Map();

function responsesSection(o) {
  let out = '**Responses**\n\n';
  const entries = Object.entries(o.op.responses);
  for (const [code, r] of entries) {
    const type = r.content ? Object.keys(r.content)[0] : null;
    const ok = code.startsWith('2');
    if (ok && type === 'application/json') {
      const schema = r.content[type].schema;
      out += `- **${code}** ${esc(r.description) || 'Success'}\n\n` + json(example(schema));
      const data = simplify(schema).properties?.data;
      const rows = data ? flatten(data, 'data', 0, 4) : [];
      const key = data?.$ref ?? JSON.stringify(data);
      if (rows.length > 0 && fieldTablesShown.has(key)) {
        out += `Fields of \`data\`: same as in [${fieldTablesShown.get(key).title}](#${fieldTablesShown.get(key).anchor}).\n\n`;
      } else if (rows.length > 0) {
        fieldTablesShown.set(key, { title: `${o.method} ${o.path.replace('/api/v1', '')}`, anchor: anchorOf(o) });
        out += `<details><summary>Fields of <code>data</code></summary>\n\n${fieldTable(rows, false)}\n</details>\n\n`;
      }
    } else if (ok) {
      out += `- **${code}** ${esc(r.description)} (\`${type}\`, not JSON: a file download)\n`;
    } else {
      out += `- **${code}** ${esc(r.description)}\n`;
    }
  }
  return out + '\n';
}

function operationMarkdown(o) {
  const shown = o.path.replace('/api/v1', '');
  const lines = [
    `### ${o.method} ${shown}`,
    '',
    `**${esc(o.op.summary)}**`,
    '',
    STORE
      ? `Token: ${{ required: '**required** (signed-in customer)', optional: 'optional (guest or signed-in customer; one that is sent must be valid)', none: 'not used' }[o.permission]}.`
      : `Permission: ${o.permission ? `\`${o.permission}\`` : 'none beyond a valid administrator `Token`'}.`,
    '',
  ];
  const desc = (o.op.description ?? '')
    .replace(/^Requires the `deviceId` header and the `Token` of a customer with the `[\w.]+` permission\.\s*/, '')
    .trim();
  if (desc) lines.push(desc, '');
  return lines.join('\n') + '\n' + paramsSection(o) + bodySection(o) + responsesSection(o);
}

// ---------------------------------------------------------------- write files

// Each scope clears only what it generates: the storefront folder keeps its hand-written guide.
if (STORE) {
  mkdirSync(OUT, { recursive: true });
  for (const f of readdirSync(OUT)) {
    if (f !== 'developer-guide.md') rmSync(join(OUT, f), { recursive: true, force: true });
  }
} else {
  // The hand-written system management guides are kept.
  const HAND_WRITTEN = new Set([
    'system-database-backup.md',
    'system-database-restore.md',
    'system-application-management.md',
    'system-management-api-reference.md',
  ]);
  mkdirSync(OUT, { recursive: true });
  for (const f of readdirSync(OUT)) {
    if (!HAND_WRITTEN.has(f)) rmSync(join(OUT, f), { recursive: true, force: true });
  }
}

const banner = (what) =>
  `<!-- Generated by scripts/generate-admin-api-docs.mjs from the OpenAPI document. Do not edit by hand: ${what}. -->\n\n`;

for (const tag of tags) {
  const ops = groups.get(tag);
  const index = ops
    .map((o) => `| \`${o.method}\` | [\`${o.path.replace('/api/v1', '')}\`](#${anchorOf(o)}) | ${esc(o.op.summary)} | ${o.permission ? `\`${o.permission}\`` : ''} |`)
    .join('\n');
  fieldTablesShown = new Map();
  const md =
    banner(`change the DTO decorators or the script, then run \`npm run ${NPM_SCRIPT}\``) +
    `# ${STORE ? 'Storefront' : 'Admin'} API: ${tag}\n\n` +
    `Back to the [${STORE ? 'storefront' : 'admin'} API overview](README.md). Base URL \`${BASE_URL}/api/v1\`. Every request needs the headers described in the overview.\n\n` +
    `| Method | Path | What it does | ${STORE ? 'Token' : 'Permission'} |\n| --- | --- | --- | --- |\n${index}\n\n` +
    ops.map(operationMarkdown).join('\n---\n\n');
  writeFileSync(join(OUT, `${slug(tag)}.md`), md);
}

// Filtered OpenAPI for Postman, Insomnia, Swagger Editor and code generators.
const keep = new Set();
const collect = (node) => {
  if (Array.isArray(node)) return node.forEach(collect);
  if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      if (k === '$ref' && typeof v === 'string') {
        const name = refName(v);
        if (!keep.has(name)) {
          keep.add(name);
          collect(schemas[name]);
        }
      } else collect(v);
    }
  }
};
const paths = {};
for (const o of operations) {
  (paths[o.path] ??= {})[o.method.toLowerCase()] = o.op;
}
collect(paths);
const filtered = {
  openapi: spec.openapi,
  info: {
    title: STORE ? 'Rs Stationers storefront API' : 'Rs Stationers admin API',
    description: STORE
      ? 'Storefront endpoints of the Rs Stationers API. Every request needs the `deviceId` header; `Token` is the signed-in customer.'
      : 'Admin endpoints of the Rs Stationers API. Every request needs the `deviceId` header and the `Token` of an administrator.',
    version: spec.info.version,
  },
  servers: [{ url: BASE_URL }],
  tags: tags.map((t) => ({ name: STORE ? t : `Admin - ${t}` })),
  paths,
  components: {
    securitySchemes: {
      deviceId: spec.components.securitySchemes.deviceId,
      token: spec.components.securitySchemes.token,
    },
    schemas: Object.fromEntries([...keep].sort().map((n) => [n, schemas[n]])),
  },
};
writeFileSync(join(OUT, OPENAPI_FILE), JSON.stringify(filtered, null, 2) + '\n');

// Overview.
const all = tags
  .flatMap((t) => groups.get(t).map((o) => ({ ...o, file: `${slug(t)}.md` })))
  .map((o) => `| \`${o.method}\` | [\`${o.path.replace('/api/v1', '')}\`](${o.file}#${anchorOf(o)}) | ${esc(o.op.summary)} | ${o.permission ? `\`${o.permission}\`` : ''} |`)
  .join('\n');
const files = tags
  .map((t) => `- [${t}](${slug(t)}.md): ${groups.get(t).length} endpoints`)
  .join('\n');
const errorExample = example({ $ref: '#/components/schemas/ApiErrorResponseDto' });

const storefrontReadme = () => `${banner(`run \`npm run ${NPM_SCRIPT}\``)}# Storefront API reference

For the storefront mobile app team. Every storefront endpoint with its HTTP method, path, parameters,
request body and response JSON. ${operations.length} endpoints in ${tags.length} areas.

Start with the [developer guide](developer-guide.md): the flows, the order to build the screens in
and the rules that cause most bugs. This reference is the field-level detail.

Also available:

- [\`${OPENAPI_FILE}\`](${OPENAPI_FILE}): the same endpoints as an OpenAPI 3 file. Import it into
  Postman or Insomnia, or feed it to a code generator (Dart, Kotlin, Swift...).
- Live Swagger UI: <${BASE_URL}/api/docs> (try requests in the browser).

## Base URL and headers

Base URL: \`${BASE_URL}/api/v1\`. All paths below are relative to it.

| Header | Value |
| --- | --- |
| \`deviceId\` | A stable id the app makes up once per install (1-128 characters: letters, digits, \`.\`, \`_\`, \`:\`, \`-\`). **Required on every request.** A guest's cart and wishlist belong to it. |
| \`Token\` | The customer JWT from sign-in (\`POST /customer/login\`, valid 30 days). The raw token, **no \`Bearer\` prefix**. Required, optional or unused per endpoint (the Token column). A \`Token\` that is sent must be valid, even where it is optional. |
| \`Idempotency-Key\` | \`POST /checkout/confirm\` only: a new UUID for each "Place order", reused on retries of that order. |
| \`Content-Type\` | \`application/json\` for bodies. |

## Response envelope

Every response, success or error, has the same three properties:

\`\`\`json
{ "Data": {}, "Message": "", "ErrorList": [] }
\`\`\`

On an error \`Data\` is usually null and \`ErrorList\` holds one message per problem (a field-level
message for a bad input). Show \`ErrorList\` to the user where it is meant for them; do not parse it.

${json(example({ $ref: '#/components/schemas/MobileErrorResponseDto' }))}
| Status | Meaning |
| --- | --- |
| 400 | Bad input, an unknown body property, or a missing or invalid \`deviceId\`. \`ErrorList\` says why |
| 401 | \`Token\` invalid, expired or signed out, or an endpoint that needs one got none. Sign in again |
| 403 | The account is inactive or not allowed |
| 404 | The record does not exist, is not published, or belongs to someone else |
| 409 | Not allowed now: a value already exists, stock ran out, the order cannot be cancelled any more, or at checkout the total changed since the customer saw it (\`Data\` then holds the new summary) |
| 422 | \`Idempotency-Key\` already used with a different checkout body: use a new key |
| 429 | Too many requests or sign-in attempts. Wait \`Retry-After\` seconds |
| 503 | A dependency is not configured or the store is busy (email, database). Retry later; honour \`Retry-After\` when sent |

## Conventions

- **Ids** are numbers (\`productId\`, \`orderId\`...), never database row ids. Cart and wishlist line ids are
  integers (\`/shoppingcart/items/42\`); they were 24-character strings before the move to PostgreSQL.
- **Property names** are PascalCase (\`FirstName\`, \`PageNumber\`) in bodies, query strings and responses.
- **Unknown properties** in a JSON body are a 400. Send only documented fields.
- **Paging:** \`PageNumber\` (from 1), \`PageSize\` (1-100, default 20), \`OrderBy\`.
- **Dates:** responses are UTC ISO 8601.

## Areas

${files}

## All endpoints

| Method | Path | What it does | Token |
| --- | --- | --- | --- |
${all}
`;

const readme = STORE ? storefrontReadme() : `${banner('run `npm run docs:admin-api`')}# Admin API reference

For the mobile app team. Every admin endpoint with its HTTP method, path, permission, parameters,
request body and response JSON. ${operations.length} endpoints in ${tags.length} areas.

Also available:

- [\`openapi-admin.json\`](openapi-admin.json): the same endpoints as an OpenAPI 3 file. Import it into
  Postman, Insomnia or Swagger Editor, or feed it to a code generator (Dart, Kotlin, Swift...).
- Live Swagger UI: <${BASE_URL}/api/docs> (try requests in the browser).
- Background and flows (sign-in, first administrator): [../api-guide.md](../api-guide.md).

## Base URL and headers

Base URL: \`${BASE_URL}/api/v1\`. All paths below are relative to it.

| Header | Value |
| --- | --- |
| \`deviceId\` | A stable id the app makes up once per install (1-128 characters: letters, digits, \`.\`, \`_\`, \`:\`, \`-\`). **Required on every request.** |
| \`Token\` | The customer JWT from sign-in (\`POST /customer/login\`, valid 30 days). The raw token, **no \`Bearer\` prefix**. The account must have the \`Administrators\` role. |
| \`Content-Type\` | \`application/json\` for bodies; \`multipart/form-data\` only for the picture upload. |

There is no separate admin login: an administrator is a normal customer with the \`Administrators\` role.
Roles are read from the database on every call, so removing a role takes effect at once. To find out
whether the signed-in account is an administrator, call \`GET /admin/reports/dashboard\` (200 means yes,
403 means no).

## Response envelope

Success (every JSON response; the payload is always in \`data\`):

\`\`\`json
{ "success": true, "message": "Products", "timestamp": "2026-01-01T00:00:00.000Z", "data": {} }
\`\`\`

Error (any non-2xx status; \`errors\` lists field-level problems when there are any):

${json(errorExample)}
| Status | Meaning |
| --- | --- |
| 400 | Bad input or a missing \`deviceId\`. \`errors\` has one message per field |
| 401 | \`Token\` missing, invalid, expired or signed out. Sign in again |
| 403 | Signed in, but the account lacks the permission the endpoint needs |
| 404 | The record does not exist (or is deleted) |
| 409 | The action is not allowed in the current state (for example shipping a cancelled order), or the value already exists, or someone changed the record first |
| 413 | Upload or export larger than the 4 MB limit |
| 429 | Too many requests or sign-in attempts. Wait \`Retry-After\` seconds |
| 502 / 503 | A dependency failed or is not configured (picture storage, email) |

## Conventions

- **Ids** are numbers (\`productId\`, \`orderId\`...), never database row ids.
- **Paging:** list endpoints take \`pageNumber\` (from 1) and \`pageSize\` (1-100, default 20) and answer with
  \`data.items\` and the paging fields (see each endpoint).
- **Dates:** responses are UTC ISO 8601. A date without a time in a filter means that whole day in Dhaka
  time (UTC+06:00). Filters named \`...From\` / \`...To\` include both days.
- **CSV exports** (\`.../export\`) answer with a UTF-8 CSV file, not JSON, limited to 10,000 rows or 4 MB.
- **Permissions:** \`Administrators\` hold every permission today. An endpoint's permission is shown with it.

## Areas

${files}

## All endpoints

| Method | Path | What it does | Permission |
| --- | --- | --- | --- |
${all}
`;
writeFileSync(join(OUT, 'README.md'), readme);

console.log(`${operations.length} operations, ${tags.length} areas, ${keep.size} schemas -> ${OUT}`);
