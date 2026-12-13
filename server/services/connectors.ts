import { z } from 'zod';
import { db, getSourceIdByKey } from '../db.ts';
import {
  classifyOccupation,
  computeDedupHash,
  extractExperienceLevel,
  extractSkillsFromText,
  normalizeCountry,
  normalizeEmploymentType,
  normalizeIndustry,
  normalizeRemoteType,
  parseSalaryString,
  sanitizeExternalUrl,
  stripHtml,
  validateSalaryValues,
} from '../lib/normalization.ts';

export interface SyncResult {
  sourceKey: string;
  status: 'success' | 'partial' | 'error' | 'skipped';
  recordsReceived: number;
  recordsInserted: number;
  recordsUpdated: number;
  recordsRejected: number;
  errorMessage?: string;
}

interface NormalizedJobInput {
  sourceKey: string;
  externalJobId: string;
  jobTitle: string;
  companyName: string;
  rawLocation: string | null;
  countryCodeOverride?: string;
  countryNameOverride?: string;
  rawIndustry: string | null;
  rawEmploymentType: string | null;
  experienceHint?: string | null;
  isRemoteFlag?: boolean | null;
  description: string | null;
  extraSkillText?: string;
  salaryMin?: number | null;
  salaryMax?: number | null;
  salaryCurrency?: string | null;
  salaryPeriod?: 'annual' | 'monthly' | 'weekly' | 'hourly' | null;
  originalSalaryText?: string | null;
  originalJobUrl: string | null;
  sourcePostedAt: string | null;
  listingStatus: 'active' | 'historical' | 'unverified';
  rawReference: string;
}

const FETCH_TIMEOUT_MS = 12000;

async function fetchJsonWithRetry<T>(url: string, headers: Record<string, string> = {}, retries = 2): Promise<T> {
  let lastError: Error | null = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'JobMarketIntelligence/1.0 (Career Analytics Platform)',
          Accept: 'application/json',
          ...headers,
        },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }
      return (await res.json()) as T;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      }
    }
  }
  throw lastError ?? new Error('Unknown fetch error');
}

function startSyncLog(sourceId: number): number {
  const res = db
    .prepare(`INSERT INTO sync_logs (source_id, started_at, status) VALUES (?, ?, 'running')`)
    .run(sourceId, new Date().toISOString());
  return Number(res.lastInsertRowid);
}

function finishSyncLog(
  logId: number,
  sourceId: number,
  result: Omit<SyncResult, 'sourceKey'>
): void {
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE sync_logs
    SET finished_at = ?, records_received = ?, records_inserted = ?, records_updated = ?,
        records_rejected = ?, status = ?, error_message = ?
    WHERE id = ?
  `).run(
    now,
    result.recordsReceived,
    result.recordsInserted,
    result.recordsUpdated,
    result.recordsRejected,
    result.status,
    result.errorMessage ?? null,
    logId
  );

  const sourceStatus =
    result.status === 'success' || result.status === 'partial'
      ? 'connected'
      : result.status === 'skipped'
        ? 'credentials_required'
        : 'error';

  db.prepare(`
    UPDATE data_sources
    SET status = ?, last_sync_at = CASE WHEN ? IN ('success', 'partial') THEN ? ELSE last_sync_at END
    WHERE id = ?
  `).run(sourceStatus, result.status, now, sourceId);
}

function persistNormalizedJobs(sourceId: number, items: NormalizedJobInput[]): {
  inserted: number;
  updated: number;
  rejected: number;
} {
  let inserted = 0;
  let updated = 0;
  let rejected = 0;

  const skillRows = db.prepare('SELECT id, skill_name FROM skills').all() as Array<{ id: number; skill_name: string }>;
  const skillIdMap = new Map(skillRows.map((s) => [s.skill_name, s.id]));

  const findExisting = db.prepare('SELECT id FROM jobs WHERE dedup_hash = ?');
  const findExistingByExternalId = db.prepare(
    'SELECT id FROM jobs WHERE source_id = ? AND external_job_id = ? ORDER BY LENGTH(COALESCE(description, \'\')) DESC, id DESC LIMIT 1'
  );
  const insertIndustry = db.prepare('INSERT OR IGNORE INTO industries (industry_name) VALUES (?)');
  const insertJob = db.prepare(`
    INSERT INTO jobs (
      source_id, external_job_id, dedup_hash, job_title, company_name,
      country_code, country_name, city, location, industry, occupation,
      employment_type, experience_level, remote_type, description,
      salary_min, salary_max, salary_currency, salary_period, original_salary_text,
      original_job_url, source_posted_at, collected_at, last_verified_at,
      listing_status, raw_record_reference
    ) VALUES (
      @source_id, @external_job_id, @dedup_hash, @job_title, @company_name,
      @country_code, @country_name, @city, @location, @industry, @occupation,
      @employment_type, @experience_level, @remote_type, @description,
      @salary_min, @salary_max, @salary_currency, @salary_period, @original_salary_text,
      @original_job_url, @source_posted_at, @collected_at, @last_verified_at,
      @listing_status, @raw_record_reference
    )
  `);
  const updateJob = db.prepare(`
    UPDATE jobs SET
      job_title = @job_title,
      location = @location,
      industry = @industry,
      occupation = @occupation,
      employment_type = @employment_type,
      experience_level = @experience_level,
      remote_type = @remote_type,
      description = CASE
        WHEN @description IS NOT NULL AND LENGTH(@description) > LENGTH(COALESCE(description, ''))
        THEN @description
        ELSE description
      END,
      salary_min = COALESCE(@salary_min, salary_min),
      salary_max = COALESCE(@salary_max, salary_max),
      salary_currency = COALESCE(@salary_currency, salary_currency),
      salary_period = COALESCE(@salary_period, salary_period),
      original_salary_text = COALESCE(@original_salary_text, original_salary_text),
      original_job_url = COALESCE(@original_job_url, original_job_url),
      last_verified_at = @last_verified_at,
      listing_status = @listing_status
    WHERE id = @id
  `);
  const insertJobSkill = db.prepare(`
    INSERT OR IGNORE INTO job_skills (job_id, skill_id, extraction_method)
    VALUES (?, ?, 'taxonomy_keyword_regex')
  `);

  const now = new Date().toISOString();

  const tx = db.transaction(() => {
    for (const item of items) {
      const title = item.jobTitle.trim();
      const company = item.companyName.trim();
      if (!title || !company) {
        rejected++;
        continue;
      }

      const geo = item.countryCodeOverride
        ? {
            country_code: item.countryCodeOverride.toUpperCase(),
            country_name: item.countryNameOverride || item.countryCodeOverride.toUpperCase(),
            city: item.rawLocation?.split(',')[0]?.trim() || null,
          }
        : normalizeCountry(item.rawLocation);

      const cleanDesc = stripHtml(item.description).slice(0, 4000);
      const industry = normalizeIndustry(item.rawIndustry, title);
      const occupation = classifyOccupation(title, item.rawIndustry);
      const employmentType = normalizeEmploymentType(item.rawEmploymentType);
      const experienceLevel = extractExperienceLevel(title, item.experienceHint);
      const remoteType = normalizeRemoteType(item.isRemoteFlag, item.rawLocation, title);
      const safeUrl = sanitizeExternalUrl(item.originalJobUrl);
      const dedupHash = computeDedupHash(item.sourceKey, item.externalJobId, safeUrl, title, company);

      // Validate explicit numeric salary if provided
      let salMin: number | null = null;
      let salMax: number | null = null;
      let salCur: string | null = null;
      let salPer: 'annual' | 'monthly' | 'weekly' | 'hourly' | null = null;
      const salText = item.originalSalaryText || null;

      if (item.salaryMin || item.salaryMax) {
        const cur = (item.salaryCurrency || 'USD').toUpperCase();
        const per = item.salaryPeriod || 'annual';
        const valid = validateSalaryValues(item.salaryMin, item.salaryMax, cur, per);
        if (valid) {
          salMin = valid.min;
          salMax = valid.max;
          salCur = cur;
          salPer = per;
        }
      } else if (salText) {
        const parsed = parseSalaryString(salText);
        salMin = parsed.salary_min;
        salMax = parsed.salary_max;
        salCur = parsed.salary_currency;
        salPer = parsed.salary_period;
      }

      // Normalize ISO date
      let postedIso: string | null = null;
      if (item.sourcePostedAt) {
        const parsedDate = new Date(item.sourcePostedAt);
        if (!Number.isNaN(parsedDate.getTime())) {
          postedIso = parsedDate.toISOString();
        }
      }

      insertIndustry.run(industry);

      const existing =
        (findExisting.get(dedupHash) as { id: number } | undefined) ||
        (item.externalJobId
          ? (findExistingByExternalId.get(sourceId, item.externalJobId) as { id: number } | undefined)
          : undefined);
      let jobId: number;
      if (existing) {
        updateJob.run({
          id: existing.id,
          job_title: title,
          location: item.rawLocation || geo.country_name,
          industry,
          occupation,
          employment_type: employmentType,
          experience_level: experienceLevel,
          remote_type: remoteType,
          description: cleanDesc || null,
          salary_min: salMin,
          salary_max: salMax,
          salary_currency: salCur,
          salary_period: salPer,
          original_salary_text: salText,
          original_job_url: safeUrl,
          last_verified_at: now,
          listing_status: item.listingStatus,
        });
        jobId = existing.id;
        updated++;
      } else {
        const info = insertJob.run({
          source_id: sourceId,
          external_job_id: item.externalJobId,
          dedup_hash: dedupHash,
          job_title: title,
          company_name: company,
          country_code: geo.country_code,
          country_name: geo.country_name,
          city: geo.city,
          location: item.rawLocation || geo.country_name,
          industry,
          occupation,
          employment_type: employmentType,
          experience_level: experienceLevel,
          remote_type: remoteType,
          description: cleanDesc || null,
          salary_min: salMin,
          salary_max: salMax,
          salary_currency: salCur,
          salary_period: salPer,
          original_salary_text: salText,
          original_job_url: safeUrl,
          source_posted_at: postedIso,
          collected_at: now,
          last_verified_at: item.listingStatus === 'active' ? now : null,
          listing_status: item.listingStatus,
          raw_record_reference: item.rawReference,
        });
        jobId = Number(info.lastInsertRowid);
        inserted++;
      }

      // Extract skills from title + tags + description
      const skillCorpus = `${title} ${item.extraSkillText || ''} ${cleanDesc}`;
      const matchedSkills = extractSkillsFromText(skillCorpus);
      for (const skillName of matchedSkills) {
        const skillId = skillIdMap.get(skillName);
        if (skillId) {
          insertJobSkill.run(jobId, skillId);
        }
      }
    }
  });

  tx();
  return { inserted, updated, rejected };
}

// 1. Exchange Rates (Frankfurter ECB + Open Exchange Rate API for BDT)
export async function syncExchangeRates(): Promise<SyncResult> {
  const sourceId = getSourceIdByKey('frankfurter');
  if (!sourceId) return { sourceKey: 'frankfurter', status: 'error', recordsReceived: 0, recordsInserted: 0, recordsUpdated: 0, recordsRejected: 0, errorMessage: 'Source missing' };
  const logId = startSyncLog(sourceId);
  const now = new Date().toISOString();

  try {
    const upsertRate = db.prepare(`
      INSERT INTO exchange_rates (target_currency, base_currency, rate, rate_date, source_name, fetched_at)
      VALUES (?, 'USD', ?, ?, ?, ?)
      ON CONFLICT(target_currency) DO UPDATE SET
        rate = excluded.rate,
        rate_date = excluded.rate_date,
        source_name = excluded.source_name,
        fetched_at = excluded.fetched_at
    `);

    let received = 0;
    let updated = 0;

    // Base USD = 1
    upsertRate.run('USD', 1, now.slice(0, 10), 'Base Currency (USD)', now);

    const frankfurter = await fetchJsonWithRetry<{ date: string; rates: Record<string, number> }>(
      'https://api.frankfurter.app/latest?from=USD'
    );

    const tx = db.transaction(() => {
      for (const [currency, rate] of Object.entries(frankfurter.rates || {})) {
        received++;
        if (typeof rate === 'number' && Number.isFinite(rate) && rate > 0) {
          upsertRate.run(currency.toUpperCase(), rate, frankfurter.date, 'Frankfurter (European Central Bank)', now);
          updated++;
        }
      }
    });
    tx();

    // Fetch BDT (Bangladeshi Taka) supplementary rate from Open Exchange Rate API since ECB does not publish BDT
    try {
      const openEr = await fetchJsonWithRetry<{ time_last_update_utc?: string; rates?: Record<string, number> }>(
        'https://open.er-api.com/v6/latest/USD'
      );
      if (openEr?.rates?.BDT && Number.isFinite(openEr.rates.BDT)) {
        const erDate = openEr.time_last_update_utc
          ? new Date(openEr.time_last_update_utc).toISOString().slice(0, 10)
          : now.slice(0, 10);
        upsertRate.run('BDT', openEr.rates.BDT, erDate, 'ExchangeRate-API Open Access', now);
        received++;
        updated++;
      }
    } catch {
      // Non-fatal if BDT supplementary feed is temporarily unreachable
    }

    const res: Omit<SyncResult, 'sourceKey'> = {
      status: 'success',
      recordsReceived: received,
      recordsInserted: updated,
      recordsUpdated: 0,
      recordsRejected: received - updated,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'frankfurter', ...res };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const res: Omit<SyncResult, 'sourceKey'> = {
      status: 'error',
      recordsReceived: 0,
      recordsInserted: 0,
      recordsUpdated: 0,
      recordsRejected: 0,
      errorMessage: msg,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'frankfurter', ...res };
  }
}

// 2. World Bank Official Labor & Development Statistics (16 Indicators across 7 Focus Countries incl. Bangladesh)
const WORLD_BANK_INDICATORS: Array<{ code: string; name: string; unit: string; scaleDivisor?: number }> = [
  { code: 'SL.UEM.TOTL.ZS', name: 'Unemployment rate (% of total labor force)', unit: '%' },
  { code: 'SL.UEM.1524.ZS', name: 'Youth unemployment rate (ages 15–24, %)', unit: '%' },
  { code: 'SL.UEM.ADVN.ZS', name: 'Unemployment with advanced education (% of advanced-educated labor force)', unit: '%' },
  { code: 'SL.TLF.TOTL.IN', name: 'Total labor force (millions of workers)', unit: 'M', scaleDivisor: 1_000_000 },
  { code: 'SL.TLF.CACT.ZS', name: 'Labor force participation rate (ages 15+, %)', unit: '%' },
  { code: 'SL.TLF.CACT.FE.ZS', name: 'Female labor force participation rate (ages 15+, %)', unit: '%' },
  { code: 'SL.EMP.TOTL.SP.ZS', name: 'Employment-to-population ratio (ages 15+, %)', unit: '%' },
  { code: 'SL.EMP.WORK.ZS', name: 'Wage and salaried workers (% of total employment)', unit: '%' },
  { code: 'SL.EMP.SELF.ZS', name: 'Self-employed workers (% of total employment)', unit: '%' },
  { code: 'SL.EMP.VULN.ZS', name: 'Vulnerable employment (% of total employment)', unit: '%' },
  { code: 'SL.SRV.EMPL.ZS', name: 'Employment in services (% of total employment)', unit: '%' },
  { code: 'SL.IND.EMPL.ZS', name: 'Employment in industry (% of total employment)', unit: '%' },
  { code: 'SL.AGR.EMPL.ZS', name: 'Employment in agriculture (% of total employment)', unit: '%' },
  { code: 'NY.GDP.PCAP.CD', name: 'GDP per capita (current US$)', unit: 'USD' },
  { code: 'SE.TER.ENRR', name: 'Tertiary education enrollment (% gross)', unit: '%' },
  { code: 'IT.NET.USER.ZS', name: 'Individuals using the Internet (% of population)', unit: '%' },
];

const WORLD_BANK_COUNTRIES = ['BGD', 'USA', 'GBR', 'DEU', 'CAN', 'AUS', 'IND'];

export async function syncWorldBankIndicators(): Promise<SyncResult> {
  const sourceId = getSourceIdByKey('worldbank');
  if (!sourceId) return { sourceKey: 'worldbank', status: 'error', recordsReceived: 0, recordsInserted: 0, recordsUpdated: 0, recordsRejected: 0, errorMessage: 'Source missing' };
  const logId = startSyncLog(sourceId);
  const now = new Date().toISOString();

  const upsertIndicator = db.prepare(`
    INSERT INTO labor_indicators (country_code, indicator_code, indicator_name, year, value, unit, source_id, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(country_code, indicator_code, year) DO UPDATE SET
      indicator_name = excluded.indicator_name,
      value = excluded.value,
      unit = excluded.unit,
      updated_at = excluded.updated_at
  `);

  let received = 0;
  let inserted = 0;
  let rejected = 0;
  const errors: string[] = [];

  try {
    const countryParam = WORLD_BANK_COUNTRIES.join(';');
    const results = await Promise.allSettled(
      WORLD_BANK_INDICATORS.map(async (ind) => {
        const url = `https://api.worldbank.org/v2/country/${countryParam}/indicator/${ind.code}?format=json&date=2010:2025&per_page=500`;
        const payload = await fetchJsonWithRetry<unknown[]>(url);
        const rows = Array.isArray(payload) && Array.isArray(payload[1]) ? payload[1] : [];
        return { ind, rows };
      })
    );

    const tx = db.transaction(() => {
      for (const r of results) {
        if (r.status === 'rejected') {
          errors.push(r.reason instanceof Error ? r.reason.message : String(r.reason));
          continue;
        }
        const { ind, rows } = r.value;
        for (const raw of rows as Array<{ countryiso3code?: string; date?: string; value?: number | null }>) {
          received++;
          const iso3 = raw?.countryiso3code;
          const year = Number(raw?.date);
          const value = raw?.value;
          if (!iso3 || !Number.isInteger(year) || typeof value !== 'number' || !Number.isFinite(value)) {
            rejected++;
            continue;
          }
          const scaled = ind.scaleDivisor ? value / ind.scaleDivisor : value;
          const finalVal = ind.unit === 'USD' ? Math.round(scaled) : Number(scaled.toFixed(2));
          upsertIndicator.run(iso3, ind.code, ind.name, year, finalVal, ind.unit, sourceId, now);
          inserted++;
        }
      }
    });
    tx();

    const status = inserted > 0 ? (errors.length > 0 ? 'partial' : 'success') : 'error';
    const res: Omit<SyncResult, 'sourceKey'> = {
      status,
      recordsReceived: received,
      recordsInserted: inserted,
      recordsUpdated: 0,
      recordsRejected: rejected,
      errorMessage: errors.length > 0 ? errors.join('; ') : undefined,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'worldbank', ...res };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const res: Omit<SyncResult, 'sourceKey'> = {
      status: 'error',
      recordsReceived: received,
      recordsInserted: inserted,
      recordsUpdated: 0,
      recordsRejected: rejected,
      errorMessage: msg,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'worldbank', ...res };
  }
}

