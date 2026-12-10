-- Row count of every table. Read-only; run before and after reset.sql.
SELECT table_schema || '.' || table_name AS "table",
       (xpath('/row/c/text()', query_to_xml(
          format('SELECT count(*) AS c FROM %I.%I', table_schema, table_name),
          false, true, '')))[1]::text::bigint AS rows
  FROM information_schema.tables
 WHERE table_type = 'BASE TABLE'
   AND table_schema IN ('public', 'catalog', 'drizzle')
 ORDER BY 1;
