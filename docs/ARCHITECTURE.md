# System Architecture — Job Market Intelligence

**Author:** Arafatullah Rifat (`arafatullahrifat09@gmail.com`)

## High-Level Architecture

![System Architecture](images/system-architecture.jpg)

Job Market Intelligence is architected as a modular full-stack TypeScript application with an automatic dual-mode runtime so it operates seamlessly both as a **live Node.js + SQLite full-stack server** and as a **zero-cost live GitHub Pages deployment**.

---

## Layer Breakdown

### 1. Ingestion & ETL Pipeline (`server/services/connectors.ts`)
- **17 Live Zero-Key Public Connectors**:
  - **Bangladesh Domestic**: `syncBdjobs()` (BDJobs.com Public Search API across general recent pages + Software/Data/Developer/Analyst queries with disclosed `Tk.` monthly BDT salaries) and `syncSmartRecruiters()` (Dhaka corporate boards with full descriptions).
  - **Global & Remote Vacancy Boards**: `syncJobicy()`, `syncRemotive()`, `syncArbeitnow()`, `syncHimalayas()`, `syncRemoteOk()`, `syncWorkingNomads()`, `syncWeWorkRemotely()`, `syncGreenhouseBoards()`, `syncLeverBoards()`, `syncAshbyBoards()`.
  - **Official Macroeconomic Statistics**: `syncWorldBankIndicators()` (16 WDI/ILO annual indicators across 7 countries), `syncBlsIndicators()`, `syncEurostatIndicators()`.
  - **Reference FX & Taxonomies**: `syncExchangeRates()` (ECB Frankfurter + Open ExchangeRate API for BDT), `lookupEscoOccupation()` (live European Commission ESCO REST API).
- **Scheduler**: Startup gap-sync (`syncMissingFreeSources()`) plus configurable interval background refresh (`ENABLE_AUTO_SYNC=true`, `AUTO_SYNC_INTERVAL_MINUTES=360`).

### 2. Normalization & Validation (`server/lib/normalization.ts`)
- HTML stripping (`stripHtml`) and URL protocol validation (`sanitizeExternalUrl`).
- Geographic normalization (`normalizeCountry`), occupation classification (`classifyOccupation`), industry normalization (`normalizeIndustry`), numeric-year experience extraction (`extractExperienceLevel`), and work-mode classification (`normalizeRemoteType`).
- Multi-currency & BDT `Tk.` salary parser and plausibility validator (`parseSalaryString`, `validateSalaryValues`, `convertToAnnualUSD`).
- Word-boundary O*NET/ESCO skill extraction (`extractSkillsFromText`) and SHA-256 deduplication (`computeDedupHash`).

### 3. Relational Database (`server/db.ts`)
SQLite (`better-sqlite3`, WAL mode, `foreign_keys = ON`) with normalized tables:
- `data_sources`, `countries`, `industries`, `skills`
- `jobs` (indexed by `country_code`, `industry`, `occupation`, `listing_status`, `source_posted_at`, `(source_id, external_job_id)`)
- `job_skills` (many-to-many junction table)
- `labor_indicators` (unique on `(country_code, indicator_code, year)`)
- `exchange_rates`, `sync_logs`, `saved_career_analyses`, `app_config`

### 4. REST API & Grounded Synthesis (`server.ts`, `server/services/analytics.ts`, `server/services/gemini.ts`)
- **Public Analytics Routes**: `/api/health`, `/api/filters`, `/api/overview`, `/api/analytics/global`, `/api/analytics/countries`, `/api/analytics/salaries`, `/api/analytics/skills`, `/api/analytics/employment`, `/api/jobs`, `/api/jobs/:id`, `/api/career/analyze`, `/api/career/saved`, `/api/esco/lookup`, `/api/insights`, `/api/sources`.
- **Database-Grounded Synthesis Routes**: `/api/ai/status`, `/api/ai/market-brief`, `/api/ai/career-roadmap`, `/api/ai/ask` (strictly server-side via `@google/genai`, `gemini-4-hydrogen`, schema-validated JSON output).
- **Protected Admin Routes**: `/api/admin/*`, `/api/sync`, `/api/import/csv` (scrypt-hashed passcodes + bearer session tokens).

### 5. Dual-Mode Frontend & GitHub Pages Static Engine (`src/`)
- **11 React 19 + TypeScript + Tailwind CSS v4 + Recharts Modules** sharing `src/lib/api.ts`.
- **Automatic Static Fallback (`src/lib/staticEngine.ts`)**: When deployed on GitHub Pages (`VITE_STATIC_MODE=true`), `apiFetch` routes analytical queries transparently to the client-side engine operating over the daily GitHub Actions synced snapshot (`public/data/static-snapshot.json`), while calling the CORS-enabled European Commission ESCO API directly and persisting saved career analyses in `localStorage`.