// 3. Jobicy Public Jobs API
const JobicyResponseSchema = z.object({
  jobs: z.array(
    z.object({
      id: z.union([z.number(), z.string()]),
      url: z.string().optional(),
      jobTitle: z.string(),
      companyName: z.string(),
      jobIndustry: z.array(z.string()).optional(),
      jobType: z.array(z.string()).optional(),
      jobGeo: z.string().optional(),
      jobLevel: z.string().optional(),
      jobExcerpt: z.string().optional(),
      jobDescription: z.string().optional(),
      pubDate: z.string().optional(),
      salaryMin: z.number().nullable().optional(),
      salaryMax: z.number().nullable().optional(),
      salaryCurrency: z.string().nullable().optional(),
      salaryPeriod: z.string().nullable().optional(),
      annualSalaryMin: z.union([z.number(), z.string()]).nullable().optional(),
      annualSalaryMax: z.union([z.number(), z.string()]).nullable().optional(),
    })
  ),
});

export async function syncJobicy(): Promise<SyncResult> {
  const sourceId = getSourceIdByKey('jobicy');
  if (!sourceId) return { sourceKey: 'jobicy', status: 'error', recordsReceived: 0, recordsInserted: 0, recordsUpdated: 0, recordsRejected: 0, errorMessage: 'Source missing' };
  const logId = startSyncLog(sourceId);

  try {
    const raw = await fetchJsonWithRetry<unknown>('https://jobicy.com/api/v2/remote-jobs?count=100');
    const parsed = JobicyResponseSchema.parse(raw);
    const items: NormalizedJobInput[] = parsed.jobs.map((j) => {
      const periodRaw = (j.salaryPeriod || 'yearly').toLowerCase();
      let salaryPeriod: 'annual' | 'monthly' | 'weekly' | 'hourly' | null = 'annual';
      if (periodRaw.includes('month')) salaryPeriod = 'monthly';
      else if (periodRaw.includes('week')) salaryPeriod = 'weekly';
      else if (periodRaw.includes('hour')) salaryPeriod = 'hourly';

      const sMin = j.salaryMin ?? (j.annualSalaryMin ? Number(j.annualSalaryMin) : null);
      const sMax = j.salaryMax ?? (j.annualSalaryMax ? Number(j.annualSalaryMax) : null);
      const cur = j.salaryCurrency || null;
      const salaryText =
        sMin && cur
          ? `${cur} ${sMin.toLocaleString()}${sMax && sMax !== sMin ? ` - ${sMax.toLocaleString()}` : ''} / ${salaryPeriod}`
          : null;

      return {
        sourceKey: 'jobicy',
        externalJobId: String(j.id),
        jobTitle: j.jobTitle,
        companyName: j.companyName,
        rawLocation: j.jobGeo || 'Worldwide',
        rawIndustry: j.jobIndustry?.join(', ') || null,
        rawEmploymentType: j.jobType?.[0] || 'Full-Time',
        experienceHint: j.jobLevel || null,
        isRemoteFlag: true,
        description: j.jobDescription || j.jobExcerpt || null,
        extraSkillText: `${j.jobIndustry?.join(' ') || ''} ${j.jobExcerpt || ''}`,
        salaryMin: Number.isFinite(sMin) ? sMin : null,
        salaryMax: Number.isFinite(sMax) ? sMax : null,
        salaryCurrency: cur,
        salaryPeriod: sMin ? salaryPeriod : null,
        originalSalaryText: salaryText,
        originalJobUrl: j.url || null,
        sourcePostedAt: j.pubDate || null,
        listingStatus: 'active',
        rawReference: `jobicy:${j.id}`,
      };
    });

    const stats = persistNormalizedJobs(sourceId, items);
    const res: Omit<SyncResult, 'sourceKey'> = {
      status: 'success',
      recordsReceived: parsed.jobs.length,
      recordsInserted: stats.inserted,
      recordsUpdated: stats.updated,
      recordsRejected: stats.rejected,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'jobicy', ...res };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const res: Omit<SyncResult, 'sourceKey'> = {
      status: 'error',
      recordsReceived: 0,
      recordsInserted: 0,
      recordsUpdated: 0,
      recordsRejected: 0,
      errorMessage: msg,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'jobicy', ...res };
  }
}

// 4. Remotive Public API
const RemotiveResponseSchema = z.object({
  jobs: z.array(
    z.object({
      id: z.union([z.number(), z.string()]),
      url: z.string().optional(),
      title: z.string(),
      company_name: z.string(),
      category: z.string().optional(),
      tags: z.array(z.string()).optional(),
      job_type: z.string().optional(),
      publication_date: z.string().optional(),
      candidate_required_location: z.string().optional(),
      salary: z.string().optional(),
      description: z.string().optional(),
    })
  ),
});

