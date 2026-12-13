import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { SKILL_TAXONOMY } from './lib/normalization.ts';

const dbPathEnv = process.env.DATABASE_PATH || './data/job_market.db';
const resolvedDbPath = path.resolve(process.cwd(), dbPathEnv);
const dbDir = path.dirname(resolvedDbPath);

if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

export const db = new Database(resolvedDbPath);

// Enable WAL mode and foreign key constraints
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export interface DataSourceSeed {
  source_key: string;
  source_name: string;
  provider: string;
  source_type: 'job_advertisements' | 'official_labor_statistics' | 'currency_rates' | 'historical_research_dataset' | 'taxonomy';
  documentation_url: string;
  license_info: string;
  attribution: string;
  country_coverage: string;
  data_fields: string;
  limitations: string;
  data_period: string;
  enabled: number;
  status: string;
}

const FOCUS_COUNTRIES = [
  { country_code: 'BGD', country_name: 'Bangladesh', region: 'South Asia' },
  { country_code: 'USA', country_name: 'United States', region: 'North America' },
  { country_code: 'GBR', country_name: 'United Kingdom', region: 'Europe' },
  { country_code: 'DEU', country_name: 'Germany', region: 'Europe' },
  { country_code: 'CAN', country_name: 'Canada', region: 'North America' },
  { country_code: 'AUS', country_name: 'Australia', region: 'Oceania' },
  { country_code: 'IND', country_name: 'India', region: 'South Asia' },
  { country_code: 'WLD', country_name: 'Worldwide / Remote', region: 'Global' },
  { country_code: 'NLD', country_name: 'Netherlands', region: 'Europe' },
  { country_code: 'FRA', country_name: 'France', region: 'Europe' },
  { country_code: 'IRL', country_name: 'Ireland', region: 'Europe' },
  { country_code: 'SGP', country_name: 'Singapore', region: 'Southeast Asia' },
  { country_code: 'POL', country_name: 'Poland', region: 'Europe' },
  { country_code: 'ESP', country_name: 'Spain', region: 'Europe' },
  { country_code: 'OTHER', country_name: 'Other Countries', region: 'Global' },
];

