# Deployment log

_Purpose: what each production deployment shipped and how it was checked. Newest first. The steps
are in [deployment.md](deployment.md#redeploy). No secrets, account identifiers or per-deployment
Vercel URLs here._

## Entry template

Copy this above the newest entry. Write what happened, including failures and anything skipped.

```markdown
## YYYY-MM-DD: short title

- Tag / commit: `deploy-YYYY-MM-DD` (`<sha>`), pull request link
- Previous: tag or commit of the deployment before
- Changes:
- Client impact: breaking or behaviour changes for the apps
- Environment: variables added, changed or removed (names only)
- Database: indexes, migrations, seeds run
- Checks: local suites, CI, live checks, with results
- Not verified: what was skipped and why
- Result: succeeded, failed or rolled back, with follow-ups
```

## 2026-12-07: mobile API

- Tag / commit: `deploy-2026-12-07` (`3be726a`),
  [pull request 1](https://github.com/mdalireza021/rs-stationers-backend/pull/1)
- Previous: `828d2a4` (2026-12-06)
- Changes: `POST /appstart`, admin device list, encrypted Firebase service account storage; devices
  follow sign-in, sign-out and account changes; app landing settings return cart and wishlist counts
  and `CountryCode`; storefront API reference and app integration guides
- Client impact: `PUT /admin/settings/app-landing` now requires `countryCode` (`''` is allowed) and
  the `ManageMobileApiConfiguration` permission. `GET /home/applandingsettings` can answer 401 for a
  token its account no longer accepts
- Environment: added `CREDENTIALS_ENCRYPTION_KEY`; removed `NODE_OPTIONS` (hidden value, not
  recoverable; the runbook warns against setting it)
- Database: `db:indexes` run before the deploy, all 22 collections in place (new: `mobile_devices`)
- Checks: format, lint, unit (1101), e2e (291), integration (89), build, boot with `require(esm)` off
  and CI passed. Live: health 200 with the database connected, 119 API paths including the new ones,
  Swagger UI renders, landing settings 200, admin mobile routes 401 without a token, no errors or 5xx
  in the new deployment's logs
- Not verified: `POST /appstart` on production (it would store a fake device); Firebase upload (no
  administrator account yet)
- Result: succeeded

## 2026-12-06: first deployment

Written afterwards from the project docs; what they do not record is unknown.

- Tag / commit: no tag. Code of `828d2a4`, uploaded from the working tree with the Vercel CLI
- Previous: none
- Changes: the storefront and admin API on Vercel (Node 22) with MongoDB Atlas
- Client impact: first release
- Environment: `MONGODB_URI`, `JWT_SECRET`, `CRON_SECRET`, `NODE_ENV`, `SWAGGER_ENABLED`,
  `CORS_ORIGINS`, `APP_NAME`
- Database: demo catalog loaded; other commands run are unknown
- Checks: unknown
- Not verified: unknown
- Result: succeeded. A later upload, without a commit, loaded Swagger UI from a CDN to fix a blank
  `/api/docs` page (date unknown)