export async function syncRemotive(): Promise<SyncResult> {
  const sourceId = getSourceIdByKey('remotive');
  if (!sourceId) return { sourceKey: 'remotive', status: 'error', recordsReceived: 0, recordsInserted: 0, recordsUpdated: 0, recordsRejected: 0, errorMessage: 'Source missing' };
  const logId = startSyncLog(sourceId);

  try {
    const raw = await fetchJsonWithRetry<unknown>('https://remotive.com/api/remote-jobs?limit=100');
    const parsed = RemotiveResponseSchema.parse(raw);

    const items: NormalizedJobInput[] = parsed.jobs.map((j) => ({
      sourceKey: 'remotive',
      externalJobId: String(j.id),
      jobTitle: j.title,
      companyName: j.company_name,
      rawLocation: j.candidate_required_location || 'Worldwide',
      rawIndustry: j.category || null,
      rawEmploymentType: j.job_type || 'full_time',
      isRemoteFlag: true,
      description: j.description || null,
      extraSkillText: (j.tags || []).join(' '),
      originalSalaryText: j.salary || null,
      originalJobUrl: j.url || null,
      sourcePostedAt: j.publication_date || null,
      listingStatus: 'active',
      rawReference: `remotive:${j.id}`,
    }));

    const stats = persistNormalizedJobs(sourceId, items);
    const res: Omit<SyncResult, 'sourceKey'> = {
      status: 'success',
      recordsReceived: parsed.jobs.length,
      recordsInserted: stats.inserted,
      recordsUpdated: stats.updated,
      recordsRejected: stats.rejected,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'remotive', ...res };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const res: Omit<SyncResult, 'sourceKey'> = {
      status: 'error',
      recordsReceived: 0,
      recordsInserted: 0,
      recordsUpdated: 0,
      recordsRejected: 0,
      errorMessage: msg,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'remotive', ...res };
  }
}

// 5. Arbeitnow Job Board API
const ArbeitnowResponseSchema = z.object({
  data: z.array(
    z.object({
      slug: z.string(),
      company_name: z.string(),
      title: z.string(),
      description: z.string().optional(),
      remote: z.boolean().optional(),
      url: z.string().optional(),
      tags: z.array(z.string()).optional(),
      job_types: z.array(z.string()).optional(),
      location: z.string().optional(),
      created_at: z.union([z.number(), z.string()]).optional(),
    })
  ),
});

export async function syncArbeitnow(): Promise<SyncResult> {
  const sourceId = getSourceIdByKey('arbeitnow');
  if (!sourceId) return { sourceKey: 'arbeitnow', status: 'error', recordsReceived: 0, recordsInserted: 0, recordsUpdated: 0, recordsRejected: 0, errorMessage: 'Source missing' };
  const logId = startSyncLog(sourceId);

  try {
    const raw = await fetchJsonWithRetry<unknown>('https://www.arbeitnow.com/api/job-board-api');
    const parsed = ArbeitnowResponseSchema.parse(raw);

    const items: NormalizedJobInput[] = parsed.data.slice(0, 100).map((j) => {
      let postedIso: string | null = null;
      if (typeof j.created_at === 'number') {
        postedIso = new Date(j.created_at * 1000).toISOString();
      } else if (typeof j.created_at === 'string') {
        postedIso = j.created_at;
      }

      // Arbeitnow primarily serves Germany; if location is a German city without country suffix, default appropriately
      const loc = j.location || 'Germany';
      const normalizedGeo = normalizeCountry(loc);
      const isGermanyDefault = normalizedGeo.country_code === 'OTHER' && !j.remote;

      return {
        sourceKey: 'arbeitnow',
        externalJobId: j.slug,
        jobTitle: j.title,
        companyName: j.company_name,
        rawLocation: isGermanyDefault ? `${loc}, Germany` : loc,
        countryCodeOverride: isGermanyDefault ? 'DEU' : undefined,
        countryNameOverride: isGermanyDefault ? 'Germany' : undefined,
        rawIndustry: (j.tags || []).join(', ') || null,
        rawEmploymentType: j.job_types?.[0] || 'Full-Time',
        isRemoteFlag: Boolean(j.remote),
        description: j.description || null,
        extraSkillText: (j.tags || []).join(' '),
        originalJobUrl: j.url || null,
        sourcePostedAt: postedIso,
        listingStatus: 'active',
        rawReference: `arbeitnow:${j.slug}`,
      };
    });

    const stats = persistNormalizedJobs(sourceId, items);
    const res: Omit<SyncResult, 'sourceKey'> = {
      status: 'success',
      recordsReceived: items.length,
      recordsInserted: stats.inserted,
      recordsUpdated: stats.updated,
      recordsRejected: stats.rejected,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'arbeitnow', ...res };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const res: Omit<SyncResult, 'sourceKey'> = {
      status: 'error',
      recordsReceived: 0,
      recordsInserted: 0,
      recordsUpdated: 0,
      recordsRejected: 0,
      errorMessage: msg,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'arbeitnow', ...res };
  }
}

// 6. Greenhouse Public Job Boards (10 global employers covering USA, UK, DEU, CAN, AUS, IND, Worldwide)
const GREENHOUSE_BOARDS: Array<{ slug: string; company: string; defaultIndustry: string }> = [
  { slug: 'gitlab', company: 'GitLab', defaultIndustry: 'Software & Technology' },
  { slug: 'cloudflare', company: 'Cloudflare', defaultIndustry: 'Software & Technology' },
  { slug: 'datadog', company: 'Datadog', defaultIndustry: 'Data & Analytics' },
  { slug: 'stripe', company: 'Stripe', defaultIndustry: 'Finance & FinTech' },
  { slug: 'canonical', company: 'Canonical', defaultIndustry: 'Software & Technology' },
  { slug: 'mongodb', company: 'MongoDB', defaultIndustry: 'Data & Analytics' },
  { slug: 'elastic', company: 'Elastic', defaultIndustry: 'Data & Analytics' },
  { slug: 'razorpaysoftwareprivatelimited', company: 'Razorpay', defaultIndustry: 'Finance & FinTech' },
  { slug: 'wise', company: 'Wise', defaultIndustry: 'Finance & FinTech' },
  { slug: 'airbnb', company: 'Airbnb', defaultIndustry: 'Product & Design' },
];

export async function syncGreenhouseBoards(): Promise<SyncResult> {
  const sourceId = getSourceIdByKey('greenhouse');
  if (!sourceId) return { sourceKey: 'greenhouse', status: 'error', recordsReceived: 0, recordsInserted: 0, recordsUpdated: 0, recordsRejected: 0, errorMessage: 'Source missing' };
  const logId = startSyncLog(sourceId);

  const items: NormalizedJobInput[] = [];
  const errors: string[] = [];

  try {
    const settled = await Promise.allSettled(
      GREENHOUSE_BOARDS.map(async (board) => {
        const data = await fetchJsonWithRetry<{
          jobs: Array<{
            id: number;
            title: string;
            absolute_url?: string;
            updated_at?: string;
            location?: { name?: string };
            departments?: Array<{ name?: string }>;
          }>;
        }>(`https://boards-api.greenhouse.io/v1/boards/${board.slug}/jobs`);
        return { board, jobs: (data.jobs || []).slice(0, 65) };
      })
    );

    for (const r of settled) {
      if (r.status === 'rejected') {
        errors.push(r.reason instanceof Error ? r.reason.message : String(r.reason));
        continue;
      }
      const { board, jobs } = r.value;
      for (const j of jobs) {
        const deptNames = (j.departments || []).map((d) => d.name || '').filter(Boolean).join(', ');
        const locName = j.location?.name || 'Worldwide';
        items.push({
          sourceKey: 'greenhouse',
          externalJobId: `${board.slug}-${j.id}`,
          jobTitle: j.title,
          companyName: board.company,
          rawLocation: locName,
          rawIndustry: deptNames || board.defaultIndustry,
          rawEmploymentType: 'Full-Time',
          isRemoteFlag: /remote/i.test(locName),
          description: deptNames ? `Department: ${deptNames}. Location: ${locName}.` : `Location: ${locName}.`,
          extraSkillText: `${j.title} ${deptNames}`,
          originalJobUrl: j.absolute_url || null,
          sourcePostedAt: j.updated_at || null,
          listingStatus: 'active',
          rawReference: `greenhouse:${board.slug}:${j.id}`,
        });
      }
    }

    const stats = persistNormalizedJobs(sourceId, items);
    const status = items.length > 0 ? (errors.length > 0 ? 'partial' : 'success') : 'error';
    const res: Omit<SyncResult, 'sourceKey'> = {
      status,
      recordsReceived: items.length,
      recordsInserted: stats.inserted,
      recordsUpdated: stats.updated,
      recordsRejected: stats.rejected,
      errorMessage: errors.length > 0 ? errors.join('; ') : undefined,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'greenhouse', ...res };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const res: Omit<SyncResult, 'sourceKey'> = {
      status: 'error',
      recordsReceived: 0,
      recordsInserted: 0,
      recordsUpdated: 0,
      recordsRejected: 0,
      errorMessage: msg,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'greenhouse', ...res };
  }
}

// 6b. SmartRecruiters Public Postings API (Live Bangladesh + Global openings)
const SMARTRECRUITERS_QUERIES: Array<{ company: string; country?: string; iso3?: string; countryName?: string; limit: number }> = [
  { company: 'DeliveryHero', country: 'bd', iso3: 'BGD', countryName: 'Bangladesh', limit: 50 },
  { company: 'AveryDennison', country: 'bd', iso3: 'BGD', countryName: 'Bangladesh', limit: 50 },
  { company: 'HMGroup', country: 'bd', iso3: 'BGD', countryName: 'Bangladesh', limit: 25 },
  { company: 'ShopUp', country: 'bd', iso3: 'BGD', countryName: 'Bangladesh', limit: 50 },
  { company: 'Primark', country: 'bd', iso3: 'BGD', countryName: 'Bangladesh', limit: 25 },
  { company: 'Visa', country: 'in', iso3: 'IND', countryName: 'India', limit: 25 },
  { company: 'Visa', country: 'gb', iso3: 'GBR', countryName: 'United Kingdom', limit: 20 },
  { company: 'Visa', country: 'us', iso3: 'USA', countryName: 'United States', limit: 20 },
  { company: 'Visa', country: 'au', iso3: 'AUS', countryName: 'Australia', limit: 15 },
  { company: 'Visa', country: 'ca', iso3: 'CAN', countryName: 'Canada', limit: 15 },
  { company: 'BoschGroup', country: 'de', iso3: 'DEU', countryName: 'Germany', limit: 20 },
  { company: 'BoschGroup', country: 'in', iso3: 'IND', countryName: 'India', limit: 20 },
];

