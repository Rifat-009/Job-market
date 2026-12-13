# Job Market Intelligence — Global & Bangladesh Career Analytics Platform

A full-stack interactive career and labor-market analytics platform comparing Bangladesh with major international economies (USA, UK, Germany, Canada, Australia, and India) using verified public APIs, official World Bank labor indicators, and a local relational SQLite warehouse.

## Core Modules (11 Interactive Views)

1. **Overview**: Live database-computed KPIs, country/industry demand switcher, top skills, publication trends, source health, and recent listings.
2. **Global Job Market**: 7-dimension filtering (country, industry, occupation, contract type, seniority, work mode, date) updating bar, donut, and timeline charts plus top job titles.
3. **Country Comparison**: Multi-country benchmarking strictly separating official national labor statistics (World Bank / ILO) from collected public job-advertisement counts.
4. **Salary Analytics**: Multi-currency annualized comparisons (USD, EUR, GBP, CAD, AUD, INR, BDT) displaying original disclosed pay alongside converted values, FX rate date, and sample sizes (`n`).
5. **Skills Analytics**: O*NET & ESCO aligned extraction, multi-skill comparison across countries and dates, technical vs. soft split, and pairwise co-occurrence bundles.
6. **Job Explorer**: Debounced full-text search, 7 filters, column sorting, server-side pagination, record detail drawer with attribution, and filtered CSV export.
7. **Career Skills Analyzer**: Interactive skill-gap calculator using `(matched / required) × 100`, persistent saved comparisons in SQLite, and skill-gap CSV export.
8. **Employment Trends**: Official historical World Bank indicators (2010–present) for unemployment, youth unemployment, labor participation, employment ratio, and sectoral shares.
9. **Data Insights**: Deterministic SQL-calculated findings with dataset analyzed, time period, sample size, formula, and source references.
10. **Data Sources & Methodology**: Source provenance registry, protected manual synchronization controls, synchronization audit logs, and a validated Historical Research CSV Importer (for datasets such as Bangladesh Career Bridge / BBS).
11. **About Platform**: Technical architecture, objectives, and explicit data limitations.

## Integrated Real Data Sources (17 Free Live Public APIs — Zero Keys Required + Auto-Sync)

All free sources synchronize automatically on startup and on a configurable background schedule (`ENABLE_AUTO_SYNC=true`, `AUTO_SYNC_INTERVAL_MINUTES=360` in `.env`):

- **BDJobs.com Public Job Search API (Bangladesh)** — Live active domestic **Bangladesh (`BGD`)** job openings across Dhaka, Chattogram, Sylhet, Gazipur, Narayanganj, and nationwide with real employer-disclosed monthly **BDT (`Tk.`)** salary ranges, seniority, and direct links back to BDJobs.com.
- **SmartRecruiters Public Postings API** — Active corporate openings including live domestic **Bangladesh (`BGD`)** jobs (foodpanda / Delivery Hero BD, Avery Dennison BD, H&M Group BD, ShopUp BD, Primark BD) with full descriptions & extracted skills, plus USA, UK, Germany, Canada, Australia, and India.
- **Jobicy Public Jobs API** — Active remote listings with disclosed salary ranges, industries, and experience levels.
- **Remotive Public API** — Active remote listings with categories, tags, and publication dates.
- **Arbeitnow Job Board API** — Active European / Germany / Remote job postings.
- **Himalayas Remote Jobs API** — Active global remote listings with structured min/max salary, currency, and seniority metadata.
- **RemoteOK Public API** — Active worldwide remote developer and tech roles with disclosed USD salary ranges.
- **Working Nomads API** — Active curated remote listings across tech, data, design, and operations.
- **We Work Remotely Public RSS** — Active global remote engineering, product, design, and data listings open internationally including Bangladesh.
- **Greenhouse Public Job Boards (10 employers)** — Live participating global employer boards (GitLab, Cloudflare, Datadog, Stripe, Canonical, MongoDB, Elastic, Razorpay, Wise, Airbnb).
- **Lever Public Postings API** — Live participating global employer boards (Palantir, Ro) with disclosed pay metadata.
- **Ashby Public Job Boards** — Live participating remote-first tech employer boards (Linear, Supabase, PostHog, Kraken, Replit) with disclosed pay metadata.
- **World Bank Open Data API v2** — **16 official annual labor-market & economic indicator series** for BGD, USA, GBR, DEU, CAN, AUS, and IND (including Bangladesh graduate/advanced-education unemployment, total labor force, self-employment, sectoral shares, GDP per capita, tertiary enrollment, and internet access).
- **U.S. Bureau of Labor Statistics (BLS Public API v1)** — Official U.S. CPS unemployment rate (`LNS14000000`).
- **European Commission Eurostat API** — Official EU-LFS annual unemployment rate for Germany (`une_rt_a`).
- **European Commission ESCO Live REST API** — Real-time official occupation lookup, ISCO-08 codes, and essential/optional skills inside the Career Skills Analyzer.
- **Frankfurter (ECB) & ExchangeRate-API Open Access** — Reference daily exchange rates for transparent salary normalization including **BDT**.
- **Adzuna & USAJOBS APIs (Optional Credentialed)** — Full connectors ready out-of-the-box if optional server environment credentials are added later (not required for free autonomous mode).
- **Historical Research CSV Importer** — Import legitimate downloadable CSV archives (e.g., Bangladesh Career Bridge Mendeley dataset DOI `10.17632/2ff8wp7jm6.1`) with strict `listing_status = 'historical'` labeling.

## Technology Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Recharts, Lucide Icons
- **Backend**: Node.js, Express, Zod request validation, server-side API connectors, server-side `@google/genai` synthesis (`gemini-4-hydrogen`)
- **Database**: SQLite (`better-sqlite3`, WAL mode, foreign keys, indexed relational tables)

## Local Setup & Commands

```bash
npm install
npm run dev       # Starts full-stack Express + Vite server on http://localhost:3000
npm test          # Runs unit tests for normalization, salary conversion, and skill extraction
npm run lint      # TypeScript strict type checking
npm run build     # Production Vite frontend bundle
```

Configure optional environment variables in `.env` based on `.env.example` (never commit real secrets).

## Known Limitations

- Free international public job APIs emphasize remote-capable technology and multinational employers and do not provide a census of domestic Bangladesh portals.
- Official World Bank labor indicators are annual macroeconomic estimates and are kept strictly separate from live job-advertisement feeds.
- Many public listings omit salary ranges; missing or implausible salaries are excluded rather than estimated.
