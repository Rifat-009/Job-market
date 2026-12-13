# Job Market Intelligence — Global & Bangladesh Career Analytics Platform

[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-059669?style=flat-square&logo=githubpages&logoColor=white)](https://rifat-009.github.io/job-market-intelligence/)
[![React 19](https://img.shields.io/badge/React-19-1D4ED8?style=flat-square&logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-Express%20%2B%20SQLite-0D9488?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org/)
[![Live Free APIs](https://img.shields.io/badge/Live%20Public%20APIs-17%20Connected-059669?style=flat-square)](#integrated-live-data-sources)
[![License: MIT](https://img.shields.io/badge/License-MIT-475569?style=flat-square)](./LICENSE)

A production-grade, full-stack labor-market and career analytics platform I designed and engineered to benchmark **Bangladesh (`BGD`)** against major international economies (**United States, United Kingdom, Germany, Canada, Australia, and India**).

Every metric in the platform is computed strictly from **real, live public APIs** and **official macroeconomic statistical databases**—never fabricated or guessed—combining **17 zero-key public data pipelines**, a normalized **SQLite relational warehouse**, **transparent BDT/USD currency conversion**, **O*NET & live European Commission ESCO competency standards**, and **automated daily GitHub Pages deployment**.

**Live Interactive App:** [https://rifat-009.github.io/job-market-intelligence/](https://rifat-009.github.io/job-market-intelligence/)

![Job Market Intelligence Executive Overview](docs/images/overview-dashboard.jpg)

---

## Live Deployment & Modes

| Deployment Mode | Hosting Target | Capabilities | Data Freshness |
| :--- | :--- | :--- | :--- |
| **Static Live Web App** | **GitHub Pages** (`.github/workflows/deploy-pages.yml`) | All 11 interactive pages, Bangladesh & Global filters, BDT/USD salary charts, Job Explorer search & pagination, Career Skills Analyzer, live ESCO API lookup, CSV & Excel exports | Auto-synced **daily at 06:00 UTC** via GitHub Actions across all 17 free live APIs |
| **Full-Stack Server** | Local Node.js / Cloud Run / Render / Railway | Everything above **plus** live 6-hour background auto-sync, SQLite persistence, Historical CSV Importer, and server-side grounded synthesis (Executive Briefs, Market Q&A, 8-Week Career Roadmaps) | Real-time startup sync + background refresh every 6 hours |

> **Deploy to GitHub Pages in 60 seconds:** Push to the `main` branch and open **Settings → Pages → Source: GitHub Actions**. The workflow automatically installs dependencies, runs unit tests & TypeScript validation, syncs all 17 free public APIs (with verified snapshot fallback), builds with the repository's exact base path, and deploys live. See [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) for full instructions.

---

## Key Visual Highlights

### 1. Bangladesh Domestic Salary Analytics (Real Disclosed BDT `Tk.` Pay)
Parses and validates real employer-disclosed monthly `Tk.` ranges from **BDJobs.com** alongside global multi-currency boards, displaying exact annual and approximate monthly BDT figures (`~৳25,000/mo` median across validated disclosures), experience-level progression, salary distribution histograms, and a transparent Original-vs-Converted audit table.

![Bangladesh Domestic Salary Analytics in BDT](docs/images/bangladesh-salary-analytics.jpg)

### 2. Career Skills Analyzer, 8-Week Roadmap & Live ESCO Integration
Calculates transparent skill-gap coverage `(matched / required) × 100` against live Bangladesh and international job postings, queries the live **European Commission ESCO REST API** for official ISCO-08 essential competencies, saves progress snapshots, and generates structured 8-week learning roadmaps.

![Career Skills Analyzer and 8-Week Learning Roadmap](docs/images/career-skills-analyzer.jpg)

---

## Platform Modules (11 Interactive Views)

1. **Overview Dashboard** — Live database KPIs, one-click **Bangladesh Only**, **Bangladesh + Worldwide Remote**, and **Global** focus switchers, country/industry demand charts, top skills, posting timeline, and data-source health.
2. **Global Job Market** — 7-dimension filtering (country, industry, occupation, contract type, experience tier, remote/hybrid/onsite mode, and date) updating cross-filtered charts and top job titles.
3. **Country Comparison** — Side-by-side benchmarking across BGD, USA, GBR, DEU, CAN, AUS, and IND that strictly separates official World Bank / ILO national indicators from collected public job advertisements.
4. **Salary Analytics** — Multi-currency normalized compensation analytics (`BDT`, `USD`, `EUR`, `GBP`, `CAD`, `AUD`, `INR`) with exact same-currency preservation (zero FX round-trip drift), monthly equivalents, sample size disclosure (`n`), and a row-level audit table.
5. **Skills Analytics** — Deterministic extraction across 38 O*NET & ESCO aligned technical and soft competencies, multi-skill trend comparison, category split, and pairwise co-occurrence bundles.
6. **Job Explorer** — Full-text search, 7 filters, multi-column sorting, server-side pagination, detailed job inspection drawer with direct source attribution links, and filtered CSV / Excel exports.
7. **Career Skills Analyzer** — Interactive skill-gap calculator, persistent saved comparisons, live European Commission ESCO occupation lookup, and structured 8-week learning roadmaps.
8. **Employment Trends** — Historical macroeconomic trends (2010–present) across **16 official World Bank WDI/ILO indicators** (including Bangladesh graduate unemployment, youth unemployment, total labor force, sectoral shares, GDP per capita, tertiary enrollment, and internet adoption), plus U.S. BLS and Eurostat series.
9. **Data Insights** — Deterministic SQL-calculated findings disclosing dataset, time period, sample size, and calculation method, paired with grounded Executive Market Briefs and interactive Q&A.
10. **Data Sources & Methodology** — Complete source registry with license terms, attribution, known limitations, synchronization audit logs, protected manual sync controls, and a validated Historical Research CSV Importer (e.g., Bangladesh Career Bridge archives).
11. **About Platform** — Technical architecture overview, methodology principles, data ethics disclosures, and project authorship.

---

## System Architecture

![System Architecture Diagram](docs/images/system-architecture.jpg)

The application uses a **dual-mode data architecture** documented in detail in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md):

- **ETL & Normalization Pipeline (`server/services/connectors.ts`, `server/lib/normalization.ts`)**: Concurrently polls 17 free public APIs, strips unsafe HTML, normalizes countries/occupations/seniority/work-modes, validates plausible salary bounds (including Bangladesh `Tk.` monthly & internship ranges), extracts skills with word-boundary regexes, and deduplicates records deterministically.
- **Relational Warehouse (`server/db.ts`)**: SQLite (`better-sqlite3`, WAL mode, foreign keys, indexed queries) storing `data_sources`, `countries`, `industries`, `skills`, `jobs`, `job_skills`, `labor_indicators`, `exchange_rates`, `sync_logs`, and `saved_career_analyses`.
- **Server-Side Analytical & Synthesis API (`server.ts`, `server/services/analytics.ts`, `server/services/gemini.ts`)**: Parameterized SQL aggregations, Zod input validation, scrypt-secured admin sync controls, and server-side grounded synthesis (`gemini-4-hydrogen`) strictly constrained to verified database snapshots.
- **GitHub Pages Static Engine (`scripts/export-static-snapshot.ts`, `src/lib/staticEngine.ts`)**: Exports live real data into `public/data/static-snapshot.json` during CI/CD and runs an identical client-side query engine automatically when hosted statically on GitHub Pages—ensuring zero broken routes and full interactivity without needing a paid server.

---

## Integrated Live Data Sources

All **17 free public APIs** run out-of-the-box with **zero third-party API keys**:

| Category | Connected Free Public Sources | Coverage & Purpose |
| :--- | :--- | :--- |
| **Bangladesh Domestic Jobs & BDT Salaries** | **BDJobs.com Public Search API**, **SmartRecruiters Public API** (foodpanda/Delivery Hero BD, Avery Dennison BD, H&M Group BD, ShopUp BD, Primark BD) | Live domestic Bangladesh openings across Dhaka, Chattogram, Gazipur, Sylhet & nationwide with real disclosed monthly `Tk.` (`BDT`) salary ranges |
| **Global & Remote Job Boards** | **Jobicy**, **Remotive**, **Arbeitnow**, **Himalayas**, **RemoteOK**, **Working Nomads**, **We Work Remotely RSS**, **Greenhouse** (10 boards), **Lever** (2 boards), **Ashby** (5 boards) | Active international & worldwide-remote tech, data, engineering, finance, and business postings open globally & to remote Bangladesh applicants |
| **Official Labor Statistics** | **World Bank Open Data API v2** (16 WDI/ILO indicators), **U.S. Bureau of Labor Statistics (BLS v1)**, **European Commission Eurostat** | Official macroeconomic labor indicators (2010–2025) strictly separated from job-advertisement counts |
| **Taxonomies & FX Rates** | **European Commission ESCO REST API**, **Frankfurter (ECB) & Open ExchangeRate API** | Live official ISCO-08 occupational standards + daily reference exchange rates including `BDT` |
| **Historical Research Importer** | Validated CSV Uploader (e.g., Bangladesh Career Bridge Mendeley Dataset DOI `10.17632/2ff8wp7jm6.1`) | Legal ingestion of archival datasets explicitly flagged as `historical` |

For full validation rules, salary bounds, and statistical formulas, see [`docs/DATA_METHODOLOGY.md`](docs/DATA_METHODOLOGY.md).

---

## Quick Start (Local Development)

### Prerequisites
- **Node.js 20+** (recommended: Node 22 LTS)
- **npm 10+**

### Installation & Running

```bash
# 1. Clone the repository
git clone https://github.com/Rifat-009/job-market-intelligence.git
cd job-market-intelligence

# 2. Install dependencies
npm install

# 3. Configure environment variables (optional — runs free out of the box)
cp .env.example .env

# 4. Start the full-stack Express + Vite application on http://localhost:3000
npm run dev
```

On first launch, the backend initializes SQLite and automatically syncs all 17 live free public APIs in the background.

### Useful Scripts

```bash
npm run dev          # Start full-stack Express + Vite dev server (port 3000)
npm test             # Run automated unit tests (normalization, BDT parsing, FX, CSV security)
npm run lint         # Run strict TypeScript type-checking (tsc --noEmit)
npm run snapshot     # Export verified SQLite warehouse to public/data/static-snapshot.json
npm run build        # Build production frontend bundle
npm run build:pages  # Build static GitHub Pages bundle
```

---

## Documentation Index

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — System design, database schema, API endpoints, and dual-mode deployment architecture
- [`docs/DATA_METHODOLOGY.md`](docs/DATA_METHODOLOGY.md) — Data integrity rules, salary validation, FX normalization, and official-vs-vacancy separation
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) — Step-by-step GitHub Pages live deployment & optional full-stack backend hosting guide

---

## Author & Contributions

**Arafatullah Rifat**  
Creator, Full-Stack Engineer & Data Analytics Architect  
B.Sc. in Computer Science & Engineering (CSE), American International University-Bangladesh (AIUB)  
GitHub: [@Rifat-009](https://github.com/Rifat-009) · Email: [arafatullahrifat09@gmail.com](mailto:arafatullahrifat09@gmail.com)

### Key Engineering Contributions
- **End-to-End Platform Architecture**: Designed and implemented the full 11-module React 19 + TypeScript analytics interface, Node.js/Express REST API, and normalized SQLite data warehouse.
- **Bangladesh Labor & Salary Data Engineering**: Built live ingestion connectors for BDJobs.com (`Tk.` monthly BDT salary parsing & experience-tier inference), Bangladesh SmartRecruiters corporate boards, and 16 official World Bank WDI/ILO macroeconomic series.
- **Data Integrity & Statistical Rigor**: Implemented deterministic SHA-256 deduplication, same-currency exact annualization (eliminating FX round-trip drift), outlier rejection bounds, CSV formula-injection neutralization, and automated unit tests.
- **Dual-Mode GitHub Pages Engine & CI/CD**: Engineered the client-side static analytical fallback engine and daily scheduled GitHub Actions workflow so the live GitHub Pages deployment stays continuously updated with real-world data at zero hosting cost.

---

## License

This project is open-source and licensed under the **MIT License** — see [`LICENSE`](LICENSE) for details.
