# Architecture & Database Schema

## System Overview

Job Market Intelligence runs as a unified full-stack Node.js + Express (`server.ts`) and React + Vite SPA application:

1. **Ingestion Layer (`server/services/connectors.ts`)**: Fetches verified external public APIs with request timeouts, retry backoff, Zod schema validation, deduplication (`SHA-256`), O*NET/ESCO skill extraction, and audit logging into `sync_logs`.
2. **Relational Storage (`server/db.ts`)**: SQLite database in WAL mode with enforced foreign keys and query indexes across 11 normalized tables:
   - `countries`, `data_sources`, `industries`, `skills`
   - `jobs`, `job_skills`
   - `labor_indicators`, `exchange_rates`
   - `sync_logs`, `saved_career_analyses`, `app_settings`
3. **Analytics Engine (`server/services/analytics.ts`)**: Parameterized SQL aggregations separating official World Bank indicators (`labor_indicators`) from job advertisements (`jobs`), preserving original salary currency/period alongside annualized conversions.
4. **Security (`server/lib/security.ts`)**:
   - All SQL queries are parameterized via prepared statements.
   - Administrative sync and CSV import routes require a server-verified `Authorization: Bearer` token obtained via `scrypt`-verified passcode login or one-time first-run claim (or `ADMIN_SYNC_PASSCODE` env var).
   - External job URLs are validated to allow only `http:` / `https:`.
   - CSV exports neutralize spreadsheet formula injection (`=`, `+`, `-`, `@`).

## REST API Endpoints

- `GET /api/overview` — KPI summary, country/industry/skill breakdown, posting trend, recent jobs
- `GET /api/analytics/global` — Multi-filter global market distributions
- `GET /api/analytics/countries` — Side-by-side official labor vs. job advertisement benchmarks
- `GET /api/analytics/salaries` — Currency-normalized salary aggregations and original-pay audit table
- `GET /api/analytics/skills` — Skill rankings, co-occurrence pairs, country & time trends
- `GET /api/analytics/employment` — Official World Bank historical labor indicators
- `GET /api/insights` — Deterministic calculated analytical findings
- `GET /api/jobs`, `GET /api/jobs/:id`, `GET /api/jobs/export` — Paginated search, detail, and CSV export
- `GET|POST /api/career/analyze`, `GET|POST /api/career/saved`, `DELETE /api/career/saved/:id`
- `GET /api/sources`, `GET /api/sync/status`
- `GET /api/admin/status`, `POST /api/admin/claim`, `POST /api/admin/login`, `POST /api/admin/logout`
- `POST /api/sync`, `POST /api/import/csv` (Administrator Bearer token required)