export async function syncSmartRecruiters(): Promise<SyncResult> {
  const sourceId = getSourceIdByKey('smartrecruiters');
  if (!sourceId) return { sourceKey: 'smartrecruiters', status: 'error', recordsReceived: 0, recordsInserted: 0, recordsUpdated: 0, recordsRejected: 0, errorMessage: 'Source missing' };
  const logId = startSyncLog(sourceId);

  const items: NormalizedJobInput[] = [];
  const errors: string[] = [];

  try {
    const settled = await Promise.allSettled(
      SMARTRECRUITERS_QUERIES.map(async (q) => {
        const url = `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(q.company)}/postings?${q.country ? `country=${q.country}&` : ''}limit=${q.limit}`;
        const data = await fetchJsonWithRetry<{
          content?: Array<{
            id: string;
            name: string;
            releasedDate?: string;
            company?: { identifier?: string; name?: string };
            location?: { city?: string; country?: string; remote?: boolean; hybrid?: boolean; fullLocation?: string };
            industry?: { label?: string };
            function?: { label?: string };
            typeOfEmployment?: { label?: string };
            experienceLevel?: { label?: string };
            customField?: Array<{ fieldLabel?: string; valueLabel?: string }>;
          }>;
        }>(url);
        return { q, rows: data.content || [] };
      })
    );

    // Collect EVERY Bangladesh posting to fetch complete descriptions & skill data
    const bdDetailTargets: Array<{ extKey: string; company: string; id: string }> = [];

    for (const r of settled) {
      if (r.status === 'rejected') {
        errors.push(r.reason instanceof Error ? r.reason.message : String(r.reason));
        continue;
      }
      const { q, rows } = r.value;
      for (const row of rows) {
        const brandField = row.customField?.find((f) => f.fieldLabel === 'Brands')?.valueLabel;
        const companyDisplay =
          brandField && brandField.toLowerCase() !== (row.company?.name || '').toLowerCase()
            ? `${row.company?.name || q.company} (${brandField})`
            : row.company?.name || q.company;
        const locStr = row.location?.fullLocation || [row.location?.city, q.countryName].filter(Boolean).join(', ');
        const defaultUrl = `https://jobs.smartrecruiters.com/${encodeURIComponent(row.company?.identifier || q.company)}/${encodeURIComponent(row.id)}`;
        const extKey = `${q.company}-${row.id}`;

        if (q.iso3 === 'BGD') {
          bdDetailTargets.push({ extKey, company: q.company, id: row.id });
        }

        items.push({
          sourceKey: 'smartrecruiters',
          externalJobId: extKey,
          jobTitle: row.name,
          companyName: companyDisplay,
          rawLocation: locStr || q.countryName || 'Global',
          countryCodeOverride: q.iso3,
          countryNameOverride: q.countryName,
          rawIndustry: [row.industry?.label, row.function?.label].filter(Boolean).join(', ') || null,
          rawEmploymentType: row.typeOfEmployment?.label || 'Full-Time',
          experienceHint: row.experienceLevel?.label || null,
          isRemoteFlag: row.location?.remote ? true : false,
          description: [row.function?.label, row.industry?.label, row.experienceLevel?.label, locStr].filter(Boolean).join(' · '),
          extraSkillText: `${row.name} ${row.function?.label || ''} ${row.industry?.label || ''}`,
          originalJobUrl: defaultUrl,
          sourcePostedAt: row.releasedDate || null,
          listingStatus: 'active',
          rawReference: `smartrecruiters:${q.company}:${row.id}`,
        });
      }
    }

    // Fetch full descriptions for ALL Bangladesh postings in polite batches of 6
    if (bdDetailTargets.length > 0) {
      const detailMap = new Map<string, { desc: string; postingUrl: string | null }>();
      for (let i = 0; i < bdDetailTargets.length; i += 6) {
        const batch = bdDetailTargets.slice(i, i + 6);
        const batchRes = await Promise.all(
          batch.map((t) =>
            fetchJsonWithRetry<{
              postingUrl?: string;
              jobAd?: { sections?: Record<string, { text?: string }> };
            }>(`https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(t.company)}/postings/${encodeURIComponent(t.id)}`)
              .then((det) => {
                const secs = det.jobAd?.sections || {};
                const joined = Object.values(secs)
                  .map((s) => s?.text || '')
                  .join(' ');
                return { extKey: t.extKey, desc: joined, postingUrl: det.postingUrl || null };
              })
              .catch(() => ({ extKey: t.extKey, desc: '', postingUrl: null }))
          )
        );
        for (const d of batchRes) {
          detailMap.set(d.extKey, { desc: d.desc, postingUrl: d.postingUrl });
        }
      }
      for (const item of items) {
        const det = detailMap.get(item.externalJobId);
        if (det) {
          if (det.desc) {
            item.description = det.desc;
            const salMatch = stripHtml(det.desc).match(/(?:BDT|TK\.?|USD|\$)\s?\d[\d,]+(?:\s*(?:to|-|–)\s*(?:BDT|TK\.?|USD|\$)?\s?\d[\d,]+)?(?:\s*\/?\s*(?:month|monthly|year|annual|yr))?/i);
            if (salMatch && !item.originalSalaryText) {
              item.originalSalaryText = salMatch[0];
            }
          }
          if (det.postingUrl) item.originalJobUrl = det.postingUrl;
        }
      }
    }

    const stats = persistNormalizedJobs(sourceId, items);
    const status = items.length > 0 ? (errors.length > 0 ? 'partial' : 'success') : 'error';
    const res: Omit<SyncResult, 'sourceKey'> = {
      status,
      recordsReceived: items.length,
      recordsInserted: stats.inserted,
      recordsUpdated: stats.updated,
      recordsRejected: stats.rejected,
      errorMessage: errors.length > 0 ? errors.join('; ') : undefined,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'smartrecruiters', ...res };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const res: Omit<SyncResult, 'sourceKey'> = {
      status: 'error',
      recordsReceived: 0,
      recordsInserted: 0,
      recordsUpdated: 0,
      recordsRejected: 0,
      errorMessage: msg,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'smartrecruiters', ...res };
  }
}

// 6c. Himalayas Remote Jobs API (structured salaries & global remote roles)
export async function syncHimalayas(): Promise<SyncResult> {
  const sourceId = getSourceIdByKey('himalayas');
  if (!sourceId) return { sourceKey: 'himalayas', status: 'error', recordsReceived: 0, recordsInserted: 0, recordsUpdated: 0, recordsRejected: 0, errorMessage: 'Source missing' };
  const logId = startSyncLog(sourceId);

  try {
    const payload = await fetchJsonWithRetry<{
      jobs?: Array<{
        guid?: string;
        title: string;
        companyName: string;
        employmentType?: string;
        minSalary?: number | null;
        maxSalary?: number | null;
        salaryPeriod?: string | null;
        currency?: string | null;
        seniority?: string[];
        locationRestrictions?: string[];
        categories?: string[];
        parentCategories?: string[];
        description?: string;
        excerpt?: string;
        pubDate?: number;
        applicationLink?: string;
      }>;
    }>('https://himalayas.app/jobs/api?limit=50');

    const rawJobs = payload.jobs || [];
    const items: NormalizedJobInput[] = rawJobs.map((j, idx) => {
      const periodRaw = (j.salaryPeriod || 'annual').toLowerCase();
      let salaryPeriod: 'annual' | 'monthly' | 'weekly' | 'hourly' | null = 'annual';
      if (periodRaw.includes('month')) salaryPeriod = 'monthly';
      else if (periodRaw.includes('week')) salaryPeriod = 'weekly';
      else if (periodRaw.includes('hour')) salaryPeriod = 'hourly';

      const sMin = typeof j.minSalary === 'number' && j.minSalary > 0 ? j.minSalary : null;
      const sMax = typeof j.maxSalary === 'number' && j.maxSalary > 0 ? j.maxSalary : sMin;
      const cur = j.currency ? j.currency.toUpperCase() : null;
      const salText = sMin && cur ? `${cur} ${sMin.toLocaleString()}${sMax && sMax !== sMin ? ` - ${sMax.toLocaleString()}` : ''} / ${salaryPeriod}` : null;
      const loc = j.locationRestrictions && j.locationRestrictions.length > 0 ? j.locationRestrictions.join(', ') : 'Worldwide';

      return {
        sourceKey: 'himalayas',
        externalJobId: j.guid || `him-${idx}-${j.title.slice(0, 20)}`,
        jobTitle: j.title,
        companyName: j.companyName,
        rawLocation: loc,
        rawIndustry: [...(j.parentCategories || []), ...(j.categories || [])].join(', ') || null,
        rawEmploymentType: j.employmentType || 'Full-Time',
        experienceHint: (j.seniority || []).join(', ') || null,
        isRemoteFlag: true,
        description: j.description || j.excerpt || null,
        extraSkillText: (j.categories || []).join(' ').replace(/-/g, ' '),
        salaryMin: sMin,
        salaryMax: sMax,
        salaryCurrency: cur,
        salaryPeriod: sMin && cur ? salaryPeriod : null,
        originalSalaryText: salText,
        originalJobUrl: j.applicationLink || j.guid || null,
        sourcePostedAt: j.pubDate ? new Date(j.pubDate * 1000).toISOString() : null,
        listingStatus: 'active',
        rawReference: `himalayas:${j.guid || idx}`,
      };
    });

    const stats = persistNormalizedJobs(sourceId, items);
    const res: Omit<SyncResult, 'sourceKey'> = {
      status: 'success',
      recordsReceived: rawJobs.length,
      recordsInserted: stats.inserted,
      recordsUpdated: stats.updated,
      recordsRejected: stats.rejected,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'himalayas', ...res };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const res: Omit<SyncResult, 'sourceKey'> = {
      status: 'error',
      recordsReceived: 0,
      recordsInserted: 0,
      recordsUpdated: 0,
      recordsRejected: 0,
      errorMessage: msg,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'himalayas', ...res };
  }
}

// 6d. RemoteOK Public API
export async function syncRemoteOk(): Promise<SyncResult> {
  const sourceId = getSourceIdByKey('remoteok');
  if (!sourceId) return { sourceKey: 'remoteok', status: 'error', recordsReceived: 0, recordsInserted: 0, recordsUpdated: 0, recordsRejected: 0, errorMessage: 'Source missing' };
  const logId = startSyncLog(sourceId);

  try {
    const payload = await fetchJsonWithRetry<
      Array<{
        id?: string;
        position?: string;
        company?: string;
        tags?: string[];
        location?: string;
        salary_min?: number;
        salary_max?: number;
        date?: string;
        url?: string;
        description?: string;
      }>
    >('https://remoteok.com/api');

    // First element in RemoteOK API is a legal notice object without position
    const rawJobs = (Array.isArray(payload) ? payload : []).filter((j) => Boolean(j.position && j.company)).slice(0, 80);
    const items: NormalizedJobInput[] = rawJobs.map((j, idx) => {
      const sMin = typeof j.salary_min === 'number' && j.salary_min > 0 ? j.salary_min : null;
      const sMax = typeof j.salary_max === 'number' && j.salary_max > 0 ? j.salary_max : sMin;
      const salText = sMin ? `USD ${sMin.toLocaleString()}${sMax && sMax !== sMin ? ` - ${sMax.toLocaleString()}` : ''} / annual` : null;

      return {
        sourceKey: 'remoteok',
        externalJobId: String(j.id || idx),
        jobTitle: j.position!,
        companyName: j.company!,
        rawLocation: j.location || 'Worldwide',
        rawIndustry: (j.tags || []).slice(0, 3).join(', ') || null,
        rawEmploymentType: 'Full-Time',
        isRemoteFlag: true,
        description: j.description || null,
        extraSkillText: (j.tags || []).join(' '),
        salaryMin: sMin,
        salaryMax: sMax,
        salaryCurrency: sMin ? 'USD' : null,
        salaryPeriod: sMin ? 'annual' : null,
        originalSalaryText: salText,
        originalJobUrl: j.url || null,
        sourcePostedAt: j.date || null,
        listingStatus: 'active',
        rawReference: `remoteok:${j.id || idx}`,
      };
    });

    const stats = persistNormalizedJobs(sourceId, items);
    const res: Omit<SyncResult, 'sourceKey'> = {
      status: 'success',
      recordsReceived: rawJobs.length,
      recordsInserted: stats.inserted,
      recordsUpdated: stats.updated,
      recordsRejected: stats.rejected,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'remoteok', ...res };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const res: Omit<SyncResult, 'sourceKey'> = {
      status: 'error',
      recordsReceived: 0,
      recordsInserted: 0,
      recordsUpdated: 0,
      recordsRejected: 0,
      errorMessage: msg,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'remoteok', ...res };
  }
}

// 6e. Working Nomads Public API
export async function syncWorkingNomads(): Promise<SyncResult> {
  const sourceId = getSourceIdByKey('workingnomads');
  if (!sourceId) return { sourceKey: 'workingnomads', status: 'error', recordsReceived: 0, recordsInserted: 0, recordsUpdated: 0, recordsRejected: 0, errorMessage: 'Source missing' };
  const logId = startSyncLog(sourceId);

  try {
    const payload = await fetchJsonWithRetry<
      Array<{
        url?: string;
        title?: string;
        company_name?: string;
        category_name?: string;
        tags?: string;
        location?: string;
        pub_date?: string;
        description?: string;
      }>
    >('https://www.workingnomads.com/api/exposed_jobs/');

    const rawJobs = (Array.isArray(payload) ? payload : []).filter((j) => Boolean(j.title && j.company_name)).slice(0, 80);
    const items: NormalizedJobInput[] = rawJobs.map((j, idx) => ({
      sourceKey: 'workingnomads',
      externalJobId: j.url || `wn-${idx}`,
      jobTitle: j.title!,
      companyName: j.company_name!,
      rawLocation: j.location || 'Worldwide',
      rawIndustry: j.category_name || null,
      rawEmploymentType: 'Full-Time',
      isRemoteFlag: true,
      description: j.description || null,
      extraSkillText: (j.tags || '').replace(/,/g, ' '),
      originalJobUrl: j.url || null,
      sourcePostedAt: j.pub_date || null,
      listingStatus: 'active',
      rawReference: `workingnomads:${idx}`,
    }));

    const stats = persistNormalizedJobs(sourceId, items);
    const res: Omit<SyncResult, 'sourceKey'> = {
      status: 'success',
      recordsReceived: rawJobs.length,
      recordsInserted: stats.inserted,
      recordsUpdated: stats.updated,
      recordsRejected: stats.rejected,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'workingnomads', ...res };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const res: Omit<SyncResult, 'sourceKey'> = {
      status: 'error',
      recordsReceived: 0,
      recordsInserted: 0,
      recordsUpdated: 0,
      recordsRejected: 0,
      errorMessage: msg,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'workingnomads', ...res };
  }
}