const INITIAL_SOURCES: DataSourceSeed[] = [
  {
    source_key: 'jobicy',
    source_name: 'Jobicy Public Jobs API',
    provider: 'Jobicy',
    source_type: 'job_advertisements',
    documentation_url: 'https://jobicy.com/jobs-rss-feed',
    license_info: 'Public API for non-commercial analytics with attribution and original links',
    attribution: 'Job listings sourced via Jobicy Public API with direct links to original postings.',
    country_coverage: 'USA, GBR, CAN, DEU, AUS, Worldwide / Remote',
    data_fields: 'title, company, industry, job_type, experience_level, location, disclosed salary min/max/currency/period, description, pubDate, url',
    limitations: 'Covers primarily remote-friendly technology, data, marketing, and business roles; not a census of local onsite jobs.',
    data_period: 'Recent active postings (last 30–60 days)',
    enabled: 1,
    status: 'ready',
  },
  {
    source_key: 'remotive',
    source_name: 'Remotive Remote Jobs API',
    provider: 'Remotive',
    source_type: 'job_advertisements',
    documentation_url: 'https://remotive.com/api-documentation',
    license_info: 'Public read-only API; requires attribution and linking back to Remotive listings',
    attribution: 'Powered by Remotive (https://remotive.com).',
    country_coverage: 'Worldwide (open to Bangladesh & global candidates), USA, GBR, DEU, CAN, AUS',
    data_fields: 'title, company_name, category, tags, job_type, candidate_required_location, salary text, publication_date, description, url',
    limitations: 'Remote-only job board; salary strings are optional and free-form; rate-limited to occasional syncs.',
    data_period: 'Recent active postings',
    enabled: 1,
    status: 'ready',
  },
  {
    source_key: 'arbeitnow',
    source_name: 'Arbeitnow Job Board API',
    provider: 'Arbeitnow',
    source_type: 'job_advertisements',
    documentation_url: 'https://www.arbeitnow.com/api/job-board-api',
    license_info: 'Public API; preserve original job URLs and attribution',
    attribution: 'Listings provided via Arbeitnow Job Board API.',
    country_coverage: 'Germany (DEU), Europe, Remote',
    data_fields: 'slug, company_name, title, description, remote, url, tags, job_types, location, created_at',
    limitations: 'Heavily concentrated in Germany and European tech/engineering hubs; rarely discloses salary figures.',
    data_period: 'Recent active postings',
    enabled: 1,
    status: 'ready',
  },
  {
    source_key: 'greenhouse',
    source_name: 'Greenhouse Public Job Boards',
    provider: 'Greenhouse Software (Public Participating Boards: GitLab, Cloudflare, Datadog, Stripe)',
    source_type: 'job_advertisements',
    documentation_url: 'https://developers.greenhouse.io/job-board.html',
    license_info: 'Public Job Board API exposed by participating employers',
    attribution: 'Public career postings from participating Greenhouse job boards (GitLab, Cloudflare, Datadog, Stripe, Canonical, MongoDB, Elastic, Razorpay, Wise, Airbnb).',
    country_coverage: 'USA, GBR, DEU, CAN, AUS, IND, Worldwide / Remote',
    data_fields: 'id, title, location, departments, updated_at, absolute_url',
    limitations: 'Represents hiring demand at selected global technology employers, not the entire national labor market.',
    data_period: 'Current active corporate openings',
    enabled: 1,
    status: 'ready',
  },
  {
    source_key: 'smartrecruiters',
    source_name: 'SmartRecruiters Public Postings API (incl. Bangladesh)',
    provider: 'SmartRecruiters (Delivery Hero / foodpanda BD, Avery Dennison BD, H&M Group BD, ShopUp BD, Primark BD, Visa, Bosch)',
    source_type: 'job_advertisements',
    documentation_url: 'https://developers.smartrecruiters.com/reference/listpostings',
    license_info: 'Public Postings API for participating employers with direct attribution links',
    attribution: 'Active corporate postings via SmartRecruiters Public Postings API (including live Bangladesh corporate offices).',
    country_coverage: 'Bangladesh (BGD), USA, GBR, DEU, CAN, AUS, IND',
    data_fields: 'id, name, company, city, country, remote/hybrid flag, industry, function, employment type, experience level, full description, releasedDate, posting URL',
    limitations: 'Covers participating employers operating in Bangladesh and focus countries rather than every domestic SME.',
    data_period: 'Current active postings (auto-refreshed)',
    enabled: 1,
    status: 'ready',
  },
  {
    source_key: 'himalayas',
    source_name: 'Himalayas Remote Jobs API',
    provider: 'Himalayas',
    source_type: 'job_advertisements',
    documentation_url: 'https://himalayas.app/api',
    license_info: 'Public read-only API with attribution and canonical application links',
    attribution: 'Remote listings sourced via Himalayas Public API.',
    country_coverage: 'USA, GBR, DEU, CAN, AUS, IND, Worldwide / Remote',
    data_fields: 'title, companyName, employmentType, minSalary, maxSalary, currency, salaryPeriod, seniority, categories, locationRestrictions, description, pubDate',
    limitations: 'Remote-focused board; salary disclosure varies by employer.',
    data_period: 'Recent active postings',
    enabled: 1,
    status: 'ready',
  },
  {
    source_key: 'remoteok',
    source_name: 'RemoteOK Public Jobs API',
    provider: 'RemoteOK',
    source_type: 'job_advertisements',
    documentation_url: 'https://remoteok.com/api',
    license_info: 'Public API; requires follow link attribution back to RemoteOK listings',
    attribution: 'Listings provided by RemoteOK (https://remoteok.com) with direct original links.',
    country_coverage: 'Worldwide / Remote, USA, GBR, DEU, CAN, AUS',
    data_fields: 'id, position, company, location, tags, salary_min, salary_max, date, description, url',
    limitations: 'Remote tech & digital roles; salary fields are zero when undisclosed and excluded from salary analytics.',
    data_period: 'Recent active postings',
    enabled: 1,
    status: 'ready',
  },
  {
    source_key: 'workingnomads',
    source_name: 'Working Nomads Public Jobs API',
    provider: 'Working Nomads',
    source_type: 'job_advertisements',
    documentation_url: 'https://www.workingnomads.com/api/exposed_jobs/',
    license_info: 'Public exposed jobs feed with attribution and links back to original listings',
    attribution: 'Remote listings sourced via Working Nomads Public API.',
    country_coverage: 'Worldwide / Remote, Asia-Pacific, USA, Europe',
    data_fields: 'title, company_name, category_name, tags, location, pub_date, description, url',
    limitations: 'Focuses on remote digital, software, data, and management roles; rarely includes numeric salaries.',
    data_period: 'Recent active postings',
    enabled: 1,
    status: 'ready',
  },
  {
    source_key: 'lever',
    source_name: 'Lever Public Postings API',
    provider: 'Lever (Public Participating Boards: Palantir, Ro)',
    source_type: 'job_advertisements',
    documentation_url: 'https://github.com/lever/postings-api',
    license_info: 'Public Lever Postings API exposed by participating employers',
    attribution: 'Public job postings via Lever Postings API (Palantir, Ro).',
    country_coverage: 'USA, GBR, DEU, CAN, AUS, Global',
    data_fields: 'id, text, categories (location, team, commitment), workplaceType, salary text, descriptionPlain, hostedUrl, createdAt',
    limitations: 'Represents hiring demand across selected participating Lever employers.',
    data_period: 'Current active openings',
    enabled: 1,
    status: 'ready',
  },
  {
    source_key: 'weworkremotely',
    source_name: 'We Work Remotely Public RSS Feed',
    provider: 'We Work Remotely',
    source_type: 'job_advertisements',
    documentation_url: 'https://weworkremotely.com/remote-jobs.rss',
    license_info: 'Public RSS feed with attribution and direct original links',
    attribution: 'Remote listings sourced via We Work Remotely public RSS feed.',
    country_coverage: 'Worldwide / Remote (accessible from Bangladesh & globally), USA, Europe, APAC',
    data_fields: 'title, company, region, category, description, pubDate, link',
    limitations: 'Remote-only board; rarely includes numeric salary fields.',
    data_period: 'Recent active postings (auto-refreshed)',
    enabled: 1,
    status: 'ready',
  },
  {
    source_key: 'ashby',
    source_name: 'Ashby Public Job Boards',
    provider: 'Ashby (Public Participating Boards: Linear, Supabase, PostHog, Kraken, Replit)',
    source_type: 'job_advertisements',
    documentation_url: 'https://developers.ashbyhq.com/docs/public-job-posting-api',
    license_info: 'Public Job Board API exposed by participating employers',
    attribution: 'Public active openings via Ashby Job Board API (Linear, Supabase, PostHog, Kraken, Replit).',
    country_coverage: 'Worldwide / Remote, USA, GBR, DEU, CAN, AUS, Global',
    data_fields: 'id, title, department, location, isRemote, employmentType, descriptionPlain, publishedAt, jobUrl',
    limitations: 'Covers selected global technology employers; salary disclosure varies by employer.',
    data_period: 'Current active openings (auto-refreshed)',
    enabled: 1,
    status: 'ready',
  },
  {
    source_key: 'bdjobs',
    source_name: 'BDJobs.com Public Job Search API (Bangladesh)',
    provider: 'BDJobs.com (Bangladesh Largest Domestic Job Portal)',
    source_type: 'job_advertisements',
    documentation_url: 'https://jobs.bdjobs.com/',
    license_info: 'Public Job Search JSON endpoint with attribution and direct original links back to BDJobs.com listings',
    attribution: 'Live active domestic Bangladesh job listings and disclosed BDT salary ranges sourced via BDJobs.com with direct original links.',
    country_coverage: 'Bangladesh (BGD) — Dhaka, Chattogram, Gazipur, Narayanganj, Sylhet, Rajshahi, Khulna & Nationwide',
    data_fields: 'Jobid, jobTitle, companyName, location, experience, Salary (BDT Monthly), JobType, WorkPlace, Cat_id, eduRec, jobContext, jobDescription, publishDate',
    limitations: 'Covers active Bangladesh formal-sector employers posting on BDJobs.com; listings marked Negotiable or undisclosed are excluded from salary statistics.',
    data_period: 'Live active Bangladesh postings (auto-refreshed)',
    enabled: 1,
    status: 'ready',
  },
  {
    source_key: 'worldbank',
    source_name: 'World Bank Open Data API (WDI / ILO Modeled — 16 Indicators)',
    provider: 'The World Bank / International Labour Organization (ILOSTAT)',
    source_type: 'official_labor_statistics',
    documentation_url: 'https://datahelpdesk.worldbank.org/knowledgebase/articles/889386-developer-information-overview',
    license_info: 'CC-BY 4.0 (World Bank Open Data Terms of Use)',
    attribution: 'World Bank Open Data (World Development Indicators / ILO modeled estimates).',
    country_coverage: 'Bangladesh (BGD), USA, GBR, DEU, CAN, AUS, IND',
    data_fields: '16 official indicators: Unemployment, graduate/advanced-education unemployment, youth unemployment, total labor force, participation, female participation, employment ratio, wage workers, self-employed, vulnerable employment, services/industry/agriculture shares, GDP per capita, tertiary enrollment, internet users',
    limitations: 'Annual macroeconomic indicators; lags real-time vacancy markets by 1–2 years. Must not be conflated with live job postings.',
    data_period: '2010–2025 (annual observations, auto-refreshed)',
    enabled: 1,
    status: 'ready',
  },
  {
    source_key: 'bls',
    source_name: 'U.S. Bureau of Labor Statistics (BLS Public API v1)',
    provider: 'U.S. Department of Labor — Bureau of Labor Statistics',
    source_type: 'official_labor_statistics',
    documentation_url: 'https://www.bls.gov/developers/api_signature.htm',
    license_info: 'U.S. Government Public Domain Data (Public API v1, no registration required)',
    attribution: 'Official U.S. unemployment series (LNS14000000) via BLS Public Data API v1.',
    country_coverage: 'United States (USA)',
    data_fields: 'Official monthly & annual U.S. seasonally adjusted unemployment rate (CPS LNS14000000)',
    limitations: 'Public v1 API covers latest 3 years without API key; United States scope only.',
    data_period: 'Latest 3 years (annualized from monthly CPS observations)',
    enabled: 1,
    status: 'ready',
  },
  {
    source_key: 'eurostat',
    source_name: 'Eurostat Official Dissemination API',
    provider: 'European Commission — Eurostat',
    source_type: 'official_labor_statistics',
    documentation_url: 'https://wikis.ec.europa.eu/display/EUROSTATHELP/API+Statistics+-+data+query',
    license_info: 'European Commission Reuse Policy (CC-BY 4.0 equivalent)',
    attribution: 'Official European Union labor statistics (une_rt_a) via Eurostat Statistics API.',
    country_coverage: 'Germany (DEU) & European Union benchmark',
    data_fields: 'Official annual unemployment rate by sex & age (15–74, % of active population)',
    limitations: 'Covers European Union member states (Germany within focus scope); annual frequency.',
    data_period: '2015–2025 (annual observations)',
    enabled: 1,
    status: 'ready',
  },
  {
    source_key: 'frankfurter',
    source_name: 'Frankfurter ECB & Open Exchange Rates',
    provider: 'European Central Bank (via Frankfurter) & ExchangeRate-API Open Access',
    source_type: 'currency_rates',
    documentation_url: 'https://www.frankfurter.app/docs/',
    license_info: 'Open public reference exchange rates',
    attribution: 'ECB reference rates via Frankfurter.app; BDT supplementary reference rate via open.er-api.com.',
    country_coverage: 'USD, EUR, GBP, CAD, AUD, INR, BDT and 25+ currencies',
    data_fields: 'base_currency, target_currency, exchange_rate, rate_date',
    limitations: 'Reference market rates do not reflect purchasing power parity (PPP) or local cost-of-living differences.',
    data_period: 'Latest available business day',
    enabled: 1,
    status: 'ready',
  },
  {
    source_key: 'adzuna',
    source_name: 'Adzuna Jobs API',
    provider: 'Adzuna',
    source_type: 'job_advertisements',
    documentation_url: 'https://developer.adzuna.com/',
    license_info: 'Free tier with API registration (ADZUNA_APP_ID and ADZUNA_APP_KEY)',
    attribution: 'Job search data powered by Adzuna when API credentials are configured.',
    country_coverage: 'USA, GBR, DEU, CAN, AUS, IND (not Bangladesh)',
    data_fields: 'title, company, location, salary_min, salary_max, contract_type, category, created, redirect_url',
    limitations: 'Requires developer API credentials in server environment variables; Bangladesh is not currently a supported Adzuna country endpoint.',
    data_period: 'Live when configured',
    enabled: 0,
    status: 'credentials_required',
  },
  {
    source_key: 'usajobs',
    source_name: 'USAJOBS Federal Jobs API',
    provider: 'U.S. Office of Personnel Management (OPM)',
    source_type: 'job_advertisements',
    documentation_url: 'https://developer.usajobs.gov/',
    license_info: 'U.S. Government public data; requires API key and User-Agent email header',
    attribution: 'Federal job announcements from USAJOBS.gov when API key is configured.',
    country_coverage: 'United States (USA)',
    data_fields: 'PositionTitle, OrganizationName, PositionLocation, PositionRemuneration, PublicationStartDate, PositionURI',
    limitations: 'Covers U.S. federal government roles only; requires USAJOBS_API_KEY and USAJOBS_USER_AGENT.',
    data_period: 'Live when configured',
    enabled: 0,
    status: 'credentials_required',
  },
  {
    source_key: 'csv_historical',
    source_name: 'Historical Research Dataset Importer (Bangladesh Career Bridge / BBS CSV)',
    provider: 'User-Uploaded Legitimate Research Datasets (e.g., Mendeley 10.17632/2ff8wp7jm6.1, BBS)',
    source_type: 'historical_research_dataset',
    documentation_url: 'https://data.mendeley.com/datasets/2ff8wp7jm6/1',
    license_info: 'Governed by the license of each uploaded dataset (e.g., CC BY 4.0 for Bangladesh Career Bridge)',
    attribution: 'Original dataset attribution preserved per imported batch; records strictly flagged as historical.',
    country_coverage: 'Bangladesh (BGD) and any country present in imported CSV files',
    data_fields: 'job_title, company_name, country_code, city, industry, employment_type, remote_type, salary_min, salary_max, salary_currency, salary_period, source_posted_at, description',
    limitations: 'Historical archive records are never presented as active vacancies; coverage depends on uploaded files.',
    data_period: 'Historical snapshot per imported file',
    enabled: 1,
    status: 'manual_import_ready',
  },
  {
    source_key: 'onet_esco',
    source_name: 'O*NET & European Commission ESCO Live Taxonomy API',
    provider: 'U.S. DOL O*NET Center / European Commission ESCO REST API',
    source_type: 'taxonomy',
    documentation_url: 'https://ec.europa.eu/esco/api/doc/esco_api_doc.html',
    license_info: 'CC BY 4.0 (O*NET) / European Union Open Data (ESCO Public REST API)',
    attribution: 'Structured skill categories aligned with O*NET & live ESCO REST API occupation lookup.',
    country_coverage: 'Global reference taxonomy',
    data_fields: 'skill_name, skill_category (Technical vs Soft), live ESCO occupation descriptions & essential skills',
    limitations: 'Keyword matching identifies explicit mentions in job titles, tags, and descriptions; live ESCO search provides European classification definitions.',
    data_period: 'Live ESCO API + O*NET reference taxonomy',
    enabled: 1,
    status: 'connected',
  },
];

