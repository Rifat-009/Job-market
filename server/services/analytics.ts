import { db } from '../db.ts';
import {
  CAREER_ONET_BASELINES,
  calculateMedian,
  calculatePercentile,
  calculateSkillCoverage,
  convertToAnnualUSD,
  sanitizeCsvCell,
} from '../lib/normalization.ts';

export interface JobFilterParams {
  search?: string;
  country?: string;
  industry?: string;
  occupation?: string;
  employmentType?: string;
  experienceLevel?: string;
  remoteType?: string;
  source?: string;
  listingStatus?: string;
  skill?: string;
  dateFrom?: string;
  dateTo?: string;
}

function buildJobWhereClause(filters: JobFilterParams, tableAlias = 'j'): { sql: string; params: unknown[] } {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (filters.country && filters.country !== 'ALL') {
    if (filters.country === 'BGD_REMOTE') {
      conditions.push(`${tableAlias}.country_code IN ('BGD', 'WLD')`);
    } else {
      conditions.push(`${tableAlias}.country_code = ?`);
      params.push(filters.country);
    }
  }
  if (filters.industry && filters.industry !== 'ALL') {
    conditions.push(`${tableAlias}.industry = ?`);
    params.push(filters.industry);
  }
  if (filters.occupation && filters.occupation !== 'ALL') {
    conditions.push(`${tableAlias}.occupation = ?`);
    params.push(filters.occupation);
  }
  if (filters.employmentType && filters.employmentType !== 'ALL') {
    conditions.push(`${tableAlias}.employment_type = ?`);
    params.push(filters.employmentType);
  }
  if (filters.experienceLevel && filters.experienceLevel !== 'ALL') {
    conditions.push(`${tableAlias}.experience_level = ?`);
    params.push(filters.experienceLevel);
  }
  if (filters.remoteType && filters.remoteType !== 'ALL') {
    conditions.push(`${tableAlias}.remote_type = ?`);
    params.push(filters.remoteType);
  }
  if (filters.listingStatus && filters.listingStatus !== 'ALL') {
    conditions.push(`${tableAlias}.listing_status = ?`);
    params.push(filters.listingStatus);
  }
  if (filters.source && filters.source !== 'ALL') {
    conditions.push(`EXISTS (SELECT 1 FROM data_sources ds WHERE ds.id = ${tableAlias}.source_id AND ds.source_key = ?)`);
    params.push(filters.source);
  }
  if (filters.skill && filters.skill !== 'ALL') {
    conditions.push(`EXISTS (
      SELECT 1 FROM job_skills js
      JOIN skills s ON s.id = js.skill_id
      WHERE js.job_id = ${tableAlias}.id AND s.skill_name = ?
    )`);
    params.push(filters.skill);
  }
  if (filters.dateFrom) {
    conditions.push(`COALESCE(${tableAlias}.source_posted_at, ${tableAlias}.collected_at) >= ?`);
    params.push(filters.dateFrom);
  }
  if (filters.dateTo) {
    conditions.push(`COALESCE(${tableAlias}.source_posted_at, ${tableAlias}.collected_at) <= ?`);
    params.push(`${filters.dateTo}T23:59:59.999Z`);
  }
  if (filters.search && filters.search.trim().length > 0) {
    const pattern = `%${filters.search.trim().toLowerCase()}%`;
    conditions.push(`(
      LOWER(${tableAlias}.job_title) LIKE ?
      OR LOWER(${tableAlias}.company_name) LIKE ?
      OR LOWER(COALESCE(${tableAlias}.location, '')) LIKE ?
      OR EXISTS (
        SELECT 1 FROM job_skills js
        JOIN skills s ON s.id = js.skill_id
        WHERE js.job_id = ${tableAlias}.id AND LOWER(s.skill_name) LIKE ?
      )
    )`);
    params.push(pattern, pattern, pattern, pattern);
  }

  return {
    sql: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '',
    params,
  };
}

export function getExchangeRatesMap(): {
  ratesFromUsd: Record<string, number>;
  meta: Array<{ target_currency: string; rate: number; rate_date: string; source_name: string }>;
  primaryDate: string | null;
  primarySource: string;
} {
  const rows = db
    .prepare('SELECT target_currency, rate, rate_date, source_name FROM exchange_rates ORDER BY target_currency ASC')
    .all() as Array<{ target_currency: string; rate: number; rate_date: string; source_name: string }>;
  const ratesFromUsd: Record<string, number> = { USD: 1 };
  for (const r of rows) {
    ratesFromUsd[r.target_currency] = r.rate;
  }
  const ecbRow = rows.find((r) => r.source_name.includes('Frankfurter'));
  return {
    ratesFromUsd,
    meta: rows,
    primaryDate: ecbRow?.rate_date || rows[0]?.rate_date || null,
    primarySource: ecbRow?.source_name || 'European Central Bank (Frankfurter)',
  };
}

export function getFilterOptions() {
  const countries = db
    .prepare(`
      SELECT c.country_code, c.country_name, c.region,
        (SELECT COUNT(*) FROM jobs j WHERE j.country_code = c.country_code) AS job_count,
        (SELECT COUNT(*) FROM labor_indicators li WHERE li.country_code = c.country_code) AS indicator_count
      FROM countries c
      ORDER BY job_count DESC, c.country_name ASC
    `)
    .all();

  const industries = db
    .prepare('SELECT industry AS name, COUNT(*) AS count FROM jobs GROUP BY industry ORDER BY count DESC')
    .all();

  const occupations = db
    .prepare('SELECT occupation AS name, COUNT(*) AS count FROM jobs GROUP BY occupation ORDER BY count DESC')
    .all();

  const skills = db
    .prepare(`
      SELECT s.skill_name AS name, s.skill_category AS category, COUNT(js.job_id) AS count
      FROM skills s
      LEFT JOIN job_skills js ON js.skill_id = s.id
      GROUP BY s.id
      ORDER BY count DESC, s.skill_name ASC
    `)
    .all();

  const sources = db
    .prepare('SELECT source_key, source_name, source_type, status, last_sync_at FROM data_sources ORDER BY id ASC')
    .all();

  return { countries, industries, occupations, skills, sources };
}

