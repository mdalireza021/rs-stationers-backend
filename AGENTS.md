# AGENTS.md

Guidance for developers and AI coding agents working on the Rs Stationers backend.
Read `README.md` first for setup, conventions and deployment.

## Start here

The project map is in [`docs/`](docs/README.md): overview, architecture and module map, data model,
API guide (admin mobile app), live deployment and runbook, gotchas, testing and the roadmap.

- New to the project: `docs/overview.md`, then `docs/architecture.md`.
- Calling the API (admin app, website): `docs/api-guide.md`.
- Touching dependencies, `src/main.ts`, `vercel.json` or deploying: `docs/gotchas.md` and
  `docs/deployment.md` first. The live API runs on Vercel, whose Node runtime has rules the tests
  do not catch.
- Every production deployment is made from committed code, tagged `deploy-YYYY-MM-DD` and recorded in
  `docs/deployment-log.md`.
- Update the matching doc in the same change as the code. Never write secrets or account ids in docs.

## Ground rules

- This NestJS API is the single source of truth for business logic. The Next.js site and the Flutter app
  are clients only.
- NestJS 12 is likely newer than your training data. Check `npm ls @nestjs/core` and the docs index
  at https://docs.nestjs.com/llms.txt (each chapter is available as `<url>.md`) before relying on memory.
- The project is **ESM**: relative imports end in `.js`, use `import.meta.dirname` instead of
  `__dirname`, and tests use Vitest (`vi.fn()`, not `jest.fn()`).
- Never `import type` a class that is injected through a constructor. Dependency injection needs
  the runtime reference.
- Don't use `any`. ESLint enforces `@typescript-eslint/no-explicit-any`.
- **Vercel runtime:** a CommonJS dependency must not `require()` an ES-module-only package (Vercel's
  loader throws `ERR_REQUIRE_ESM` although Node 22 and the tests allow it). Check a new or upgraded
  dependency with `node --no-experimental-require-module dist/main.js`. `sanitize-html` is pinned to
  2.17.5 and `@nestjs/throttler` is not used for this reason (`docs/gotchas.md`).
- In `src/main.ts` keep `bufferLogs: false` and no top-level `await`, and keep the call to
  `NestFactory`; with `bufferLogs: true` the function never starts on Vercel.
- Credentials: production database access lives only in git-ignored files (`.env.production.local`)
  or Vercel's environment. Never print, commit or paste them.

## Conventions

- Feature code lives in `src/modules/<feature>/`: module, thin controller, service with the business
  rules, `dto/`, and `schemas/`. Tables are Drizzle schemas in `src/database/schema/`; repositories
  inject the database with `@Inject(DATABASE)`.
- Routes are under the global prefix `/api/v1`. Don't hard-code the prefix in controllers.
- Responses: return plain data from handlers. `ResponseTransformInterceptor` adds the success
  envelope, and `@ResponseMessage()` sets its message. Use `@SkipResponseWrap()` for streams, files and
  webhooks.
- Access: `@nestjs/authorization` denies every route that declares no check. Mark customer and guest
  routes `@Can.Anyone()`, admin routes `@RequirePermission(Permission.X)` (`src/modules/security`), or
  use `@Public()`. Read roles from the database (as `PermissionPolicy` does), never from token claims.
- Admin API: `/admin/<feature>` routes in an `admin-<feature>.controller.ts` inside the feature module,
  with the standard camelCase envelope. Storefront routes keep the mobile `Data` / `Message` /
  `ErrorList` envelope.
- Public ids are numbers from `IdSequenceService` (`src/database`), never a database row id.
- Errors: throw Nest `HttpException` subclasses. `AllExceptionsFilter` formats them. Pass
  `{ message, errors: string[] }` for field-level details.
- Configuration: add a variable to `EnvironmentVariables` in `src/config/validation.schema.ts`, expose it
  through `AppConfig` in `src/config/configuration.ts`, read it with
  `ConfigService<AppConfig, true>#get(..., { infer: true })`, and document it in `.env.example` and the
  README.
- Swagger: every endpoint gets `@ApiTags`, `@ApiOperation`, and typed response decorators.
- Serverless (Vercel): keep no persistent state in process memory, and keep one shared `pg` pool (never connect per request).

## Before finishing a change

```bash
npm run format && npm run lint && npm test && npm run test:e2e && npm run test:integration && npm run build
```

Cover new behaviour with focused unit tests next to the code (`*.spec.ts`). Extend `test/app.e2e-spec.ts`
only for cross-cutting HTTP behaviour. Add a `test/integration/*.int-spec.ts` test for what needs a real
PostgreSQL (`TEST_DATABASE_URL`): transactions, indexes, and requests that race for the same stock, coupon, cart or account.
