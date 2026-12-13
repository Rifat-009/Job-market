import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { db, initializeDatabase } from '../server/db.ts';
import { getAutoSyncScheduleInfo, runSyncByKey } from '../server/services/connectors.ts';
import { getFilterOptions, getSourcesAndSyncStatus } from '../server/services/analytics.ts';

async function main() {
  initializeDatabase();

  const shouldForceSync = process.argv.includes('--sync');
  const existingCounts = db
    .prepare('SELECT (SELECT COUNT(*) FROM jobs) AS jobs, (SELECT COUNT(*) FROM labor_indicators) AS indicators')
    .get() as { jobs: number; indicators: number };

  if (shouldForceSync || existingCounts.jobs < 100 || existingCounts.indicators < 100) {
    console.log('[Snapshot] Syncing all 17 live free public data sources...');
    const results = await runSyncByKey('all');
    const ok = results.filter((r) => r.status === 'success' || r.status === 'partial').length;
    console.log(`[Snapshot] Sync complete: ${ok}/${results.length} sources healthy.`);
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

  const normalizedJobs = jobs.map((j) => ({
    ...j,
    skills: skillsByJob.get(Number(j.id)) || [],
  }));

  const laborIndicators = db
    .prepare(`
      SELECT li.country_code, COALESCE(c.country_name, li.country_code) AS country_name,
             li.indicator_code, li.indicator_name, li.year, li.value, li.unit, li.updated_at
      FROM labor_indicators li
      LEFT JOIN countries c ON c.country_code = li.country_code
      ORDER BY li.indicator_code, li.country_code, li.year ASC
    `)
    .all();

  const exchangeRates = db
    .prepare('SELECT target_currency, rate, rate_date, source_name FROM exchange_rates ORDER BY target_currency ASC')
    .all();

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

  const outDir = path.resolve(process.cwd(), 'public', 'data');
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, 'static-snapshot.json');
  fs.writeFileSync(outFile, JSON.stringify(snapshot));
  const sizeKb = Math.round(fs.statSync(outFile).size / 1024);
  console.log(
    `[Snapshot] Wrote ${normalizedJobs.length} real jobs and ${laborIndicators.length} official labor observations to ${outFile} (${sizeKb} KB).`
  );
}

main().catch((err) => {
  console.error('[Snapshot] Failed:', err);
  process.exit(1);
});
