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