export function getOverviewAnalytics(filters: JobFilterParams) {
  const where = buildJobWhereClause(filters, 'j');

  const summary = db
    .prepare(`
      SELECT
        COUNT(*) AS total_jobs,
        COUNT(DISTINCT j.country_code) AS countries_covered,
        COUNT(DISTINCT j.industry) AS industries_covered,
        SUM(CASE WHEN j.listing_status = 'active' THEN 1 ELSE 0 END) AS active_jobs,
        SUM(CASE WHEN j.listing_status = 'historical' THEN 1 ELSE 0 END) AS historical_jobs,
        SUM(CASE WHEN j.salary_min IS NOT NULL AND j.salary_currency IS NOT NULL THEN 1 ELSE 0 END) AS jobs_with_salary,
        MAX(j.collected_at) AS latest_job_update
      FROM jobs j
      ${where.sql}
    `)
    .get(...where.params) as {
      total_jobs: number;
      countries_covered: number;
      industries_covered: number;
      active_jobs: number;
      historical_jobs: number;
      jobs_with_salary: number;
      latest_job_update: string | null;
    };

  const uniqueSkillsRow = db
    .prepare(`
      SELECT COUNT(DISTINCT js.skill_id) AS unique_skills
      FROM job_skills js
      JOIN jobs j ON j.id = js.job_id
      ${where.sql}
    `)
    .get(...where.params) as { unique_skills: number };

  const topSkills = db
    .prepare(`
      SELECT s.skill_name AS name, s.skill_category AS category, COUNT(DISTINCT js.job_id) AS count
      FROM job_skills js
      JOIN skills s ON s.id = js.skill_id
      JOIN jobs j ON j.id = js.job_id
      ${where.sql}
      GROUP BY s.id
      ORDER BY count DESC
      LIMIT 12
    `)
    .all(...where.params) as Array<{ name: string; category: string; count: number }>;

  const jobsByCountry = db
    .prepare(`
      SELECT j.country_code, j.country_name, COUNT(*) AS count
      FROM jobs j
      ${where.sql}
      GROUP BY j.country_code, j.country_name
      ORDER BY count DESC
      LIMIT 10
    `)
    .all(...where.params);

  const jobsByIndustry = db
    .prepare(`
      SELECT j.industry AS name, COUNT(*) AS count
      FROM jobs j
      ${where.sql}
      GROUP BY j.industry
      ORDER BY count DESC
      LIMIT 8
    `)
    .all(...where.params);

  const postingTrend = db
    .prepare(`
      SELECT SUBSTR(COALESCE(j.source_posted_at, j.collected_at), 1, 10) AS date, COUNT(*) AS count
      FROM jobs j
      ${where.sql}
      GROUP BY date
      ORDER BY date DESC
      LIMIT 21
    `)
    .all(...where.params)
    .reverse();

  const recentJobs = db
    .prepare(`
      SELECT j.id, j.job_title, j.company_name, j.country_code, j.country_name,
             j.location, j.industry, j.remote_type, j.employment_type,
             j.original_salary_text, j.source_posted_at, j.collected_at,
             j.listing_status, j.original_job_url, ds.source_name
      FROM jobs j
      JOIN data_sources ds ON ds.id = j.source_id
      ${where.sql}
      ORDER BY COALESCE(j.source_posted_at, j.collected_at) DESC
      LIMIT 8
    `)
    .all(...where.params);

  const laborCountryCode =
    filters.country && filters.country !== 'ALL'
      ? filters.country === 'BGD_REMOTE'
        ? 'BGD'
        : filters.country
      : null;

  const laborCoverage = (
    laborCountryCode
      ? db
          .prepare(
            'SELECT COUNT(DISTINCT country_code) AS countries, COUNT(*) AS observations, MAX(updated_at) AS latest_update FROM labor_indicators WHERE country_code = ?'
          )
          .get(laborCountryCode)
      : db
          .prepare(
            'SELECT COUNT(DISTINCT country_code) AS countries, COUNT(*) AS observations, MAX(updated_at) AS latest_update FROM labor_indicators'
          )
          .get()
  ) as { countries: number; observations: number; latest_update: string | null };

  const sourceHealth = db
    .prepare(`
      SELECT source_key, source_name, source_type, status, last_sync_at
      FROM data_sources
      ORDER BY id ASC
    `)
    .all();

  return {
    kpis: {
      totalJobs: summary.total_jobs || 0,
      activeJobs: summary.active_jobs || 0,
      historicalJobs: summary.historical_jobs || 0,
      jobsWithSalary: summary.jobs_with_salary || 0,
      countriesCovered: Math.max(summary.countries_covered || 0, laborCoverage.countries || 0),
      jobCountriesCovered: summary.countries_covered || 0,
      laborCountriesCovered: laborCoverage.countries || 0,
      industriesCovered: summary.industries_covered || 0,
      uniqueSkillsIdentified: uniqueSkillsRow.unique_skills || 0,
      topSkill: topSkills[0] ? { name: topSkills[0].name, count: topSkills[0].count, sharePct: summary.total_jobs ? Number(((topSkills[0].count / summary.total_jobs) * 100).toFixed(1)) : 0 } : null,
      latestUpdate: summary.latest_job_update || laborCoverage.latest_update || null,
      laborObservations: laborCoverage.observations || 0,
    },
    jobsByCountry,
    jobsByIndustry,
    topSkills: topSkills.map((s) => ({
      ...s,
      sharePct: summary.total_jobs > 0 ? Number(((s.count / summary.total_jobs) * 100).toFixed(1)) : 0,
    })),
    postingTrend,
    recentJobs,
    sourceHealth,
  };
}

export function getGlobalMarketAnalytics(filters: JobFilterParams) {
  const where = buildJobWhereClause(filters, 'j');

  const totalRow = db.prepare(`SELECT COUNT(*) AS total FROM jobs j ${where.sql}`).get(...where.params) as { total: number };
  const total = totalRow.total || 0;

  const byCountry = db
    .prepare(`
      SELECT j.country_code, j.country_name, COUNT(*) AS count,
             SUM(CASE WHEN j.remote_type = 'Remote' THEN 1 ELSE 0 END) AS remote_count
      FROM jobs j
      ${where.sql}
      GROUP BY j.country_code, j.country_name
      ORDER BY count DESC
      LIMIT 12
    `)
    .all(...where.params);

  const byIndustry = db
    .prepare(`
      SELECT j.industry AS name, COUNT(*) AS count
      FROM jobs j
      ${where.sql}
      GROUP BY j.industry
      ORDER BY count DESC
      LIMIT 10
    `)
    .all(...where.params);

  const byOccupation = db
    .prepare(`
      SELECT j.occupation AS name, COUNT(*) AS count
      FROM jobs j
      ${where.sql}
      GROUP BY j.occupation
      ORDER BY count DESC
      LIMIT 12
    `)
    .all(...where.params);

  const byRemoteType = db
    .prepare(`
      SELECT j.remote_type AS name, COUNT(*) AS count
      FROM jobs j
      ${where.sql}
      GROUP BY j.remote_type
      ORDER BY count DESC
    `)
    .all(...where.params);

  const byEmploymentType = db
    .prepare(`
      SELECT j.employment_type AS name, COUNT(*) AS count
      FROM jobs j
      ${where.sql}
      GROUP BY j.employment_type
      ORDER BY count DESC
    `)
    .all(...where.params);

  const byExperienceLevel = db
    .prepare(`
      SELECT j.experience_level AS name, COUNT(*) AS count
      FROM jobs j
      ${where.sql}
      GROUP BY j.experience_level
      ORDER BY count DESC
    `)
    .all(...where.params);

  const overTime = db
    .prepare(`
      SELECT SUBSTR(COALESCE(j.source_posted_at, j.collected_at), 1, 10) AS date, COUNT(*) AS count
      FROM jobs j
      ${where.sql}
      GROUP BY date
      ORDER BY date ASC
      LIMIT 45
    `)
    .all(...where.params);

  const topTitles = db
    .prepare(`
      SELECT j.job_title AS title, COUNT(*) AS count, COUNT(DISTINCT j.country_code) AS countries
      FROM jobs j
      ${where.sql}
      GROUP BY LOWER(j.job_title)
      ORDER BY count DESC
      LIMIT 15
    `)
    .all(...where.params);

  return {
    sampleSize: total,
    byCountry,
    byIndustry,
    byOccupation,
    byRemoteType,
    byEmploymentType,
    byExperienceLevel,
    overTime,
    topTitles,
  };
}