// 6f. Lever Public Postings API (Ro, Palantir)
const LEVER_BOARDS: Array<{ slug: string; company: string; defaultIndustry: string; limit: number }> = [
  { slug: 'ro', company: 'Ro', defaultIndustry: 'Healthcare & Life Sciences', limit: 40 },
  { slug: 'palantir', company: 'Palantir', defaultIndustry: 'Data & Analytics', limit: 60 },
];

export async function syncLeverBoards(): Promise<SyncResult> {
  const sourceId = getSourceIdByKey('lever');
  if (!sourceId) return { sourceKey: 'lever', status: 'error', recordsReceived: 0, recordsInserted: 0, recordsUpdated: 0, recordsRejected: 0, errorMessage: 'Source missing' };
  const logId = startSyncLog(sourceId);

  const items: NormalizedJobInput[] = [];
  const errors: string[] = [];

  try {
    const settled = await Promise.allSettled(
      LEVER_BOARDS.map(async (board) => {
        const data = await fetchJsonWithRetry<
          Array<{
            id: string;
            text: string;
            categories?: { commitment?: string; location?: string; team?: string; department?: string };
            workplaceType?: string;
            hostedUrl?: string;
            createdAt?: number;
            descriptionPlain?: string;
            additionalPlain?: string;
          }>
        >(`https://api.lever.co/v0/postings/${board.slug}?mode=json&limit=${board.limit}`);
        return { board, jobs: Array.isArray(data) ? data : [] };
      })
    );

    for (const r of settled) {
      if (r.status === 'rejected') {
        errors.push(r.reason instanceof Error ? r.reason.message : String(r.reason));
        continue;
      }
      const { board, jobs } = r.value;
      for (const j of jobs) {
        const salarySnippetMatch = (j.additionalPlain || '').match(/(?:\$|USD|EUR|GBP|£|€)\s?\d[\d,]+(?:\s*(?:to|-|–)\s*(?:\$|USD|EUR|GBP|£|€)?\s?\d[\d,]+)?/i);
        const locName = j.categories?.location || 'United States';
        const isRemote = j.workplaceType === 'remote' || /remote/i.test(locName);
        items.push({
          sourceKey: 'lever',
          externalJobId: `${board.slug}-${j.id}`,
          jobTitle: j.text,
          companyName: board.company,
          rawLocation: j.workplaceType === 'hybrid' ? `${locName} (Hybrid)` : locName,
          rawIndustry: j.categories?.team || j.categories?.department || board.defaultIndustry,
          rawEmploymentType: j.categories?.commitment || 'Full-Time',
          isRemoteFlag: isRemote,
          description: [j.descriptionPlain, j.additionalPlain].filter(Boolean).join('\n\n'),
          extraSkillText: `${j.text} ${j.categories?.team || ''}`,
          originalSalaryText: salarySnippetMatch ? `${salarySnippetMatch[0]} / annual` : null,
          originalJobUrl: j.hostedUrl || null,
          sourcePostedAt: j.createdAt ? new Date(j.createdAt).toISOString() : null,
          listingStatus: 'active',
          rawReference: `lever:${board.slug}:${j.id}`,
        });
      }
    }

    const stats = persistNormalizedJobs(sourceId, items);
    const status = items.length > 0 ? (errors.length > 0 ? 'partial' : 'success') : 'error';
    const res: Omit<SyncResult, 'sourceKey'> = {
      status,
      recordsReceived: items.length,
      recordsInserted: stats.inserted,
      recordsUpdated: stats.updated,
      recordsRejected: stats.rejected,
      errorMessage: errors.length > 0 ? errors.join('; ') : undefined,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'lever', ...res };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const res: Omit<SyncResult, 'sourceKey'> = {
      status: 'error',
      recordsReceived: 0,
      recordsInserted: 0,
      recordsUpdated: 0,
      recordsRejected: 0,
      errorMessage: msg,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'lever', ...res };
  }
}