export function initializeDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS countries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      country_code TEXT NOT NULL UNIQUE,
      country_name TEXT NOT NULL,
      region TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS data_sources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_key TEXT NOT NULL UNIQUE,
      source_name TEXT NOT NULL,
      provider TEXT NOT NULL,
      source_type TEXT NOT NULL,
      documentation_url TEXT NOT NULL,
      license_info TEXT NOT NULL,
      attribution TEXT NOT NULL,
      country_coverage TEXT NOT NULL,
      data_fields TEXT NOT NULL,
      limitations TEXT NOT NULL,
      data_period TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'ready',
      last_sync_at TEXT
    );

    CREATE TABLE IF NOT EXISTS industries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      industry_name TEXT NOT NULL UNIQUE
    );

    CREATE TABLE IF NOT EXISTS skills (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      skill_name TEXT NOT NULL UNIQUE,
      skill_category TEXT NOT NULL CHECK (skill_category IN ('Technical', 'Soft')),
      taxonomy_source TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS jobs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_id INTEGER NOT NULL REFERENCES data_sources(id) ON DELETE CASCADE,
      external_job_id TEXT NOT NULL,
      dedup_hash TEXT NOT NULL UNIQUE,
      job_title TEXT NOT NULL,
      company_name TEXT NOT NULL,
      country_code TEXT NOT NULL,
      country_name TEXT NOT NULL,
      city TEXT,
      location TEXT,
      industry TEXT NOT NULL,
      occupation TEXT NOT NULL,
      employment_type TEXT NOT NULL,
      experience_level TEXT NOT NULL,
      remote_type TEXT NOT NULL,
      description TEXT,
      salary_min REAL,
      salary_max REAL,
      salary_currency TEXT,
      salary_period TEXT CHECK (salary_period IS NULL OR salary_period IN ('annual', 'monthly', 'weekly', 'hourly')),
      original_salary_text TEXT,
      original_job_url TEXT,
      source_posted_at TEXT,
      collected_at TEXT NOT NULL,
      last_verified_at TEXT,
      listing_status TEXT NOT NULL CHECK (listing_status IN ('active', 'historical', 'unverified')),
      raw_record_reference TEXT
    );

    CREATE TABLE IF NOT EXISTS job_skills (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
      skill_id INTEGER NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
      extraction_method TEXT NOT NULL,
      UNIQUE(job_id, skill_id)
    );

    CREATE TABLE IF NOT EXISTS labor_indicators (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      country_code TEXT NOT NULL,
      indicator_code TEXT NOT NULL,
      indicator_name TEXT NOT NULL,
      year INTEGER NOT NULL,
      value REAL NOT NULL,
      unit TEXT NOT NULL,
      source_id INTEGER NOT NULL REFERENCES data_sources(id) ON DELETE CASCADE,
      updated_at TEXT NOT NULL,
      UNIQUE(country_code, indicator_code, year)
    );

    CREATE TABLE IF NOT EXISTS exchange_rates (
      target_currency TEXT PRIMARY KEY,
      base_currency TEXT NOT NULL DEFAULT 'USD',
      rate REAL NOT NULL,
      rate_date TEXT NOT NULL,
      source_name TEXT NOT NULL,
      fetched_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sync_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_id INTEGER NOT NULL REFERENCES data_sources(id) ON DELETE CASCADE,
      started_at TEXT NOT NULL,
      finished_at TEXT,
      records_received INTEGER NOT NULL DEFAULT 0,
      records_inserted INTEGER NOT NULL DEFAULT 0,
      records_updated INTEGER NOT NULL DEFAULT 0,
      records_rejected INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL CHECK (status IN ('running', 'success', 'partial', 'error', 'skipped')),
      error_message TEXT
    );

    CREATE TABLE IF NOT EXISTS saved_career_analyses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      career TEXT NOT NULL,
      country_code TEXT NOT NULL,
      experience_level TEXT NOT NULL,
      user_skills_json TEXT NOT NULL,
      matched_count INTEGER NOT NULL,
      required_count INTEGER NOT NULL,
      coverage_pct REAL NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_jobs_country ON jobs(country_code);
    CREATE INDEX IF NOT EXISTS idx_jobs_industry ON jobs(industry);
    CREATE INDEX IF NOT EXISTS idx_jobs_occupation ON jobs(occupation);
    CREATE INDEX IF NOT EXISTS idx_jobs_posted_at ON jobs(source_posted_at);
    CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(listing_status);
    CREATE INDEX IF NOT EXISTS idx_jobs_source ON jobs(source_id);
    CREATE INDEX IF NOT EXISTS idx_jobs_salary ON jobs(salary_currency, salary_period);
    CREATE INDEX IF NOT EXISTS idx_job_skills_skill ON job_skills(skill_id);
    CREATE INDEX IF NOT EXISTS idx_job_skills_job ON job_skills(job_id);
    CREATE INDEX IF NOT EXISTS idx_labor_country_ind ON labor_indicators(country_code, indicator_code, year);
    CREATE INDEX IF NOT EXISTS idx_sync_logs_source ON sync_logs(source_id, started_at);
  `);

  // Seed reference countries
  const insertCountry = db.prepare(`
    INSERT OR IGNORE INTO countries (country_code, country_name, region)
    VALUES (@country_code, @country_name, @region)
  `);
  const txCountries = db.transaction(() => {
    for (const c of FOCUS_COUNTRIES) {
      insertCountry.run(c);
    }
  });
  txCountries();

  // Seed data sources catalog
  const upsertSource = db.prepare(`
    INSERT INTO data_sources (
      source_key, source_name, provider, source_type, documentation_url,
      license_info, attribution, country_coverage, data_fields, limitations,
      data_period, enabled, status
    ) VALUES (
      @source_key, @source_name, @provider, @source_type, @documentation_url,
      @license_info, @attribution, @country_coverage, @data_fields, @limitations,
      @data_period, @enabled, @status
    )
    ON CONFLICT(source_key) DO UPDATE SET
      source_name = excluded.source_name,
      provider = excluded.provider,
      documentation_url = excluded.documentation_url,
      license_info = excluded.license_info,
      attribution = excluded.attribution,
      country_coverage = excluded.country_coverage,
      data_fields = excluded.data_fields,
      limitations = excluded.limitations
  `);
  const txSources = db.transaction(() => {
    for (const s of INITIAL_SOURCES) {
      const enabledOverride =
        (s.source_key === 'adzuna' && Boolean(process.env.ADZUNA_APP_ID && process.env.ADZUNA_APP_KEY)) ||
        (s.source_key === 'usajobs' && Boolean(process.env.USAJOBS_API_KEY && process.env.USAJOBS_USER_AGENT))
          ? 1
          : s.enabled;
      const statusOverride =
        (s.source_key === 'adzuna' && enabledOverride === 1) ||
        (s.source_key === 'usajobs' && enabledOverride === 1)
          ? 'ready'
          : s.status;
      upsertSource.run({ ...s, enabled: enabledOverride, status: statusOverride });
    }
  });
  txSources();

  // Seed O*NET / ESCO skill taxonomy
  const insertSkill = db.prepare(`
    INSERT OR IGNORE INTO skills (skill_name, skill_category, taxonomy_source)
    VALUES (?, ?, ?)
  `);
  const txSkills = db.transaction(() => {
    for (const skill of SKILL_TAXONOMY) {
      insertSkill.run(skill.name, skill.category, skill.taxonomySource);
    }
  });
  txSkills();

  // Deduplicate any pre-existing rows that share the exact same (source_id, external_job_id),
  // retaining the row with the longest description (and highest id as tie-breaker).
  db.exec(`
    DELETE FROM jobs
    WHERE external_job_id IS NOT NULL
      AND id NOT IN (
        SELECT keep_id FROM (
          SELECT id AS keep_id,
                 ROW_NUMBER() OVER (
                   PARTITION BY source_id, external_job_id
                   ORDER BY LENGTH(COALESCE(description, '')) DESC, id DESC
                 ) AS rn
          FROM jobs
          WHERE external_job_id IS NOT NULL
        )
        WHERE rn = 1
      );
  `);
}

export function getSourceIdByKey(sourceKey: string): number | null {
  const row = db.prepare('SELECT id FROM data_sources WHERE source_key = ?').get(sourceKey) as { id: number } | undefined;
  return row ? row.id : null;
}
