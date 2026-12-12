# Supabase database

The app uses a Supabase Postgres database. Schema and migrations live in this
folder; the frontend connects with `VITE_SUPABASE_URL` and
`VITE_SUPABASE_ANON_KEY` (see `.env.example`).

## Credentials

**Never commit database passwords or connection strings.** The seed script and
any restore command read the connection string from an environment variable:

```bash
export SUPABASE_DB_URL='postgresql://postgres.<project-ref>:<password>@aws-1-eu-west-1.pooler.supabase.com:5432/postgres?sslmode=require'
```

Use the **session pooler** (port `5432`) for long-running scripts and backups.
The transaction pooler (port `6543`) is meant for short-lived application
queries. URL-encode special characters in the password (`@` → `%40`).

## Schema and migrations

- `schema.sql` — the original full schema.
- `migrations/` — incremental changes applied after the original schema.
- `seed_year.py` — generates a full year of coherent demo data. It **wipes the
  transactional tables first**, so only run it against a test database or when
  you deliberately want to reset the data.

```bash
export SUPABASE_DB_URL='postgresql://...'
python3 supabase/seed_year.py
```

## Backups

Automated backups run in the private repository
[`tonny-uict/luk54-ops`](https://github.com/tonny-uict/luk54-ops):

- A daily GitHub Actions workflow creates a full dump and a public-schema dump.
- Dumps are published as private GitHub Release assets with 90-day retention.
- A daily keep-alive query prevents the free Supabase project from being paused
  for inactivity.

The database backup covers **data**, not Supabase Storage files (uploaded
documents) or project configuration. See the ops repository README for restore
instructions and limitations.

## Security

If a database password is ever committed or shared, rotate it immediately in
**Supabase → Project Settings → Database → Reset database password**, then
update the `SUPABASE_DB_URL` secret in the ops repository. Removing the password
from the latest commit is not enough: it remains in git history.