export function getCountryComparisonAnalytics(countryCodes: string[]) {
  const validCodes = countryCodes.length > 0 ? countryCodes : ['BGD', 'USA', 'GBR', 'DEU', 'IND'];
  const placeholders = validCodes.map(() => '?').join(',');
  const { ratesFromUsd, primaryDate, primarySource } = getExchangeRatesMap();

  const countryMeta = db
    .prepare(`SELECT country_code, country_name, region FROM countries WHERE country_code IN (${placeholders})`)
    .all(...validCodes) as Array<{ country_code: string; country_name: string; region: string }>;

  // Official labor statistics (World Bank) — strictly separated from job ads
  const latestLaborRows = db
    .prepare(`
      SELECT li.country_code, li.indicator_code, li.indicator_name, li.year, li.value, li.unit
      FROM labor_indicators li
      INNER JOIN (
        SELECT country_code, indicator_code, MAX(year) AS max_year
        FROM labor_indicators
        WHERE country_code IN (${placeholders})
        GROUP BY country_code, indicator_code
      ) latest
      ON li.country_code = latest.country_code
      AND li.indicator_code = latest.indicator_code
      AND li.year = latest.max_year
    `)
    .all(...validCodes) as Array<{
      country_code: string;
      indicator_code: string;
      indicator_name: string;
      year: number;
      value: number;
      unit: string;
    }>;

  const historicalUnemployment = db
    .prepare(`
      SELECT year, country_code, value
      FROM labor_indicators
      WHERE indicator_code = 'SL.UEM.TOTL.ZS' AND country_code IN (${placeholders})
      ORDER BY year ASC
    `)
    .all(...validCodes) as Array<{ year: number; country_code: string; value: number }>;

  // Job advertisement metrics per country
  const comparison = countryMeta.map((c) => {
    const laborMap: Record<string, { value: number; year: number; unit: string }> = {};
    for (const row of latestLaborRows.filter((r) => r.country_code === c.country_code)) {
      laborMap[row.indicator_code] = { value: row.value, year: row.year, unit: row.unit };
    }

    const jobStats = db
      .prepare(`
        SELECT
          COUNT(*) AS total_ads,
          SUM(CASE WHEN remote_type = 'Remote' THEN 1 ELSE 0 END) AS remote_ads,
          SUM(CASE WHEN listing_status = 'active' THEN 1 ELSE 0 END) AS active_ads,
          SUM(CASE WHEN listing_status = 'historical' THEN 1 ELSE 0 END) AS historical_ads
        FROM jobs
        WHERE country_code = ?
      `)
      .get(c.country_code) as { total_ads: number; remote_ads: number; active_ads: number; historical_ads: number };

    const topSkills = db
      .prepare(`
        SELECT s.skill_name AS name, COUNT(DISTINCT js.job_id) AS count
        FROM job_skills js
        JOIN skills s ON s.id = js.skill_id
        JOIN jobs j ON j.id = js.job_id
        WHERE j.country_code = ?
        GROUP BY s.id
        ORDER BY count DESC
        LIMIT 5
      `)
      .all(c.country_code) as Array<{ name: string; count: number }>;

    const topOccupations = db
      .prepare(`
        SELECT occupation AS name, COUNT(*) AS count
        FROM jobs
        WHERE country_code = ?
        GROUP BY occupation
        ORDER BY count DESC
        LIMIT 3
      `)
      .all(c.country_code) as Array<{ name: string; count: number }>;

    const salaryRows = db
      .prepare(`
        SELECT salary_min, salary_max, salary_currency, salary_period
        FROM jobs
        WHERE country_code = ? AND salary_min IS NOT NULL AND salary_currency IS NOT NULL AND salary_period IS NOT NULL
      `)
      .all(c.country_code) as Array<{
        salary_min: number;
        salary_max: number | null;
        salary_currency: string;
        salary_period: 'annual' | 'monthly' | 'weekly' | 'hourly';
      }>;

    const normalizedUsdSalaries = salaryRows
      .map((s) => {
        const mid = s.salary_max ? (s.salary_min + s.salary_max) / 2 : s.salary_min;
        return convertToAnnualUSD(mid, s.salary_currency, s.salary_period, ratesFromUsd);
      })
      .filter((v): v is number => v !== null)
      .sort((a, b) => a - b);

    return {
      country_code: c.country_code,
      country_name: c.country_name,
      region: c.region,
      officialLabor: {
        unemploymentRate: laborMap['SL.UEM.TOTL.ZS'] || null,
        youthUnemployment: laborMap['SL.UEM.1524.ZS'] || null,
        advancedEduUnemployment: laborMap['SL.UEM.ADVN.ZS'] || null,
        laborParticipation: laborMap['SL.TLF.CACT.ZS'] || null,
        employmentRatio: laborMap['SL.EMP.TOTL.SP.ZS'] || null,
        totalLaborForce: laborMap['SL.TLF.TOTL.IN'] || null,
        servicesShare: laborMap['SL.SRV.EMPL.ZS'] || null,
        industryShare: laborMap['SL.IND.EMPL.ZS'] || null,
        agricultureShare: laborMap['SL.AGR.EMPL.ZS'] || null,
        gdpPerCapita: laborMap['NY.GDP.PCAP.CD'] || null,
        internetUsers: laborMap['IT.NET.USER.ZS'] || null,
      },
      jobAdvertisements: {
        totalAds: jobStats.total_ads || 0,
        activeAds: jobStats.active_ads || 0,
        historicalAds: jobStats.historical_ads || 0,
        remoteAds: jobStats.remote_ads || 0,
        remoteSharePct: jobStats.total_ads > 0 ? Number(((jobStats.remote_ads / jobStats.total_ads) * 100).toFixed(1)) : null,
        medianSalaryUsd: calculateMedian(normalizedUsdSalaries),
        salarySampleSize: normalizedUsdSalaries.length,
        topSkills,
        topOccupations,
      },
    };
  });

  // Also count Worldwide/Remote jobs accessible from any country including Bangladesh
  const worldwideRemoteRow = db
    .prepare("SELECT COUNT(*) AS count FROM jobs WHERE country_code = 'WLD'")
    .get() as { count: number };

  // Pivot historical unemployment by year
  const byYearMap = new Map<number, Record<string, number>>();
  for (const row of historicalUnemployment) {
    if (!byYearMap.has(row.year)) byYearMap.set(row.year, { year: row.year });
    byYearMap.get(row.year)![row.country_code] = row.value;
  }

  return {
    countries: comparison,
    worldwideRemoteOpenings: worldwideRemoteRow.count || 0,
    unemploymentTrend: [...byYearMap.values()].sort((a, b) => a.year - b.year),
    methodology: {
      officialSource: 'World Bank Open Data (WDI / ILO Modeled), U.S. Bureau of Labor Statistics (BLS), and Eurostat',
      jobAdsSources:
        'BDJobs.com (Bangladesh domestic jobs & disclosed BDT salaries), SmartRecruiters (incl. Bangladesh: foodpanda/Delivery Hero BD, Avery Dennison BD, H&M Group BD, ShopUp BD, Primark BD), Jobicy, Remotive, Arbeitnow, Himalayas, RemoteOK, Working Nomads, We Work Remotely, Greenhouse, Lever, Ashby, and imported Historical CSVs',
      exchangeRateDate: primaryDate,
      exchangeRateSource: primarySource,
      separationNote:
        'Official labor-market statistics represent national macroeconomic surveys and are displayed separately from collected job-advertisement counts.',
    },
  };
}