// 6f-2. We Work Remotely Public RSS Feed (Worldwide Remote — accessible from Bangladesh & globally)
function extractRssTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const m = block.match(re);
  if (!m) return '';
  return m[1]
    .replace(/^<!\[CDATA\[/, '')
    .replace(/\]\]>$/, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

export async function syncWeWorkRemotely(): Promise<SyncResult> {
  const sourceId = getSourceIdByKey('weworkremotely');
  if (!sourceId) return { sourceKey: 'weworkremotely', status: 'error', recordsReceived: 0, recordsInserted: 0, recordsUpdated: 0, recordsRejected: 0, errorMessage: 'Source missing' };
  const logId = startSyncLog(sourceId);

  try {
    const response = await fetch('https://weworkremotely.com/remote-jobs.rss', {
      headers: { 'User-Agent': 'JobMarketIntelligence/1.0 (Career Analytics Platform)', Accept: 'application/rss+xml, application/xml, text/xml' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);
    const xml = await response.text();
    const rawItems = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].slice(0, 80);

    const items: NormalizedJobInput[] = rawItems.map((m, idx) => {
      const block = m[1];
      const fullTitle = extractRssTag(block, 'title');
      const colonIdx = fullTitle.indexOf(':');
      const companyName = colonIdx > 0 ? fullTitle.slice(0, colonIdx).trim() : 'Remote Employer';
      const jobTitle = colonIdx > 0 ? fullTitle.slice(colonIdx + 1).trim() : fullTitle;
      const region = extractRssTag(block, 'region') || 'Worldwide';
      const category = extractRssTag(block, 'category') || 'Technology';
      const jobType = extractRssTag(block, 'type') || 'Full-Time';
      const link = extractRssTag(block, 'link') || extractRssTag(block, 'guid');
      const pubDate = extractRssTag(block, 'pubDate');
      const desc = extractRssTag(block, 'description');
      const guid = extractRssTag(block, 'guid') || link || `wwr-${idx}`;

      return {
        sourceKey: 'weworkremotely',
        externalJobId: guid.slice(-80),
        jobTitle: jobTitle || fullTitle,
        companyName,
        rawLocation: /anywhere/i.test(region) ? 'Worldwide' : region,
        rawIndustry: category,
        rawEmploymentType: jobType,
        isRemoteFlag: true,
        description: desc,
        extraSkillText: `${jobTitle} ${category}`,
        originalJobUrl: link || null,
        sourcePostedAt: pubDate || null,
        listingStatus: 'active',
        rawReference: `weworkremotely:${guid.slice(-60)}`,
      };
    });

    const stats = persistNormalizedJobs(sourceId, items);
    const res: Omit<SyncResult, 'sourceKey'> = {
      status: 'success',
      recordsReceived: rawItems.length,
      recordsInserted: stats.inserted,
      recordsUpdated: stats.updated,
      recordsRejected: stats.rejected,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'weworkremotely', ...res };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const res: Omit<SyncResult, 'sourceKey'> = {
      status: 'error',
      recordsReceived: 0,
      recordsInserted: 0,
      recordsUpdated: 0,
      recordsRejected: 0,
      errorMessage: msg,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'weworkremotely', ...res };
  }
}

// 6f-3. Ashby Public Job Boards (Linear, Supabase, PostHog, Kraken, Replit)
const ASHBY_BOARDS: Array<{ slug: string; company: string; defaultIndustry: string; limit: number }> = [
  { slug: 'linear', company: 'Linear', defaultIndustry: 'Technology & Software', limit: 35 },
  { slug: 'supabase', company: 'Supabase', defaultIndustry: 'Technology & Software', limit: 45 },
  { slug: 'posthog', company: 'PostHog', defaultIndustry: 'Data & Analytics', limit: 25 },
  { slug: 'kraken.com', company: 'Kraken', defaultIndustry: 'Finance & FinTech', limit: 35 },
  { slug: 'replit', company: 'Replit', defaultIndustry: 'Technology & Software', limit: 35 },
];

export async function syncAshbyBoards(): Promise<SyncResult> {
  const sourceId = getSourceIdByKey('ashby');
  if (!sourceId) return { sourceKey: 'ashby', status: 'error', recordsReceived: 0, recordsInserted: 0, recordsUpdated: 0, recordsRejected: 0, errorMessage: 'Source missing' };
  const logId = startSyncLog(sourceId);

  const items: NormalizedJobInput[] = [];
  const errors: string[] = [];

  try {
    const settled = await Promise.allSettled(
      ASHBY_BOARDS.map(async (board) => {
        const data = await fetchJsonWithRetry<{
          jobs?: Array<{
            id: string;
            title: string;
            department?: string;
            team?: string;
            employmentType?: string;
            location?: string;
            isRemote?: boolean;
            workplaceType?: string;
            descriptionPlain?: string;
            publishedAt?: string;
            jobUrl?: string;
          }>;
        }>(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(board.slug)}`);
        return { board, jobs: (data.jobs || []).slice(0, board.limit) };
      })
    );

    for (const r of settled) {
      if (r.status === 'rejected') {
        errors.push(r.reason instanceof Error ? r.reason.message : String(r.reason));
        continue;
      }
      const { board, jobs } = r.value;
      for (const j of jobs) {
        const loc = j.location || (j.isRemote ? 'Worldwide' : 'United States');
        const isRem = Boolean(j.isRemote) || /remote|anywhere|worldwide|global/i.test(loc) || j.workplaceType === 'Remote';
        const salMatch = (j.descriptionPlain || '').match(/(?:\$|USD|EUR|GBP|£|€)\s?\d[\d,]+(?:\s*(?:to|-|–)\s*(?:\$|USD|EUR|GBP|£|€)?\s?\d[\d,]+)?/i);

        items.push({
          sourceKey: 'ashby',
          externalJobId: `${board.slug}-${j.id}`,
          jobTitle: j.title,
          companyName: board.company,
          rawLocation: loc,
          rawIndustry: j.department || j.team || board.defaultIndustry,
          rawEmploymentType: j.employmentType || 'Full-Time',
          isRemoteFlag: isRem,
          description: j.descriptionPlain || null,
          extraSkillText: `${j.title} ${j.department || ''} ${j.team || ''}`,
          originalSalaryText: salMatch ? `${salMatch[0]} / annual` : null,
          originalJobUrl: j.jobUrl || null,
          sourcePostedAt: j.publishedAt || null,
          listingStatus: 'active',
          rawReference: `ashby:${board.slug}:${j.id}`,
        });
      }
    }

    const stats = persistNormalizedJobs(sourceId, items);
    const status = items.length > 0 ? (errors.length > 0 ? 'partial' : 'success') : 'error';
    const res: Omit<SyncResult, 'sourceKey'> = {
      status,
      recordsReceived: items.length,
      recordsInserted: stats.inserted,
      recordsUpdated: stats.updated,
      recordsRejected: stats.rejected,
      errorMessage: errors.length > 0 ? errors.join('; ') : undefined,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'ashby', ...res };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const res: Omit<SyncResult, 'sourceKey'> = {
      status: 'error',
      recordsReceived: 0,
      recordsInserted: 0,
      recordsUpdated: 0,
      recordsRejected: 0,
      errorMessage: msg,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'ashby', ...res };
  }
}

// 6f-4. BDJobs.com Public Job Search API (Bangladesh Domestic Jobs & Real Disclosed BDT Salaries)
const BDJOBS_CATEGORY_MAP: Record<number, string> = {
  1: 'Finance & Accounting',
  2: 'Banking & Financial Services',
  3: 'Supply Chain & Operations',
  4: 'Education & Training',
  5: 'Engineering & Architecture',
  6: 'Garments & Textile Manufacturing',
  7: 'HR & Operations Management',
  8: 'IT & Software Technology',
  9: 'Marketing & Sales',
  10: 'Customer Support & Call Center',
  11: 'Media, Advertising & Design',
  12: 'NGO & Development Operations',
  13: 'Research & Consultancy',
  14: 'Secretary & Administration',
  15: 'Data Entry & Operations',
  16: 'Security & Support Services',
  17: 'Law & Legal Compliance',
  18: 'Medical & Pharma Healthcare',
  19: 'Production & Operations',
  20: 'Hospitality, Travel & Tourism',
  21: 'Beauty & Wellness Services',
  22: 'Electrician & Construction Engineering',
  23: 'Agro & Plant Production',
  24: 'Commercial & Supply Chain',
  25: 'Design & Creative UI/UX',
  28: 'Law & Legal Compliance',
  78: 'Garments & Textile Manufacturing',
  83: 'Retail & Sales Operations',
};

interface BdjobsSearchItem {
  Jobid?: string | number;
  jobTitle?: string;
  companyName?: string;
  publishDate?: string;
  deadline?: string;
  experience?: string;
  location?: string;
  jobContext?: string;
  jobDescription?: string;
  eduRec?: string;
  JobType?: string;
  WorkPlace?: string;
  Salary?: string;
  Cat_id?: number | string;
}

interface BdjobsSearchResponse {
  statuscode?: string;
  message?: string;
  data?: BdjobsSearchItem[];
  premiumData?: BdjobsSearchItem[];
}

export async function syncBdjobs(): Promise<SyncResult> {
  const sourceId = getSourceIdByKey('bdjobs');
  if (!sourceId) {
    return {
      sourceKey: 'bdjobs',
      status: 'error',
      recordsReceived: 0,
      recordsInserted: 0,
      recordsUpdated: 0,
      recordsRejected: 0,
      errorMessage: 'Source missing',
    };
  }
  const logId = startSyncLog(sourceId);

  const queries = [
    'pg=1&rpp=50&ver=EN&isPro=0',
    'pg=2&rpp=50&ver=EN&isPro=0',
    'pg=3&rpp=50&ver=EN&isPro=0',
    'pg=4&rpp=50&ver=EN&isPro=0',
    'keyword=Software&pg=1&rpp=50&ver=EN&isPro=0',
    'keyword=Data&pg=1&rpp=50&ver=EN&isPro=0',
    'keyword=Developer&pg=1&rpp=50&ver=EN&isPro=0',
    'keyword=Analyst&pg=1&rpp=50&ver=EN&isPro=0',
  ];

  const seenIds = new Set<string>();
  const items: NormalizedJobInput[] = [];
  const errors: string[] = [];

  try {
    const settled = await Promise.allSettled(
      queries.map((qs) =>
        fetchJsonWithRetry<BdjobsSearchResponse>(
          `https://api.bdjobs.com/Jobs/api/JobSearch/GetJobSearch?${qs}`,
          {
            Origin: 'https://jobs.bdjobs.com',
            Referer: 'https://jobs.bdjobs.com/',
          },
          2
        )
      )
    );

    for (const res of settled) {
      if (res.status === 'rejected') {
        errors.push(res.reason instanceof Error ? res.reason.message : String(res.reason));
        continue;
      }
      const rows = [...(res.value.premiumData || []), ...(res.value.data || [])];
      for (const row of rows) {
        const jobId = row.Jobid !== undefined && row.Jobid !== null ? String(row.Jobid).trim() : '';
        const title = (row.jobTitle || '').trim();
        const company = (row.companyName || '').trim();
        if (!jobId || !title || !company || seenIds.has(jobId)) continue;
        seenIds.add(jobId);

        const rawSal = (row.Salary || '').trim();
        const hasRealSalary =
          rawSal.length > 0 &&
          rawSal !== '--' &&
          !/^negotiable$/i.test(rawSal) &&
          /\d/.test(rawSal);

        const catIdNum = Number(row.Cat_id);
        const categoryHint = Number.isFinite(catIdNum) ? BDJOBS_CATEGORY_MAP[catIdNum] || 'Bangladesh Enterprise' : 'Bangladesh Enterprise';

        const expText = row.experience && row.experience.trim() !== 'NA' ? row.experience.trim() : null;
        const cleanContext = stripHtml(row.jobContext);
        const cleanDesc = stripHtml(row.jobDescription);
        const cleanEdu = stripHtml(row.eduRec);
        const descParts = [
          cleanContext,
          cleanDesc,
          cleanEdu ? `Education: ${cleanEdu}` : '',
          expText ? `Experience: ${expText}` : '',
          row.location ? `Location: ${row.location}, Bangladesh` : '',
        ].filter(Boolean);

        const rawLoc = row.location && row.location.trim() ? `${row.location.trim()}, Bangladesh` : 'Dhaka, Bangladesh';
        const isHomeRemote = /home|remote/i.test(row.WorkPlace || '');

        items.push({
          sourceKey: 'bdjobs',
          externalJobId: jobId,
          jobTitle: title,
          companyName: company,
          rawLocation: rawLoc,
          countryCodeOverride: 'BGD',
          countryNameOverride: 'Bangladesh',
          rawIndustry: categoryHint,
          rawEmploymentType: row.JobType || 'Full-Time',
          experienceHint: expText,
          isRemoteFlag: isHomeRemote,
          description: descParts.join(' · ') || `${title} at ${company} in ${rawLoc}.`,
          extraSkillText: `${title} ${categoryHint} ${cleanDesc} ${cleanContext}`,
          originalSalaryText: hasRealSalary ? rawSal : null,
          originalJobUrl: `https://jobs.bdjobs.com/jobdetails.asp?id=${encodeURIComponent(jobId)}`,
          sourcePostedAt: row.publishDate || null,
          listingStatus: 'active',
          rawReference: `bdjobs:${jobId}`,
        });
      }
    }

    const stats = persistNormalizedJobs(sourceId, items);
    const status = items.length > 0 ? (errors.length > 0 ? 'partial' : 'success') : 'error';
    const result: Omit<SyncResult, 'sourceKey'> = {
      status,
      recordsReceived: items.length,
      recordsInserted: stats.inserted,
      recordsUpdated: stats.updated,
      recordsRejected: stats.rejected,
      errorMessage: errors.length > 0 ? errors.join('; ') : undefined,
    };
    finishSyncLog(logId, sourceId, result);
    return { sourceKey: 'bdjobs', ...result };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const result: Omit<SyncResult, 'sourceKey'> = {
      status: 'error',
      recordsReceived: 0,
      recordsInserted: 0,
      recordsUpdated: 0,
      recordsRejected: 0,
      errorMessage: msg,
    };
    finishSyncLog(logId, sourceId, result);
    return { sourceKey: 'bdjobs', ...result };
  }
}

// 6g. U.S. Bureau of Labor Statistics (BLS Public API v1 — LNS14000000)
export async function syncBlsIndicators(): Promise<SyncResult> {
  const sourceId = getSourceIdByKey('bls');
  if (!sourceId) return { sourceKey: 'bls', status: 'error', recordsReceived: 0, recordsInserted: 0, recordsUpdated: 0, recordsRejected: 0, errorMessage: 'Source missing' };
  const logId = startSyncLog(sourceId);
  const now = new Date().toISOString();

  try {
    const payload = await fetchJsonWithRetry<{
      status?: string;
      Results?: {
        series?: Array<{
          seriesID: string;
          data?: Array<{ year: string; period: string; value: string }>;
        }>;
      };
    }>('https://api.bls.gov/publicAPI/v1/timeseries/data/LNS14000000');

    const rows = payload.Results?.series?.[0]?.data || [];
    const byYear = new Map<number, number[]>();
    for (const r of rows) {
      const y = Number(r.year);
      const v = Number(r.value);
      if (Number.isInteger(y) && Number.isFinite(v)) {
        if (!byYear.has(y)) byYear.set(y, []);
        byYear.get(y)!.push(v);
      }
    }

    const upsert = db.prepare(`
      INSERT INTO labor_indicators (country_code, indicator_code, indicator_name, year, value, unit, source_id, updated_at)
      VALUES ('USA', 'BLS.LNS14000000', 'US Official Unemployment Rate — BLS CPS Annual Avg (%)', ?, ?, '%', ?, ?)
      ON CONFLICT(country_code, indicator_code, year) DO UPDATE SET
        value = excluded.value,
        updated_at = excluded.updated_at
    `);

    let inserted = 0;
    const tx = db.transaction(() => {
      for (const [year, vals] of byYear.entries()) {
        const avg = Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2));
        upsert.run(year, avg, sourceId, now);
        inserted++;
      }
    });
    tx();

    const res: Omit<SyncResult, 'sourceKey'> = {
      status: inserted > 0 ? 'success' : 'error',
      recordsReceived: rows.length,
      recordsInserted: inserted,
      recordsUpdated: 0,
      recordsRejected: 0,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'bls', ...res };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const res: Omit<SyncResult, 'sourceKey'> = {
      status: 'error',
      recordsReceived: 0,
      recordsInserted: 0,
      recordsUpdated: 0,
      recordsRejected: 0,
      errorMessage: msg,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'bls', ...res };
  }
}

// 6h. Eurostat Official Dissemination API (Germany Official EU Unemployment une_rt_a)
export async function syncEurostatIndicators(): Promise<SyncResult> {
  const sourceId = getSourceIdByKey('eurostat');
  if (!sourceId) return { sourceKey: 'eurostat', status: 'error', recordsReceived: 0, recordsInserted: 0, recordsUpdated: 0, recordsRejected: 0, errorMessage: 'Source missing' };
  const logId = startSyncLog(sourceId);
  const now = new Date().toISOString();

  try {
    const payload = await fetchJsonWithRetry<{
      value?: Record<string, number>;
      dimension?: {
        time?: { category?: { index?: Record<string, number> } };
      };
    }>('https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/une_rt_a?geo=DE&sex=T&age=Y15-74&unit=PC_ACT&sinceTimePeriod=2015');

    const timeIndex = payload.dimension?.time?.category?.index || {};
    const values = payload.value || {};

    const upsert = db.prepare(`
      INSERT INTO labor_indicators (country_code, indicator_code, indicator_name, year, value, unit, source_id, updated_at)
      VALUES ('DEU', 'EUROSTAT.UNE_RT_A', 'EU Official Unemployment Rate — Eurostat (ages 15–74, %)', ?, ?, '%', ?, ?)
      ON CONFLICT(country_code, indicator_code, year) DO UPDATE SET
        value = excluded.value,
        updated_at = excluded.updated_at
    `);

    let inserted = 0;
    const tx = db.transaction(() => {
      for (const [yearStr, idx] of Object.entries(timeIndex)) {
        const val = values[String(idx)];
        const year = Number(yearStr);
        if (Number.isInteger(year) && typeof val === 'number' && Number.isFinite(val)) {
          upsert.run(year, Number(val.toFixed(2)), sourceId, now);
          inserted++;
        }
      }
    });
    tx();

    const res: Omit<SyncResult, 'sourceKey'> = {
      status: inserted > 0 ? 'success' : 'error',
      recordsReceived: Object.keys(timeIndex).length,
      recordsInserted: inserted,
      recordsUpdated: 0,
      recordsRejected: 0,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'eurostat', ...res };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const res: Omit<SyncResult, 'sourceKey'> = {
      status: 'error',
      recordsReceived: 0,
      recordsInserted: 0,
      recordsUpdated: 0,
      recordsRejected: 0,
      errorMessage: msg,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'eurostat', ...res };
  }
}

// Live European Commission ESCO REST API Occupation & Essential Skills Lookup (in-memory cached)
interface EscoLookupResult {
  query: string;
  occupationTitle: string | null;
  iscoGroup: string | null;
  description: string | null;
  escoUri: string | null;
  essentialSkills: string[];
  optionalSkills: string[];
  source: string;
}

const escoCache = new Map<string, { expiresAt: number; data: EscoLookupResult }>();

