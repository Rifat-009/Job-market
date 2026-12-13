import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { db, initializeDatabase } from '../server/db.ts';
import { getAutoSyncScheduleInfo, runSyncByKey } from '../server/services/connectors.ts';
import { getFilterOptions, getSourcesAndSyncStatus } from '../server/services/analytics.ts';

interface ExistingSnapshot {
  generatedAt?: string;
  autoSync?: unknown;
  filterOptions?: {
    countries?: Array<{ country_code: string; country_name: string }>;
    [key: string]: unknown;
  };
  sourcesStatus?: unknown;
  exchangeRates?: Array<{
    target_currency: string;
    rate: number;
    rate_date: string;
    source_name: string;
  }>;
  skillCatalog?: Record<string, { category: 'Technical' | 'Soft'; taxonomy_source: string }>;
  jobs?: Array<Record<string, unknown>>;
  laborIndicators?: Array<Record<string, unknown>>;
}

function readExistingSnapshot(outFile: string): ExistingSnapshot | null {
  try {
    if (!fs.existsSync(outFile)) return null;
    const raw = fs.readFileSync(outFile, 'utf8');
    return JSON.parse(raw) as ExistingSnapshot;
  } catch {
    return null;
  }
}

async function runSyncWithTimeout(timeoutMs: number) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const syncPromise = runSyncByKey('all');
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`Sync exceeded ${Math.round(timeoutMs / 1000)}s timeout`)), timeoutMs);
    });
    return await Promise.race([syncPromise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function main() {
  const outDir = path.resolve(process.cwd(), 'public', 'data');
  const outFile = path.join(outDir, 'static-snapshot.json');
  const existingSnapshot = readExistingSnapshot(outFile);

  initializeDatabase();

  const shouldForceSync = process.argv.includes('--sync');
  const existingCounts = db
    .prepare('SELECT (SELECT COUNT(*) FROM jobs) AS jobs, (SELECT COUNT(*) FROM labor_indicators) AS indicators')
    .get() as { jobs: number; indicators: number };

  if (shouldForceSync || existingCounts.jobs < 100 || existingCounts.indicators < 100) {
    console.log('[Snapshot] Syncing all 17 live free public data sources...');
    try {
      const results = await runSyncWithTimeout(180_000);
      const ok = results.filter((r) => r.status === 'success' || r.status === 'partial').length;
      console.log(`[Snapshot] Sync complete: ${ok}/${results.length} sources healthy.`);
    } catch (err) {
      console.warn('[Snapshot] Live sync encountered an error:', err instanceof Error ? err.message : err);
    }
  }

  const jobs = db
    .prepare(`
      SELECT j.id, j.job_title, j.company_name, j.country_code, j.country_name,
             j.city, j.location, j.industry, j.occupation, j.employment_type,
             j.experience_level, j.remote_type, SUBSTR(COALESCE(j.description, ''), 1, 900) AS description,
             j.salary_min, j.salary_max, j.salary_currency, j.salary_period,
             j.original_salary_text, j.original_job_url, j.source_posted_at,
             j.collected_at, j.last_verified_at, j.listing_status, j.raw_record_reference,
             ds.source_key, ds.source_name, ds.attribution, ds.documentation_url
      FROM jobs j
      JOIN data_sources ds ON ds.id = j.source_id
      ORDER BY COALESCE(j.source_posted_at, j.collected_at) DESC, j.id DESC
    `)
    .all() as Array<Record<string, unknown>>;

  const jobSkillRows = db
    .prepare(`
      SELECT js.job_id, s.skill_name, s.skill_category AS category, s.taxonomy_source, js.extraction_method
      FROM job_skills js
      JOIN skills s ON s.id = js.skill_id
    `)
    .all() as Array<{
      job_id: number;
      skill_name: string;
      category: 'Technical' | 'Soft';
      taxonomy_source: string;
      extraction_method: string;
    }>;

  const skillsByJob = new Map<number, string[]>();
  const skillCatalog = new Map<string, { category: 'Technical' | 'Soft'; taxonomy_source: string }>();
  for (const row of jobSkillRows) {
    if (!skillsByJob.has(row.job_id)) skillsByJob.set(row.job_id, []);
    skillsByJob.get(row.job_id)!.push(row.skill_name);
    skillCatalog.set(row.skill_name, { category: row.category, taxonomy_source: row.taxonomy_source });
  }

  let normalizedJobs: Array<Record<string, unknown>> = jobs.map((j) => ({
    ...j,
    skills: skillsByJob.get(Number(j.id)) || [],
  }));

  let laborIndicators = db
    .prepare(`
      SELECT li.country_code, COALESCE(c.country_name, li.country_code) AS country_name,
             li.indicator_code, li.indicator_name, li.year, li.value, li.unit, li.updated_at
      FROM labor_indicators li
      LEFT JOIN countries c ON c.country_code = li.country_code
      ORDER BY li.indicator_code, li.country_code, li.year ASC
    `)
    .all() as Array<Record<string, unknown>>;

  let exchangeRates = db
    .prepare('SELECT target_currency, rate, rate_date, source_name FROM exchange_rates ORDER BY target_currency ASC')
    .all() as Array<{
      target_currency: string;
      rate: number;
      rate_date: string;
      source_name: string;
    }>;

  // Safeguard: If a CI sync produced almost no data due to transient external outages, keep the last verified snapshot
  const prevJobs = existingSnapshot?.jobs || [];
  const prevIndicators = existingSnapshot?.laborIndicators || [];
  if (normalizedJobs.length < 150 && prevJobs.length >= 150) {
    console.warn(
      `[Snapshot] Fresh sync returned only ${normalizedJobs.length} jobs; preserving committed verified snapshot (${prevJobs.length} jobs, ${prevIndicators.length} indicators).`
    );
    process.exit(0);
  }

  if (laborIndicators.length < 100 && prevIndicators.length >= 100) {
    console.warn(
      `[Snapshot] Fresh sync returned only ${laborIndicators.length} labor observations; carrying forward ${prevIndicators.length} verified official observations.`
    );
    laborIndicators = prevIndicators;
  }

  // Safeguard: If BDJobs/Bangladesh endpoints are blocked from CI datacenter IPs, preserve verified Bangladesh jobs
  const freshBgdCount = normalizedJobs.filter((j) => j.country_code === 'BGD').length;
  const prevBgdJobs = prevJobs.filter((j) => j.country_code === 'BGD');
  if (freshBgdCount < 20 && prevBgdJobs.length >= 20) {
    console.warn(
      `[Snapshot] Fresh CI sync returned ${freshBgdCount} Bangladesh jobs; carrying forward ${prevBgdJobs.length} verified Bangladesh jobs from existing snapshot.`
    );
    const maxId = normalizedJobs.reduce((acc, j) => Math.max(acc, Number(j.id) || 0), 0);
    const nonBgd = normalizedJobs.filter((j) => j.country_code !== 'BGD');
    const carriedBgd = prevBgdJobs.map((j, idx) => ({
      ...j,
      id: maxId + idx + 1,
    }));
    normalizedJobs = [...carriedBgd, ...nonBgd];
    if (existingSnapshot?.skillCatalog) {
      for (const [sk, meta] of Object.entries(existingSnapshot.skillCatalog)) {
        if (!skillCatalog.has(sk)) skillCatalog.set(sk, meta);
      }
    }
  }

  // Ensure BDT exchange rate is preserved if a CI runner couldn't reach FX fallback
  const hasBdtRate = exchangeRates.some((r) => r.target_currency.toUpperCase() === 'BDT');
  if (!hasBdtRate && existingSnapshot?.exchangeRates?.length) {
    const prevBdt = existingSnapshot.exchangeRates.find((r) => r.target_currency.toUpperCase() === 'BDT');
    if (prevBdt) exchangeRates = [...exchangeRates, prevBdt];
  }

  const filterOptions = getFilterOptions();
  const sourcesStatus = getSourcesAndSyncStatus();
  const autoSync = getAutoSyncScheduleInfo();

  const snapshot = {
    generatedAt: new Date().toISOString(),
    mode: 'static-snapshot',
    autoSync,
    filterOptions,
    sourcesStatus,
    exchangeRates,
    skillCatalog: Object.fromEntries(skillCatalog.entries()),
    jobs: normalizedJobs,
    laborIndicators,
  };

  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(snapshot));
  const sizeKb = Math.round(fs.statSync(outFile).size / 1024);
  const finalBgdCount = normalizedJobs.filter((j) => j.country_code === 'BGD').length;
  console.log(
    `[Snapshot] Wrote ${normalizedJobs.length} real jobs (${finalBgdCount} Bangladesh) and ${laborIndicators.length} official labor observations to ${outFile} (${sizeKb} KB).`
  );
  process.exit(0);
}

main().catch((err) => {
  console.error('[Snapshot] Failed:', err);
  process.exit(1);
});
