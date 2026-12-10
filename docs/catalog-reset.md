# Catalog reset

_Purpose: the one-time removal of the old catalog data before the variant-based product management
replaces it, and how to undo it. No secrets here._

**Run on production on 2026-12-10**, followed by migrations `0005` and `0006`. A dump taken just
before it was restore-tested. Do not run it again: it aborts on any other data.

## What it removes

`scripts/catalog-reset/reset.sql` deletes one product (`productId` 1) and the three cart lines that
hold it. Categories, manufacturers and combinations were already empty. It aborts, changing nothing,
if the database holds other catalog rows. Customers, orders, shipping and everything else stay. The
`productId` counter stays, so the id is not handed out again. Pictures in Cloudinary stay.

The old `public` catalog tables are not dropped: cart, order, discount, report, home and push code
still use them until each moves to the `catalog` schema ([data-model.md](data-model.md)).

## Before running it

The server is PostgreSQL 17, so use the PostgreSQL 17 client tools. Use the direct (unpooled) host.

```bash
pg_dump "$DATABASE_URL_UNPOOLED" -Fc -f <backup folder outside the repository>/rs_stationers_db.dump
```

The dump holds customer data and password hashes: keep the folder private. Restore it into a local,
empty database (`pg_restore --no-owner --no-privileges --exit-on-error -d <db> <dump>`) and compare
the row counts (`scripts/catalog-reset/verify.sql`) before relying on it.

## Run

```bash
psql "$DATABASE_URL_UNPOOLED" -X -v ON_ERROR_STOP=1 -f scripts/catalog-reset/reset.sql
```

## Recovery

- Only the deleted rows (the tables are empty after the reset):

  ```bash
  pg_restore --data-only --single-transaction --no-owner -t products -t product_combinations -t shopping_cart_items -d "$DATABASE_URL_UNPOOLED" <dump>
  ```

- The whole database: restore the dump into a new database, or use a Neon branch taken before the
  reset, and point `DATABASE_URL` at it.