export async function lookupEscoOccupation(query: string): Promise<EscoLookupResult> {
  const key = query.trim().toLowerCase();
  const cached = escoCache.get(key);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.data;
  }

  const searchUrl = `https://ec.europa.eu/esco/api/search?text=${encodeURIComponent(query)}&type=occupation&language=en&limit=3`;
  const searchData = await fetchJsonWithRetry<{
    _embedded?: {
      results?: Array<{ title?: string; uri?: string }>;
    };
  }>(searchUrl);

  const top = searchData._embedded?.results?.[0];
  if (!top?.uri) {
    const empty: EscoLookupResult = {
      query,
      occupationTitle: null,
      iscoGroup: null,
      description: null,
      escoUri: null,
      essentialSkills: [],
      optionalSkills: [],
      source: 'European Commission ESCO REST API',
    };
    escoCache.set(key, { expiresAt: Date.now() + 1000 * 60 * 60, data: empty });
    return empty;
  }

  const detailUrl = `https://ec.europa.eu/esco/api/resource/occupation?uri=${encodeURIComponent(top.uri)}&language=en`;
  const detail = await fetchJsonWithRetry<{
    title?: string;
    code?: string;
    description?: { en?: { literal?: string } };
    _links?: {
      hasEssentialSkill?: Array<{ title?: string }>;
      hasOptionalSkill?: Array<{ title?: string }>;
    };
  }>(detailUrl);

  const result: EscoLookupResult = {
    query,
    occupationTitle: detail.title || top.title || query,
    iscoGroup: detail.code || null,
    description: detail.description?.en?.literal || null,
    escoUri: top.uri,
    essentialSkills: (detail._links?.hasEssentialSkill || [])
      .map((s) => s.title || '')
      .filter(Boolean)
      .slice(0, 14),
    optionalSkills: (detail._links?.hasOptionalSkill || [])
      .map((s) => s.title || '')
      .filter(Boolean)
      .slice(0, 10),
    source: 'European Commission ESCO REST API',
  };

  escoCache.set(key, { expiresAt: Date.now() + 1000 * 60 * 60 * 6, data: result });
  return result;
}

// 7. Adzuna API (Credentialed Optional Connector)
export async function syncAdzuna(): Promise<SyncResult> {
  const sourceId = getSourceIdByKey('adzuna');
  if (!sourceId) return { sourceKey: 'adzuna', status: 'error', recordsReceived: 0, recordsInserted: 0, recordsUpdated: 0, recordsRejected: 0, errorMessage: 'Source missing' };
  const appId = process.env.ADZUNA_APP_ID?.trim();
  const appKey = process.env.ADZUNA_APP_KEY?.trim();
  const logId = startSyncLog(sourceId);

  if (!appId || !appKey) {
    const res: Omit<SyncResult, 'sourceKey'> = {
      status: 'skipped',
      recordsReceived: 0,
      recordsInserted: 0,
      recordsUpdated: 0,
      recordsRejected: 0,
      errorMessage: 'ADZUNA_APP_ID and ADZUNA_APP_KEY are not configured in server environment variables.',
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'adzuna', ...res };
  }

  try {
    const countryMap: Array<{ slug: string; iso3: string; name: string; currency: string }> = [
      { slug: 'us', iso3: 'USA', name: 'United States', currency: 'USD' },
      { slug: 'gb', iso3: 'GBR', name: 'United Kingdom', currency: 'GBP' },
      { slug: 'in', iso3: 'IND', name: 'India', currency: 'INR' },
      { slug: 'au', iso3: 'AUS', name: 'Australia', currency: 'AUD' },
    ];
    const items: NormalizedJobInput[] = [];
    for (const c of countryMap) {
      const url = `https://api.adzuna.com/v1/api/jobs/${c.slug}/search/1?app_id=${encodeURIComponent(appId)}&app_key=${encodeURIComponent(appKey)}&results_per_page=25&what=data%20analyst%20software%20engineer`;
      const payload = await fetchJsonWithRetry<{
        results?: Array<{
          id: string;
          title: string;
          company?: { display_name?: string };
          location?: { display_name?: string };
          category?: { label?: string };
          contract_time?: string;
          description?: string;
          salary_min?: number;
          salary_max?: number;
          created?: string;
          redirect_url?: string;
        }>;
      }>(url);
      for (const r of payload.results || []) {
        items.push({
          sourceKey: 'adzuna',
          externalJobId: `${c.slug}-${r.id}`,
          jobTitle: r.title,
          companyName: r.company?.display_name || 'Confidential Employer',
          rawLocation: r.location?.display_name || c.name,
          countryCodeOverride: c.iso3,
          countryNameOverride: c.name,
          rawIndustry: r.category?.label || null,
          rawEmploymentType: r.contract_time || 'Full-Time',
          description: r.description || null,
          salaryMin: r.salary_min ?? null,
          salaryMax: r.salary_max ?? null,
          salaryCurrency: r.salary_min || r.salary_max ? c.currency : null,
          salaryPeriod: r.salary_min || r.salary_max ? 'annual' : null,
          originalSalaryText:
            r.salary_min && r.salary_max ? `${c.currency} ${Math.round(r.salary_min)} - ${Math.round(r.salary_max)} / annual` : null,
          originalJobUrl: r.redirect_url || null,
          sourcePostedAt: r.created || null,
          listingStatus: 'active',
          rawReference: `adzuna:${c.slug}:${r.id}`,
        });
      }
    }
    const stats = persistNormalizedJobs(sourceId, items);
    const res: Omit<SyncResult, 'sourceKey'> = {
      status: 'success',
      recordsReceived: items.length,
      recordsInserted: stats.inserted,
      recordsUpdated: stats.updated,
      recordsRejected: stats.rejected,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'adzuna', ...res };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const res: Omit<SyncResult, 'sourceKey'> = {
      status: 'error',
      recordsReceived: 0,
      recordsInserted: 0,
      recordsUpdated: 0,
      recordsRejected: 0,
      errorMessage: msg,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'adzuna', ...res };
  }
}

// 8. USAJOBS API (Credentialed Optional Connector)
export async function syncUsaJobs(): Promise<SyncResult> {
  const sourceId = getSourceIdByKey('usajobs');
  if (!sourceId) return { sourceKey: 'usajobs', status: 'error', recordsReceived: 0, recordsInserted: 0, recordsUpdated: 0, recordsRejected: 0, errorMessage: 'Source missing' };
  const apiKey = process.env.USAJOBS_API_KEY?.trim();
  const userAgent = process.env.USAJOBS_USER_AGENT?.trim();
  const logId = startSyncLog(sourceId);

  if (!apiKey || !userAgent) {
    const res: Omit<SyncResult, 'sourceKey'> = {
      status: 'skipped',
      recordsReceived: 0,
      recordsInserted: 0,
      recordsUpdated: 0,
      recordsRejected: 0,
      errorMessage: 'USAJOBS_API_KEY and USAJOBS_USER_AGENT are not configured in server environment variables.',
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'usajobs', ...res };
  }

  try {
    const payload = await fetchJsonWithRetry<{
      SearchResult?: {
        SearchResultItems?: Array<{
          MatchedObjectId: string;
          MatchedObjectDescriptor: {
            PositionTitle: string;
            OrganizationName: string;
            PositionLocationDisplay?: string;
            PositionURI?: string;
            PublicationStartDate?: string;
            QualificationSummary?: string;
            PositionRemuneration?: Array<{ MinimumRange?: string; MaximumRange?: string; RateIntervalCode?: string }>;
          };
        }>;
      };
    }>('https://data.usajobs.gov/api/search?Keyword=Data%20Analyst%20OR%20Software&ResultsPerPage=40', {
      'Authorization-Key': apiKey,
      'User-Agent': userAgent,
    });

    const rawItems = payload.SearchResult?.SearchResultItems || [];
    const items: NormalizedJobInput[] = rawItems.map((entry) => {
      const d = entry.MatchedObjectDescriptor;
      const rem = d.PositionRemuneration?.[0];
      const sMin = rem?.MinimumRange ? Number(rem.MinimumRange) : null;
      const sMax = rem?.MaximumRange ? Number(rem.MaximumRange) : null;
      const isHourly = rem?.RateIntervalCode?.toLowerCase().includes('hour');
      return {
        sourceKey: 'usajobs',
        externalJobId: entry.MatchedObjectId,
        jobTitle: d.PositionTitle,
        companyName: d.OrganizationName,
        rawLocation: d.PositionLocationDisplay || 'United States',
        countryCodeOverride: 'USA',
        countryNameOverride: 'United States',
        rawIndustry: 'Government & Public Sector',
        rawEmploymentType: 'Full-Time',
        description: d.QualificationSummary || null,
        salaryMin: sMin,
        salaryMax: sMax,
        salaryCurrency: sMin ? 'USD' : null,
        salaryPeriod: sMin ? (isHourly ? 'hourly' : 'annual') : null,
        originalSalaryText: sMin && sMax ? `USD ${Math.round(sMin)} - ${Math.round(sMax)} / ${isHourly ? 'hourly' : 'annual'}` : null,
        originalJobUrl: d.PositionURI || null,
        sourcePostedAt: d.PublicationStartDate || null,
        listingStatus: 'active',
        rawReference: `usajobs:${entry.MatchedObjectId}`,
      };
    });

    const stats = persistNormalizedJobs(sourceId, items);
    const res: Omit<SyncResult, 'sourceKey'> = {
      status: 'success',
      recordsReceived: items.length,
      recordsInserted: stats.inserted,
      recordsUpdated: stats.updated,
      recordsRejected: stats.rejected,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'usajobs', ...res };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const res: Omit<SyncResult, 'sourceKey'> = {
      status: 'error',
      recordsReceived: 0,
      recordsInserted: 0,
      recordsUpdated: 0,
      recordsRejected: 0,
      errorMessage: msg,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'usajobs', ...res };
  }
}