export function getSalaryAnalytics(filters: JobFilterParams & { displayCurrency?: string; salaryPeriodFilter?: string }) {
  const { ratesFromUsd, meta, primaryDate, primarySource } = getExchangeRatesMap();
  const displayCurrency = (filters.displayCurrency || 'USD').toUpperCase();
  const displayRate = displayCurrency === 'USD' ? 1 : ratesFromUsd[displayCurrency] || 1;
  const effectiveCurrency = ratesFromUsd[displayCurrency] ? displayCurrency : 'USD';

  const where = buildJobWhereClause(filters, 'j');
  const periodExtra =
    filters.salaryPeriodFilter && filters.salaryPeriodFilter !== 'ALL'
      ? `${where.sql ? ' AND' : 'WHERE'} j.salary_period = ?`
      : '';
  const params = [...where.params];
  if (periodExtra) params.push(filters.salaryPeriodFilter);

  const salaryWhere = `${where.sql}${periodExtra}${where.sql || periodExtra ? ' AND' : 'WHERE'} j.salary_min IS NOT NULL AND j.salary_currency IS NOT NULL AND j.salary_period IS NOT NULL`;

  const rawRows = db
    .prepare(`
      SELECT j.id, j.job_title, j.company_name, j.country_code, j.country_name,
             j.industry, j.occupation, j.experience_level, j.remote_type,
             j.salary_min, j.salary_max, j.salary_currency, j.salary_period,
             j.original_salary_text, j.listing_status, ds.source_name
      FROM jobs j
      JOIN data_sources ds ON ds.id = j.source_id
      ${salaryWhere}
    `)
    .all(...params) as Array<{
      id: number;
      job_title: string;
      company_name: string;
      country_code: string;
      country_name: string;
      industry: string;
      occupation: string;
      experience_level: string;
      remote_type: string;
      salary_min: number;
      salary_max: number | null;
      salary_currency: string;
      salary_period: 'annual' | 'monthly' | 'weekly' | 'hourly';
      original_salary_text: string | null;
      listing_status: string;
      source_name: string;
    }>;

  const totalMatchingJobs = (
    db.prepare(`SELECT COUNT(*) AS count FROM jobs j ${where.sql}`).get(...where.params) as { count: number }
  ).count;

  const periodMultiplier: Record<'annual' | 'monthly' | 'weekly' | 'hourly', number> = {
    annual: 1,
    monthly: 12,
    weekly: 52,
    hourly: 2080,
  };

  const observations = rawRows
    .map((r) => {
      const origCurrency = r.salary_currency.toUpperCase();
      const maxRaw = r.salary_max ?? r.salary_min;
      if (origCurrency === effectiveCurrency) {
        const mult = periodMultiplier[r.salary_period] ?? 1;
        const annualMinDisplay = Math.round(r.salary_min * mult);
        const annualMaxDisplay = Math.round(maxRaw * mult);
        return {
          ...r,
          annualMinDisplay,
          annualMaxDisplay,
          annualMidDisplay: Math.round((annualMinDisplay + annualMaxDisplay) / 2),
        };
      }
      const minUsd = convertToAnnualUSD(r.salary_min, r.salary_currency, r.salary_period, ratesFromUsd);
      const maxUsd = convertToAnnualUSD(maxRaw, r.salary_currency, r.salary_period, ratesFromUsd);
      if (minUsd === null || maxUsd === null) return null;
      const midUsd = (minUsd + maxUsd) / 2;
      return {
        ...r,
        annualMinDisplay: Math.round(minUsd * displayRate),
        annualMaxDisplay: Math.round(maxUsd * displayRate),
        annualMidDisplay: Math.round(midUsd * displayRate),
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const allMids = observations.map((o) => o.annualMidDisplay).sort((a, b) => a - b);

  function aggregateBy<K extends 'occupation' | 'country_name' | 'industry' | 'experience_level'>(key: K) {
    const groups = new Map<string, number[]>();
    for (const obs of observations) {
      const k = obs[key];
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push(obs.annualMidDisplay);
    }
    return [...groups.entries()]
      .map(([name, vals]) => {
        const sorted = [...vals].sort((a, b) => a - b);
        return {
          name,
          sampleSize: sorted.length,
          min: sorted[0],
          p25: calculatePercentile(sorted, 25)!,
          median: calculateMedian(sorted)!,
          p75: calculatePercentile(sorted, 75)!,
          max: sorted[sorted.length - 1],
        };
      })
      .sort((a, b) => b.median - a.median);
  }

  // Build histogram distribution buckets
  const buckets: Array<{ range: string; count: number }> = [];
  if (allMids.length > 0) {
    const minVal = allMids[0];
    const maxVal = allMids[allMids.length - 1];
    const bucketCount = 6;
    const step = Math.max(1000, Math.ceil((maxVal - minVal) / bucketCount));
    for (let i = 0; i < bucketCount; i++) {
      const low = minVal + i * step;
      const high = i === bucketCount - 1 ? maxVal + 1 : low + step;
      const count = allMids.filter((v) => v >= low && v < high).length;
      buckets.push({
        range: `${Math.round(low / 1000)}k–${Math.round(high / 1000)}k`,
        count,
      });
    }
  }

  const periodBreakdown = new Map<string, number>();
  const currencyBreakdown = new Map<string, number>();
  for (const o of observations) {
    periodBreakdown.set(o.salary_period, (periodBreakdown.get(o.salary_period) || 0) + 1);
    currencyBreakdown.set(o.salary_currency, (currencyBreakdown.get(o.salary_currency) || 0) + 1);
  }

  return {
    displayCurrency: effectiveCurrency,
    totalJobsInScope: totalMatchingJobs,
    validSalarySampleSize: observations.length,
    disclosureRatePct: totalMatchingJobs > 0 ? Number(((observations.length / totalMatchingJobs) * 100).toFixed(1)) : 0,
    summary: {
      min: allMids[0] ?? null,
      p25: calculatePercentile(allMids, 25),
      median: calculateMedian(allMids),
      p75: calculatePercentile(allMids, 75),
      max: allMids.length > 0 ? allMids[allMids.length - 1] : null,
    },
    byOccupation: aggregateBy('occupation'),
    byCountry: aggregateBy('country_name'),
    byIndustry: aggregateBy('industry'),
    byExperience: aggregateBy('experience_level'),
    distribution: buckets,
    periodBreakdown: [...periodBreakdown.entries()].map(([period, count]) => ({ period, count })),
    currencyBreakdown: [...currencyBreakdown.entries()].map(([currency, count]) => ({ currency, count })),
    observations: observations.slice(0, 40).map((o) => ({
      id: o.id,
      job_title: o.job_title,
      company_name: o.company_name,
      country_name: o.country_name,
      occupation: o.occupation,
      experience_level: o.experience_level,
      original_salary: o.original_salary_text || `${o.salary_currency} ${o.salary_min.toLocaleString()}${o.salary_max && o.salary_max !== o.salary_min ? `–${o.salary_max.toLocaleString()}` : ''} / ${o.salary_period}`,
      salary_currency: o.salary_currency,
      salary_period: o.salary_period,
      converted_annual_mid: o.annualMidDisplay,
      source_name: o.source_name,
      listing_status: o.listing_status,
    })),
    exchangeRateMeta: {
      rateDate: primaryDate,
      sourceName: primarySource,
      availableCurrencies: meta.map((m) => m.target_currency),
      conversionNote:
        'Annualized equivalents use standard multipliers (monthly × 12, weekly × 52, hourly × 2,080) and ECB/Frankfurter reference rates. Original disclosed currency and period are always preserved.',
    },
  };
}

export function getSkillsAnalytics(filters: JobFilterParams & { compareSkills?: string[] }) {
  const where = buildJobWhereClause(filters, 'j');
  const totalEligible = (
    db.prepare(`SELECT COUNT(*) AS count FROM jobs j ${where.sql}`).get(...where.params) as { count: number }
  ).count;

  const ranking = db
    .prepare(`
      SELECT s.skill_name AS name, s.skill_category AS category, s.taxonomy_source,
             COUNT(DISTINCT js.job_id) AS count,
             COUNT(DISTINCT j.country_code) AS country_count
      FROM job_skills js
      JOIN skills s ON s.id = js.skill_id
      JOIN jobs j ON j.id = js.job_id
      ${where.sql}
      GROUP BY s.id
      ORDER BY count DESC
      LIMIT 30
    `)
    .all(...where.params) as Array<{
      name: string;
      category: 'Technical' | 'Soft';
      taxonomy_source: string;
      count: number;
      country_count: number;
    }>;

  const categorySplit = db
    .prepare(`
      SELECT s.skill_category AS category, COUNT(*) AS mentions, COUNT(DISTINCT js.job_id) AS jobs_with_category
      FROM job_skills js
      JOIN skills s ON s.id = js.skill_id
      JOIN jobs j ON j.id = js.job_id
      ${where.sql}
      GROUP BY s.skill_category
    `)
    .all(...where.params);

  // Co-occurring skill pairs within the filtered job set
  const coOccurrence = db
    .prepare(`
      SELECT s1.skill_name AS skill_a, s2.skill_name AS skill_b, COUNT(*) AS pair_count
      FROM job_skills js1
      JOIN job_skills js2 ON js1.job_id = js2.job_id AND js1.skill_id < js2.skill_id
      JOIN skills s1 ON s1.id = js1.skill_id
      JOIN skills s2 ON s2.id = js2.skill_id
      JOIN jobs j ON j.id = js1.job_id
      ${where.sql}
      GROUP BY s1.id, s2.id
      ORDER BY pair_count DESC
      LIMIT 12
    `)
    .all(...where.params);

  // Compare selected skills across countries and dates
  const selectedSkills =
    filters.compareSkills && filters.compareSkills.length > 0
      ? filters.compareSkills.slice(0, 5)
      : ranking.slice(0, 4).map((r) => r.name);

  let skillByCountry: Array<{ country_name: string; [skill: string]: string | number }> = [];
  let skillOverTime: Array<{ date: string; [skill: string]: string | number }> = [];

  if (selectedSkills.length > 0) {
    const ph = selectedSkills.map(() => '?').join(',');
    const countryRows = db
      .prepare(`
        SELECT j.country_name, s.skill_name, COUNT(DISTINCT js.job_id) AS count
        FROM job_skills js
        JOIN skills s ON s.id = js.skill_id
        JOIN jobs j ON j.id = js.job_id
        ${where.sql ? `${where.sql} AND` : 'WHERE'} s.skill_name IN (${ph})
        GROUP BY j.country_name, s.skill_name
      `)
      .all(...where.params, ...selectedSkills) as Array<{ country_name: string; skill_name: string; count: number }>;

    const cMap = new Map<string, { country_name: string; total: number; [k: string]: string | number }>();
    for (const r of countryRows) {
      if (!cMap.has(r.country_name)) {
        cMap.set(r.country_name, { country_name: r.country_name, total: 0 });
      }
      const entry = cMap.get(r.country_name)!;
      entry[r.skill_name] = r.count;
      entry.total += r.count;
    }
    skillByCountry = [...cMap.values()]
      .sort((a, b) => b.total - a.total)
      .slice(0, 8)
      .map(({ total: _t, ...rest }) => rest);

    const timeRows = db
      .prepare(`
        SELECT SUBSTR(COALESCE(j.source_posted_at, j.collected_at), 1, 10) AS date, s.skill_name, COUNT(DISTINCT js.job_id) AS count
        FROM job_skills js
        JOIN skills s ON s.id = js.skill_id
        JOIN jobs j ON j.id = js.job_id
        ${where.sql ? `${where.sql} AND` : 'WHERE'} s.skill_name IN (${ph})
        GROUP BY date, s.skill_name
        ORDER BY date DESC
        LIMIT 80
      `)
      .all(...where.params, ...selectedSkills) as Array<{ date: string; skill_name: string; count: number }>;

    const tMap = new Map<string, { date: string; [k: string]: string | number }>();
    for (const r of timeRows) {
      if (!tMap.has(r.date)) tMap.set(r.date, { date: r.date });
      tMap.get(r.date)![r.skill_name] = r.count;
    }
    skillOverTime = [...tMap.values()].sort((a, b) => String(a.date).localeCompare(String(b.date))).slice(-15);
  }

  return {
    eligibleJobCount: totalEligible,
    selectedSkills,
    ranking: ranking.map((r) => ({
      ...r,
      sharePct: totalEligible > 0 ? Number(((r.count / totalEligible) * 100).toFixed(1)) : 0,
    })),
    categorySplit,
    coOccurrence,
    skillByCountry,
    skillOverTime,
    methodologyNote:
      'Skill counts are extracted via word-boundary regex matching against the O*NET & ESCO aligned taxonomy across job titles, tags, and descriptions. Percentage denominator is total eligible job records matching current filters. Keyword mentions indicate explicit references rather than exhaustive employer requirements.',
  };
}

export function getJobsList(
  filters: JobFilterParams & {
    page?: number;
    pageSize?: number;
    sortBy?: string;
    sortDir?: 'asc' | 'desc';
  }
) {
  const page = Math.max(1, filters.page || 1);
  const pageSize = Math.min(100, Math.max(5, filters.pageSize || 15));
  const offset = (page - 1) * pageSize;

  const sortColMap: Record<string, string> = {
    date: 'COALESCE(j.source_posted_at, j.collected_at)',
    title: 'j.job_title',
    company: 'j.company_name',
    country: 'j.country_name',
    industry: 'j.industry',
    salary: 'COALESCE(j.salary_max, j.salary_min, -1)',
  };
  const sortCol = sortColMap[filters.sortBy || 'date'] || sortColMap.date;
  const sortDir = filters.sortDir === 'asc' ? 'ASC' : 'DESC';

  const where = buildJobWhereClause(filters, 'j');

  const totalRow = db.prepare(`SELECT COUNT(*) AS total FROM jobs j ${where.sql}`).get(...where.params) as { total: number };
  const rows = db
    .prepare(`
      SELECT j.id, j.job_title, j.company_name, j.country_code, j.country_name, j.city,
             j.location, j.industry, j.occupation, j.employment_type, j.experience_level,
             j.remote_type, j.salary_min, j.salary_max, j.salary_currency, j.salary_period,
             j.original_salary_text, j.original_job_url, j.source_posted_at, j.collected_at,
             j.listing_status, ds.source_key, ds.source_name
      FROM jobs j
      JOIN data_sources ds ON ds.id = j.source_id
      ${where.sql}
      ORDER BY ${sortCol} ${sortDir}, j.id DESC
      LIMIT ? OFFSET ?
    `)
    .all(...where.params, pageSize, offset) as Array<Record<string, unknown>>;

  const jobIds = rows.map((r) => r.id as number);
  const skillsByJob = new Map<number, string[]>();
  if (jobIds.length > 0) {
    const ph = jobIds.map(() => '?').join(',');
    const skillRows = db
      .prepare(`
        SELECT js.job_id, s.skill_name
        FROM job_skills js
        JOIN skills s ON s.id = js.skill_id
        WHERE js.job_id IN (${ph})
        ORDER BY s.skill_name ASC
      `)
      .all(...jobIds) as Array<{ job_id: number; skill_name: string }>;
    for (const sr of skillRows) {
      if (!skillsByJob.has(sr.job_id)) skillsByJob.set(sr.job_id, []);
      skillsByJob.get(sr.job_id)!.push(sr.skill_name);
    }
  }

  return {
    total: totalRow.total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(totalRow.total / pageSize)),
    items: rows.map((r) => ({
      ...r,
      skills: skillsByJob.get(r.id as number) || [],
    })),
  };
}

export function getJobById(id: number) {
  const row = db
    .prepare(`
      SELECT j.*, ds.source_key, ds.source_name, ds.attribution, ds.documentation_url
      FROM jobs j
      JOIN data_sources ds ON ds.id = j.source_id
      WHERE j.id = ?
    `)
    .get(id) as Record<string, unknown> | undefined;
  if (!row) return null;

  const skills = db
    .prepare(`
      SELECT s.skill_name AS name, s.skill_category AS category, js.extraction_method
      FROM job_skills js
      JOIN skills s ON s.id = js.skill_id
      WHERE js.job_id = ?
      ORDER BY s.skill_category ASC, s.skill_name ASC
    `)
    .all(id);

  return { ...row, skills };
}

export function exportJobsCsv(filters: JobFilterParams): string {
  const where = buildJobWhereClause(filters, 'j');
  const rows = db
    .prepare(`
      SELECT j.id, j.job_title, j.company_name, j.country_code, j.country_name, j.location,
             j.industry, j.occupation, j.employment_type, j.experience_level, j.remote_type,
             j.salary_min, j.salary_max, j.salary_currency, j.salary_period, j.original_salary_text,
             j.source_posted_at, j.collected_at, j.listing_status, ds.source_name, j.original_job_url
      FROM jobs j
      JOIN data_sources ds ON ds.id = j.source_id
      ${where.sql}
      ORDER BY COALESCE(j.source_posted_at, j.collected_at) DESC
      LIMIT 2000
    `)
    .all(...where.params) as Array<Record<string, unknown>>;

  const headers = [
    'id',
    'job_title',
    'company_name',
    'country_code',
    'country_name',
    'location',
    'industry',
    'occupation',
    'employment_type',
    'experience_level',
    'remote_type',
    'salary_min',
    'salary_max',
    'salary_currency',
    'salary_period',
    'original_salary_text',
    'source_posted_at',
    'collected_at',
    'listing_status',
    'source_name',
    'original_job_url',
  ];

  const lines = [headers.join(',')];
  for (const r of rows) {
    lines.push(headers.map((h) => sanitizeCsvCell(r[h])).join(','));
  }
  return lines.join('\n');
}

function escapeXml(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const formulaSafe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return formulaSafe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function exportJobsExcel(filters: JobFilterParams): string {
  const where = buildJobWhereClause(filters, 'j');
  const rows = db
    .prepare(`
      SELECT j.id, j.job_title, j.company_name, j.country_code, j.country_name, j.location,
             j.industry, j.occupation, j.employment_type, j.experience_level, j.remote_type,
             j.salary_min, j.salary_max, j.salary_currency, j.salary_period, j.original_salary_text,
             j.source_posted_at, j.collected_at, j.listing_status, ds.source_name, j.original_job_url
      FROM jobs j
      JOIN data_sources ds ON ds.id = j.source_id
      ${where.sql}
      ORDER BY COALESCE(j.source_posted_at, j.collected_at) DESC
      LIMIT 2000
    `)
    .all(...where.params) as Array<Record<string, unknown>>;

  const headers = [
    'id',
    'job_title',
    'company_name',
    'country_code',
    'country_name',
    'location',
    'industry',
    'occupation',
    'employment_type',
    'experience_level',
    'remote_type',
    'salary_min',
    'salary_max',
    'salary_currency',
    'salary_period',
    'original_salary_text',
    'source_posted_at',
    'collected_at',
    'listing_status',
    'source_name',
    'original_job_url',
  ];

  const headerCells = headers
    .map((h) => `<Cell><Data ss:Type="String">${escapeXml(h)}</Data></Cell>`)
    .join('');

  const dataRows = rows
    .map((r) => {
      const cells = headers
        .map((h) => {
          const val = r[h];
          const isNum = typeof val === 'number' && Number.isFinite(val);
          return `<Cell><Data ss:Type="${isNum ? 'Number' : 'String'}">${escapeXml(val)}</Data></Cell>`;
        })
        .join('');
      return `<Row>${cells}</Row>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Worksheet ss:Name="Job Market Listings">
    <Table>
      <Row>${headerCells}</Row>
      ${dataRows}
    </Table>
  </Worksheet>
</Workbook>`;
}

export function analyzeCareerSkills(params: {
  career: string;
  countryCode: string;
  experienceLevel: string;
  userSkills: string[];
}) {
  const { career, countryCode, experienceLevel, userSkills } = params;
  const userSet = new Set(userSkills.map((s) => s.toLowerCase().trim()));

  // Query real jobs matching this career (and country/experience if available)
  const exactFilters: JobFilterParams = {
    occupation: career,
    country: countryCode !== 'ALL' ? countryCode : undefined,
    experienceLevel: experienceLevel !== 'ALL' ? experienceLevel : undefined,
  };
  const exactWhere = buildJobWhereClause(exactFilters, 'j');
  const exactCount = (
    db.prepare(`SELECT COUNT(*) AS count FROM jobs j ${exactWhere.sql}`).get(...exactWhere.params) as { count: number }
  ).count;

  // Global career records for broader market context
  const careerWhere = buildJobWhereClause({ occupation: career }, 'j');
  const globalCareerCount = (
    db.prepare(`SELECT COUNT(*) AS count FROM jobs j ${careerWhere.sql}`).get(...careerWhere.params) as { count: number }
  ).count;

  const activeWhere = exactCount >= 3 ? exactWhere : careerWhere;
  const activeDenominator = exactCount >= 3 ? exactCount : globalCareerCount;
  const countryLabel =
    countryCode === 'ALL'
      ? 'All Countries'
      : countryCode === 'BGD_REMOTE'
        ? 'Bangladesh + Worldwide Remote'
        : countryCode;
  const basisLabel =
    exactCount >= 3
      ? `Observed in ${exactCount} matching job advertisements (${countryLabel}, ${experienceLevel === 'ALL' ? 'All Levels' : experienceLevel})`
      : globalCareerCount >= 3
        ? `Observed in ${globalCareerCount} global ${career} advertisements (expanded from ${exactCount} local records for statistical reliability)`
        : `O*NET / ESCO baseline skill profile (${exactCount} matching job ads currently stored for this slice)`;

  const observedSkills = db
    .prepare(`
      SELECT s.skill_name AS name, s.skill_category AS category, COUNT(DISTINCT js.job_id) AS mentions
      FROM job_skills js
      JOIN skills s ON s.id = js.skill_id
      JOIN jobs j ON j.id = js.job_id
      ${activeWhere.sql}
      GROUP BY s.id
      ORDER BY mentions DESC
      LIMIT 12
    `)
    .all(...activeWhere.params) as Array<{ name: string; category: string; mentions: number }>;

  const baselineNames = CAREER_ONET_BASELINES[career] || CAREER_ONET_BASELINES['Data Analyst'];

  let requiredSkills: Array<{
    name: string;
    category: string;
    mentions: number;
    demandPct: number | null;
    sourceBasis: 'observed_jobs' | 'onet_baseline';
    matched: boolean;
  }>;

  if (observedSkills.length >= 5 && activeDenominator >= 3) {
    requiredSkills = observedSkills.slice(0, 10).map((s) => ({
      name: s.name,
      category: s.category,
      mentions: s.mentions,
      demandPct: Number(((s.mentions / activeDenominator) * 100).toFixed(1)),
      sourceBasis: 'observed_jobs',
      matched: userSet.has(s.name.toLowerCase()),
    }));
  } else {
    const obsMap = new Map(observedSkills.map((s) => [s.name, s]));
    const allSkillCats = new Map(
      (db.prepare('SELECT skill_name, skill_category FROM skills').all() as Array<{ skill_name: string; skill_category: string }>).map(
        (r) => [r.skill_name, r.skill_category]
      )
    );
    requiredSkills = baselineNames.map((name) => {
      const obs = obsMap.get(name);
      return {
        name,
        category: obs?.category || allSkillCats.get(name) || 'Technical',
        mentions: obs?.mentions || 0,
        demandPct: obs && activeDenominator > 0 ? Number(((obs.mentions / activeDenominator) * 100).toFixed(1)) : null,
        sourceBasis: obs ? 'observed_jobs' : 'onet_baseline',
        matched: userSet.has(name.toLowerCase()),
      };
    });
  }

  const matchedSkills = requiredSkills.filter((s) => s.matched);
  const missingSkills = requiredSkills.filter((s) => !s.matched);
  const coveragePct = calculateSkillCoverage(
    matchedSkills.map((s) => s.name),
    requiredSkills.map((s) => s.name)
  );

  // Country-specific demand breakdown for this career
  const demandByCountry = db
    .prepare(`
      SELECT country_code, country_name, COUNT(*) AS count
      FROM jobs
      WHERE occupation = ?
      GROUP BY country_code, country_name
      ORDER BY count DESC
      LIMIT 8
    `)
    .all(career);

  return {
    career,
    countryCode,
    experienceLevel,
    basisLabel,
    matchingLocalJobs: exactCount,
    matchingGlobalJobs: globalCareerCount,
    requiredSkills,
    matchedSkills: matchedSkills.map((s) => s.name),
    missingSkills: missingSkills.map((s) => s.name),
    prioritizedSkills: missingSkills.slice(0, 5),
    coveragePct,
    formula: `(${matchedSkills.length} matched required skills / ${requiredSkills.length} selected required skills) × 100 = ${coveragePct}%`,
    disclaimer:
      'Skill Coverage is a transparent keyword-match indicator against collected advertisements and O*NET/ESCO taxonomies. It is not a guarantee of employability or hiring outcomes.',
    demandByCountry,
  };
}

export function saveCareerAnalysis(record: {
  career: string;
  countryCode: string;
  experienceLevel: string;
  userSkills: string[];
  matchedCount: number;
  requiredCount: number;
  coveragePct: number;
}) {
  const now = new Date().toISOString();
  const info = db
    .prepare(`
      INSERT INTO saved_career_analyses (
        career, country_code, experience_level, user_skills_json,
        matched_count, required_count, coverage_pct, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      record.career,
      record.countryCode,
      record.experienceLevel,
      JSON.stringify(record.userSkills),
      record.matchedCount,
      record.requiredCount,
      record.coveragePct,
      now
    );
  return { id: Number(info.lastInsertRowid), created_at: now };
}

export function listSavedCareerAnalyses() {
  const rows = db
    .prepare('SELECT * FROM saved_career_analyses ORDER BY created_at DESC LIMIT 20')
    .all() as Array<{
      id: number;
      career: string;
      country_code: string;
      experience_level: string;
      user_skills_json: string;
      matched_count: number;
      required_count: number;
      coverage_pct: number;
      created_at: string;
    }>;
  return rows.map((r) => ({
    ...r,
    user_skills: JSON.parse(r.user_skills_json) as string[],
  }));
}

export function deleteSavedCareerAnalysis(id: number): boolean {
  const info = db.prepare('DELETE FROM saved_career_analyses WHERE id = ?').run(id);
  return info.changes > 0;
}

export function getEmploymentTrends(params: {
  countries: string[];
  indicatorCode: string;
  yearFrom: number;
  yearTo: number;
}) {
  const countries = params.countries.length > 0 ? params.countries : ['BGD', 'USA', 'GBR', 'DEU', 'IND'];
  const ph = countries.map(() => '?').join(',');

  const availableIndicators = db
    .prepare(`
      SELECT DISTINCT indicator_code, indicator_name, unit
      FROM labor_indicators
      ORDER BY indicator_code ASC
    `)
    .all() as Array<{ indicator_code: string; indicator_name: string; unit: string }>;

  const rows = db
    .prepare(`
      SELECT li.country_code, c.country_name, li.indicator_code, li.indicator_name, li.year, li.value, li.unit, li.updated_at
      FROM labor_indicators li
      JOIN countries c ON c.country_code = li.country_code
      WHERE li.indicator_code = ?
        AND li.country_code IN (${ph})
        AND li.year >= ? AND li.year <= ?
      ORDER BY li.year ASC, li.country_code ASC
    `)
    .all(params.indicatorCode, ...countries, params.yearFrom, params.yearTo) as Array<{
      country_code: string;
      country_name: string;
      indicator_code: string;
      indicator_name: string;
      year: number;
      value: number;
      unit: string;
      updated_at: string;
    }>;

  const yearMap = new Map<number, Record<string, number>>();
  const latestByCountry = new Map<string, { country_code: string; country_name: string; year: number; value: number; unit: string }>();

  for (const r of rows) {
    if (!yearMap.has(r.year)) yearMap.set(r.year, { year: r.year });
    yearMap.get(r.year)![r.country_code] = r.value;
    const prev = latestByCountry.get(r.country_code);
    if (!prev || r.year > prev.year) {
      latestByCountry.set(r.country_code, {
        country_code: r.country_code,
        country_name: r.country_name,
        year: r.year,
        value: r.value,
        unit: r.unit,
      });
    }
  }

  let sourceInfo = {
    name: 'World Bank Open Data API (World Development Indicators / ILO Modeled)',
    url: 'https://data.worldbank.org/indicator/' + encodeURIComponent(params.indicatorCode),
    disclaimer:
      'Annual official labor-market statistics reflect macroeconomic survey estimates and are distinct from real-time job advertisement feeds.',
  };

  if (params.indicatorCode.startsWith('BLS.')) {
    const seriesId = params.indicatorCode.replace(/^BLS\./, '');
    sourceInfo = {
      name: 'U.S. Bureau of Labor Statistics (BLS Public Data API v1)',
      url: `https://data.bls.gov/timeseries/${encodeURIComponent(seriesId)}`,
      disclaimer:
        'Official U.S. Current Population Survey (CPS) annual average series from the Bureau of Labor Statistics — distinct from online vacancy postings.',
    };
  } else if (params.indicatorCode.startsWith('EUROSTAT.')) {
    sourceInfo = {
      name: 'European Commission Eurostat Official Dissemination API (une_rt_a)',
      url: 'https://ec.europa.eu/eurostat/databrowser/view/une_rt_a/default/table',
      disclaimer:
        'Official European Union Labour Force Survey (EU-LFS) annual unemployment rate for Germany — distinct from online vacancy postings.',
    };
  }

  return {
    indicator: availableIndicators.find((i) => i.indicator_code === params.indicatorCode) || null,
    availableIndicators,
    series: [...yearMap.values()].sort((a, b) => a.year - b.year),
    latestObservations: [...latestByCountry.values()],
    tableRows: [...rows].reverse(),
    sourceInfo,
  };
}

export function getCalculatedInsights(filters: JobFilterParams) {
  const where = buildJobWhereClause(filters, 'j');
  const overview = getOverviewAnalytics(filters);
  const skills = getSkillsAnalytics(filters);
  const salaries = getSalaryAnalytics(filters);

  const dateBounds = db
    .prepare(`
      SELECT MIN(SUBSTR(COALESCE(j.source_posted_at, j.collected_at), 1, 10)) AS min_date,
             MAX(SUBSTR(COALESCE(j.source_posted_at, j.collected_at), 1, 10)) AS max_date
      FROM jobs j
      ${where.sql}
    `)
    .get(...where.params) as { min_date: string | null; max_date: string | null };

  const periodStr =
    dateBounds.min_date && dateBounds.max_date
      ? `${dateBounds.min_date} to ${dateBounds.max_date}`
      : 'Current stored records';

  const insights: Array<{
    id: string;
    category: string;
    headline: string;
    observation: string;
    datasetAnalyzed: string;
    timePeriod: string;
    sampleSize: number;
    method: string;
    sourceReference: string;
  }> = [];

  if (skills.ranking.length >= 2 && overview.kpis.totalJobs > 0) {
    const top1 = skills.ranking[0];
    const top2 = skills.ranking[1];
    insights.push({
      id: 'top-demanded-skill',
      category: 'Skills Demand',
      headline: `${top1.name} leads explicit skill mentions at ${top1.sharePct}% of analyzed records`,
      observation: `${top1.name} appeared in ${top1.count.toLocaleString()} of ${overview.kpis.totalJobs.toLocaleString()} eligible job records (${top1.sharePct}%), followed by ${top2.name} at ${top2.count.toLocaleString()} records (${top2.sharePct}%).`,
      datasetAnalyzed: 'Normalized Job Advertisements & Extracted Skills (jobs + job_skills)',
      timePeriod: periodStr,
      sampleSize: overview.kpis.totalJobs,
      method: '(Matching job records mentioning skill / Total eligible job records in filter scope) × 100',
      sourceReference:
        'BDJobs.com (Bangladesh), SmartRecruiters (incl. Bangladesh), Jobicy, Remotive, Arbeitnow, Himalayas, RemoteOK, Working Nomads, We Work Remotely, Greenhouse, Lever, Ashby, and imported CSV datasets',
    });
  }

  const countries = overview.jobsByCountry as Array<{ country_code: string; country_name: string; count: number }>;
  if (countries.length > 0 && overview.kpis.totalJobs > 0) {
    const lead = countries[0];
    const share = Number(((lead.count / overview.kpis.totalJobs) * 100).toFixed(1));
    insights.push({
      id: 'country-concentration',
      category: 'Geographic Distribution',
      headline: `${lead.country_name} accounts for ${share}% of collected job advertisements`,
      observation: `${lead.country_name} represents ${lead.count.toLocaleString()} of ${overview.kpis.totalJobs.toLocaleString()} eligible listings across ${overview.kpis.jobCountriesCovered} geographic buckets. Coverage reflects free public job-board APIs rather than total national hiring volume.`,
      datasetAnalyzed: 'Normalized Job Advertisements grouped by country_code',
      timePeriod: periodStr,
      sampleSize: overview.kpis.totalJobs,
      method: 'COUNT(*) grouped by normalized ISO-3 country code',
      sourceReference: 'Connected Job Board APIs',
    });
  }

  const industries = overview.jobsByIndustry as Array<{ name: string; count: number }>;
  if (industries.length > 0 && overview.kpis.totalJobs > 0) {
    const topInd = industries[0];
    const share = Number(((topInd.count / overview.kpis.totalJobs) * 100).toFixed(1));
    insights.push({
      id: 'leading-industry',
      category: 'Industry Concentration',
      headline: `${topInd.name} leads sector hiring volume (${share}% share)`,
      observation: `${topInd.name} recorded ${topInd.count.toLocaleString()} listings out of ${overview.kpis.totalJobs.toLocaleString()} analyzed advertisements across ${overview.kpis.industriesCovered} normalized industry sectors.`,
      datasetAnalyzed: 'Normalized Job Advertisements grouped by industry',
      timePeriod: periodStr,
      sampleSize: overview.kpis.totalJobs,
      method: 'COUNT(*) grouped by normalized industry taxonomy',
      sourceReference: 'Connected Job Board APIs',
    });
  }

  if (salaries.validSalarySampleSize >= 3 && salaries.byOccupation.length > 0) {
    const widest = [...salaries.byOccupation]
      .filter((o) => o.sampleSize >= 2)
      .sort((a, b) => b.max - b.min - (a.max - a.min))[0] || salaries.byOccupation[0];
    insights.push({
      id: 'salary-spread',
      category: 'Compensation Transparency',
      headline: `${widest.name} shows a median disclosed salary of USD ${widest.median.toLocaleString()}/yr`,
      observation: `Across ${salaries.validSalarySampleSize} listings with validated disclosed pay (${salaries.disclosureRatePct}% disclosure rate), ${widest.name} spans USD ${widest.min.toLocaleString()} to USD ${widest.max.toLocaleString()} annualized (n = ${widest.sampleSize}). Missing salaries are excluded.`,
      datasetAnalyzed: 'Validated Disclosed Salary Observations (converted to annualized USD)',
      timePeriod: `${periodStr} (FX rate date: ${salaries.exchangeRateMeta.rateDate || 'latest'})`,
      sampleSize: salaries.validSalarySampleSize,
      method: 'Median and min-max range over annualized USD equivalents using ECB/Frankfurter reference rates',
      sourceReference: `Job Board APIs + ${salaries.exchangeRateMeta.sourceName}`,
    });
  }

  const pairs = skills.coOccurrence as Array<{ skill_a: string; skill_b: string; pair_count: number }>;
  if (pairs.length > 0) {
    const topPair = pairs[0];
    insights.push({
      id: 'skill-cooccurrence',
      category: 'Skill Bundles',
      headline: `${topPair.skill_a} + ${topPair.skill_b} is the most frequent skill pairing`,
      observation: `Employers co-mentioned ${topPair.skill_a} and ${topPair.skill_b} together in ${topPair.pair_count.toLocaleString()} distinct job records within the selected dataset.`,
      datasetAnalyzed: 'Pairwise self-join of extracted job_skills records',
      timePeriod: periodStr,
      sampleSize: overview.kpis.totalJobs,
      method: 'COUNT(DISTINCT job_id) for unordered skill pairs (skill_id_1 < skill_id_2)',
      sourceReference: 'O*NET / ESCO Aligned Extraction over Job Board APIs',
    });
  }

  // Bangladesh official World Bank labor indicators insight
  const bgdUem = db
    .prepare("SELECT year, value FROM labor_indicators WHERE country_code = 'BGD' AND indicator_code = 'SL.UEM.TOTL.ZS' ORDER BY year DESC LIMIT 2")
    .all() as Array<{ year: number; value: number }>;
  const bgdSrv = db
    .prepare("SELECT year, value FROM labor_indicators WHERE country_code = 'BGD' AND indicator_code = 'SL.SRV.EMPL.ZS' ORDER BY year DESC LIMIT 1")
    .get() as { year: number; value: number } | undefined;
  const bgdAdvUem = db
    .prepare("SELECT year, value FROM labor_indicators WHERE country_code = 'BGD' AND indicator_code = 'SL.UEM.ADVN.ZS' ORDER BY year DESC LIMIT 1")
    .get() as { year: number; value: number } | undefined;
  const bgdTlf = db
    .prepare("SELECT year, value FROM labor_indicators WHERE country_code = 'BGD' AND indicator_code = 'SL.TLF.TOTL.IN' ORDER BY year DESC LIMIT 1")
    .get() as { year: number; value: number } | undefined;

  if (bgdUem.length > 0) {
    const latest = bgdUem[0];
    const prev = bgdUem[1];
    const delta = prev ? Number((latest.value - prev.value).toFixed(2)) : null;
    const tlfNote = bgdTlf ? ` Total labor force reached ${bgdTlf.value}M (${bgdTlf.year}).` : '';
    const advNote = bgdAdvUem ? ` Unemployment among advanced-education graduates was ${bgdAdvUem.value}% (${bgdAdvUem.year}).` : '';
    const srvNote = bgdSrv ? ` Services represent ${bgdSrv.value}% of total employment (${bgdSrv.year}).` : '';
    insights.push({
      id: 'bangladesh-macro-labor',
      category: 'Bangladesh Official Labor Benchmark',
      headline: `Bangladesh official unemployment stood at ${latest.value}% in ${latest.year}`,
      observation: `According to World Bank / ILO official indicators, Bangladesh recorded ${latest.value}% total unemployment in ${latest.year}${delta !== null ? ` (${delta >= 0 ? '+' : ''}${delta} percentage points vs ${prev.year})` : ''}.${tlfNote}${advNote}${srvNote}`,
      datasetAnalyzed: 'Official Annual Labor-Market Indicators (labor_indicators for BGD)',
      timePeriod: `2010–${latest.year}`,
      sampleSize: bgdUem.length + (bgdSrv ? 1 : 0) + (bgdAdvUem ? 1 : 0) + (bgdTlf ? 1 : 0),
      method: 'Direct comparison of latest official World Bank / ILO annual observations',
      sourceReference: 'World Bank Open Data API (SL.UEM.TOTL.ZS, SL.TLF.TOTL.IN, SL.UEM.ADVN.ZS, SL.SRV.EMPL.ZS)',
    });
  }

  return {
    generatedAt: new Date().toISOString(),
    eligibleJobs: overview.kpis.totalJobs,
    insights,
  };
}

export function getSourcesAndSyncStatus() {
  const sources = db
    .prepare(`
      SELECT ds.*,
        (SELECT COUNT(*) FROM jobs j WHERE j.source_id = ds.id) AS stored_job_count,
        (SELECT COUNT(*) FROM labor_indicators li WHERE li.source_id = ds.id) AS stored_indicator_count
      FROM data_sources ds
      ORDER BY ds.id ASC
    `)
    .all();

  const recentLogs = db
    .prepare(`
      SELECT sl.*, ds.source_key, ds.source_name
      FROM sync_logs sl
      JOIN data_sources ds ON ds.id = sl.source_id
      ORDER BY sl.id DESC
      LIMIT 30
    `)
    .all();

  const exchangeRates = getExchangeRatesMap();

  return {
    sources,
    recentLogs,
    exchangeRates: {
      rateDate: exchangeRates.primaryDate,
      sourceName: exchangeRates.primarySource,
      count: exchangeRates.meta.length,
    },
  };
}