// 9. Historical CSV Importer (e.g., Bangladesh Career Bridge / BBS research datasets)
function parseCsvLines(csvContent: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < csvContent.length; i++) {
    const ch = csvContent[i];
    if (inQuotes) {
      if (ch === '"') {
        if (csvContent[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && csvContent[i + 1] === '\n') i++;
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((c) => c.length > 0)) rows.push(row);
  }
  return rows;
}

export function importHistoricalCsv(csvText: string, datasetLabel: string): SyncResult {
  const sourceId = getSourceIdByKey('csv_historical');
  if (!sourceId) {
    return {
      sourceKey: 'csv_historical',
      status: 'error',
      recordsReceived: 0,
      recordsInserted: 0,
      recordsUpdated: 0,
      recordsRejected: 0,
      errorMessage: 'Historical dataset source missing.',
    };
  }
  const logId = startSyncLog(sourceId);
  try {
    const parsedRows = parseCsvLines(csvText);
    if (parsedRows.length < 2) {
      throw new Error('CSV must include a header row and at least one data row.');
    }

    const headers = parsedRows[0].map((h) => h.toLowerCase().replace(/[^a-z0-9]+/g, '_'));
    const findIdx = (candidates: string[]) => headers.findIndex((h) => candidates.includes(h));

    const titleIdx = findIdx(['job_title', 'title', 'position', 'role']);
    const companyIdx = findIdx(['company_name', 'company', 'employer', 'organization']);
    const countryIdx = findIdx(['country_code', 'country', 'location', 'city']);
    const cityIdx = findIdx(['city', 'location']);
    const industryIdx = findIdx(['industry', 'sector', 'category']);
    const typeIdx = findIdx(['employment_type', 'job_type', 'type']);
    const remoteIdx = findIdx(['remote_type', 'work_mode', 'remote']);
    const descIdx = findIdx(['description', 'skills', 'requirements', 'job_description']);
    const salMinIdx = findIdx(['salary_min', 'min_salary', 'salary']);
    const salMaxIdx = findIdx(['salary_max', 'max_salary']);
    const curIdx = findIdx(['salary_currency', 'currency']);
    const perIdx = findIdx(['salary_period', 'period']);
    const dateIdx = findIdx(['source_posted_at', 'posted_at', 'posting_date', 'date']);
    const urlIdx = findIdx(['original_job_url', 'url', 'job_url']);

    if (titleIdx === -1) {
      throw new Error('CSV must include a job_title (or title) column.');
    }

    const items: NormalizedJobInput[] = [];
    const safeLabel = datasetLabel.replace(/[^a-zA-Z0-9._ -]/g, '').slice(0, 60) || 'Historical CSV';
    let rejected = 0;

    for (let i = 1; i < parsedRows.length; i++) {
      const r = parsedRows[i];
      const title = r[titleIdx]?.trim();
      if (!title) {
        rejected++;
        continue;
      }
      const company = (companyIdx >= 0 ? r[companyIdx] : '') || 'Disclosed in Historical Dataset';
      const rawLoc = (cityIdx >= 0 ? r[cityIdx] : '') || (countryIdx >= 0 ? r[countryIdx] : '') || 'Bangladesh';
      const rawCountry = countryIdx >= 0 ? r[countryIdx] : rawLoc;
      const geo = normalizeCountry(rawCountry);
      const rawSalMin = salMinIdx >= 0 && r[salMinIdx] ? Number(r[salMinIdx].replace(/[^0-9.]/g, '')) : null;
      const rawSalMax = salMaxIdx >= 0 && r[salMaxIdx] ? Number(r[salMaxIdx].replace(/[^0-9.]/g, '')) : rawSalMin;
      const rawCur = (curIdx >= 0 && r[curIdx] ? r[curIdx].toUpperCase() : geo.country_code === 'BGD' ? 'BDT' : 'USD') || null;
      const rawPerRaw = (perIdx >= 0 ? r[perIdx]?.toLowerCase() : '') || 'monthly';
      let salPeriod: 'annual' | 'monthly' | 'weekly' | 'hourly' = 'monthly';
      if (rawPerRaw.includes('ann') || rawPerRaw.includes('year')) salPeriod = 'annual';
      else if (rawPerRaw.includes('week')) salPeriod = 'weekly';
      else if (rawPerRaw.includes('hour')) salPeriod = 'hourly';

      items.push({
        sourceKey: 'csv_historical',
        externalJobId: `${safeLabel}-row-${i}`,
        jobTitle: title,
        companyName: company,
        rawLocation: rawLoc,
        countryCodeOverride: geo.country_code,
        countryNameOverride: geo.country_name,
        rawIndustry: industryIdx >= 0 ? r[industryIdx] || null : null,
        rawEmploymentType: typeIdx >= 0 ? r[typeIdx] || 'Full-Time' : 'Full-Time',
        isRemoteFlag: remoteIdx >= 0 ? /remote/i.test(r[remoteIdx] || '') : false,
        description: descIdx >= 0 ? r[descIdx] || null : null,
        salaryMin: rawSalMin && Number.isFinite(rawSalMin) ? rawSalMin : null,
        salaryMax: rawSalMax && Number.isFinite(rawSalMax) ? rawSalMax : null,
        salaryCurrency: rawSalMin ? rawCur : null,
        salaryPeriod: rawSalMin ? salPeriod : null,
        originalSalaryText: rawSalMin && rawCur ? `${rawCur} ${rawSalMin}${rawSalMax && rawSalMax !== rawSalMin ? ` - ${rawSalMax}` : ''} / ${salPeriod}` : null,
        originalJobUrl: urlIdx >= 0 ? r[urlIdx] || null : null,
        sourcePostedAt: dateIdx >= 0 ? r[dateIdx] || null : null,
        listingStatus: 'historical',
        rawReference: `csv:${safeLabel}:row:${i}`,
      });
    }

    const stats = persistNormalizedJobs(sourceId, items);
    const res: Omit<SyncResult, 'sourceKey'> = {
      status: 'success',
      recordsReceived: parsedRows.length - 1,
      recordsInserted: stats.inserted,
      recordsUpdated: stats.updated,
      recordsRejected: stats.rejected + rejected,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'csv_historical', ...res };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const res: Omit<SyncResult, 'sourceKey'> = {
      status: 'error',
      recordsReceived: 0,
      recordsInserted: 0,
      recordsUpdated: 0,
      recordsRejected: 0,
      errorMessage: msg,
    };
    finishSyncLog(logId, sourceId, res);
    return { sourceKey: 'csv_historical', ...res };
  }
}

let isSyncInProgress = false;
let autoSyncEnabled = process.env.ENABLE_AUTO_SYNC !== 'false';
const rawInterval = Number(process.env.AUTO_SYNC_INTERVAL_MINUTES || 360);
const autoSyncIntervalMinutes = Number.isFinite(rawInterval) ? Math.max(30, Math.min(1440, Math.round(rawInterval))) : 360;
let lastAutoSyncAt: string | null = null;
let nextScheduledSyncAt: string | null = null;
let autoSyncTimer: ReturnType<typeof setInterval> | null = null;

const FREE_SYNC_KEYS = [
  'frankfurter',
  'worldbank',
  'bls',
  'eurostat',
  'jobicy',
  'remotive',
  'arbeitnow',
  'greenhouse',
  'smartrecruiters',
  'himalayas',
  'remoteok',
  'workingnomads',
  'lever',
  'weworkremotely',
  'ashby',
  'bdjobs',
] as const;

export async function runSyncByKey(sourceKey: string): Promise<SyncResult[]> {
  if (sourceKey === 'all') {
    if (isSyncInProgress) {
      return [
        {
          sourceKey: 'all',
          status: 'skipped',
          recordsReceived: 0,
          recordsInserted: 0,
          recordsUpdated: 0,
          recordsRejected: 0,
          errorMessage: 'A synchronization run is already in progress.',
        },
      ];
    }
    isSyncInProgress = true;
    try {
      const tasks: Array<Promise<SyncResult>> = [
        syncExchangeRates(),
        syncWorldBankIndicators(),
        syncBlsIndicators(),
        syncEurostatIndicators(),
        syncJobicy(),
        syncRemotive(),
        syncArbeitnow(),
        syncGreenhouseBoards(),
        syncSmartRecruiters(),
        syncHimalayas(),
        syncRemoteOk(),
        syncWorkingNomads(),
        syncLeverBoards(),
        syncWeWorkRemotely(),
        syncAshbyBoards(),
        syncBdjobs(),
      ];
      // Only run optional credentialed APIs when their credentials exist in env
      if (process.env.ADZUNA_APP_ID?.trim() && process.env.ADZUNA_APP_KEY?.trim()) {
        tasks.push(syncAdzuna());
      }
      if (process.env.USAJOBS_API_KEY?.trim() && process.env.USAJOBS_USER_AGENT?.trim()) {
        tasks.push(syncUsaJobs());
      }
      const results = await Promise.all(tasks);
      lastAutoSyncAt = new Date().toISOString();
      if (autoSyncEnabled) {
        nextScheduledSyncAt = new Date(Date.now() + autoSyncIntervalMinutes * 60_000).toISOString();
      }
      return results;
    } finally {
      isSyncInProgress = false;
    }
  }

  switch (sourceKey) {
    case 'frankfurter':
      return [await syncExchangeRates()];
    case 'worldbank':
      return [await syncWorldBankIndicators()];
    case 'bls':
      return [await syncBlsIndicators()];
    case 'eurostat':
      return [await syncEurostatIndicators()];
    case 'jobicy':
      return [await syncJobicy()];
    case 'remotive':
      return [await syncRemotive()];
    case 'arbeitnow':
      return [await syncArbeitnow()];
    case 'greenhouse':
      return [await syncGreenhouseBoards()];
    case 'smartrecruiters':
      return [await syncSmartRecruiters()];
    case 'himalayas':
      return [await syncHimalayas()];
    case 'remoteok':
      return [await syncRemoteOk()];
    case 'workingnomads':
      return [await syncWorkingNomads()];
    case 'lever':
      return [await syncLeverBoards()];
    case 'weworkremotely':
      return [await syncWeWorkRemotely()];
    case 'ashby':
      return [await syncAshbyBoards()];
    case 'bdjobs':
      return [await syncBdjobs()];
    case 'adzuna':
      return [await syncAdzuna()];
    case 'usajobs':
      return [await syncUsaJobs()];
    default:
      return [
        {
          sourceKey,
          status: 'error',
          recordsReceived: 0,
          recordsInserted: 0,
          recordsUpdated: 0,
          recordsRejected: 0,
          errorMessage: `Unknown source key: ${sourceKey}`,
        },
      ];
  }
}

export async function syncMissingFreeSources(): Promise<SyncResult[]> {
  const unsynced = db
    .prepare(
      `SELECT source_key FROM data_sources WHERE enabled = 1 AND last_sync_at IS NULL AND source_key IN (${FREE_SYNC_KEYS.map(() => '?').join(',')})`
    )
    .all(...FREE_SYNC_KEYS) as Array<{ source_key: string }>;

  // Refresh World Bank whenever expanded 16 indicators aren't loaded yet
  const wbCount = (
    db.prepare("SELECT COUNT(DISTINCT indicator_code) AS c FROM labor_indicators WHERE indicator_code NOT LIKE 'BLS.%' AND indicator_code NOT LIKE 'EUROSTAT.%'").get() as { c: number }
  ).c;

  // Refresh SmartRecruiters if any SmartRecruiters Bangladesh posting has a truncated/short description (< 160 chars)
  const shortBdCount = (
    db
      .prepare(
        "SELECT COUNT(*) AS c FROM jobs WHERE country_code = 'BGD' AND source_id = (SELECT id FROM data_sources WHERE source_key = 'smartrecruiters') AND LENGTH(COALESCE(description, '')) < 160"
      )
      .get() as { c: number }
  ).c;

  // Also check if latest sync across free sources is stale beyond AUTO_SYNC_INTERVAL_MINUTES
  const latestSyncRow = db
    .prepare(`SELECT MAX(last_sync_at) AS latest FROM data_sources WHERE source_key IN (${FREE_SYNC_KEYS.map(() => '?').join(',')})`)
    .get(...FREE_SYNC_KEYS) as { latest: string | null };

  const isStale =
    !latestSyncRow.latest ||
    Date.now() - new Date(latestSyncRow.latest).getTime() >= autoSyncIntervalMinutes * 60_000;

  if (isStale) {
    return runSyncByKey('all');
  }

  const keysToRun = new Set(unsynced.map((r) => r.source_key));
  if (wbCount < WORLD_BANK_INDICATORS.length) keysToRun.add('worldbank');
  if (shortBdCount > 0) keysToRun.add('smartrecruiters');

  if (keysToRun.size === 0 || isSyncInProgress) return [];
  isSyncInProgress = true;
  try {
    const settled = await Promise.all([...keysToRun].map((k) => runSyncByKey(k)));
    lastAutoSyncAt = new Date().toISOString();
    return settled.flat();
  } finally {
    isSyncInProgress = false;
  }
}

export function startAutoSyncScheduler(): void {
  if (!autoSyncEnabled || autoSyncTimer) return;
  const intervalMs = autoSyncIntervalMinutes * 60_000;
  nextScheduledSyncAt = new Date(Date.now() + intervalMs).toISOString();
  autoSyncTimer = setInterval(() => {
    if (isSyncInProgress) return;
    console.log(`[Auto-Sync] Running scheduled live refresh of all ${FREE_SYNC_KEYS.length} free real-world APIs...`);
    void runSyncByKey('all')
      .then((results) => {
        const ok = results.filter((r) => r.status === 'success' || r.status === 'partial').length;
        const added = results.reduce((acc, r) => acc + r.recordsInserted, 0);
        const upd = results.reduce((acc, r) => acc + r.recordsUpdated, 0);
        console.log(`[Auto-Sync] Completed: ${ok}/${results.length} sources healthy (+${added} inserted, ${upd} updated).`);
      })
      .catch((err) => {
        console.error('[Auto-Sync] Scheduled refresh failed:', err);
      });
  }, intervalMs);
  autoSyncTimer.unref();
}

export function getAutoSyncScheduleInfo() {
  const latestSyncRow = db
    .prepare(`SELECT MAX(last_sync_at) AS latest FROM data_sources WHERE enabled = 1 AND status = 'connected'`)
    .get() as { latest: string | null };
  return {
    enabled: autoSyncEnabled,
    intervalMinutes: autoSyncIntervalMinutes,
    lastSyncAt: lastAutoSyncAt || latestSyncRow.latest || null,
    nextScheduledSyncAt,
    activeFreeSourcesCount: FREE_SYNC_KEYS.length + 1, // +1 for live European Commission ESCO on-demand API
  };
}

export function getIsSyncInProgress(): boolean {
  return isSyncInProgress;
}
