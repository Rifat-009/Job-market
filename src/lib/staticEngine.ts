import type {
  AutoSyncInfo,
  CareerAnalysisResponse,
  CountryComparisonResponse,
  EmploymentTrendsResponse,
  EscoLookupResponse,
  FilterOptionsResponse,
  GlobalMarketResponse,
  InsightsResponse,
  JobDetailRecord,
  JobsListResponse,
  OverviewResponse,
  SalaryAggregate,
  SalaryAnalyticsResponse,
  SavedCareerAnalysis,
  SkillsAnalyticsResponse,
  SourcesStatusResponse,
} from '../types/analytics';

interface SnapshotJob {
  id: number;
  job_title: string;
  company_name: string;
  country_code: string;
  country_name: string;
  city: string | null;
  location: string | null;
  industry: string;
  occupation: string;
  employment_type: string;
  experience_level: string;
  remote_type: string;
  description: string | null;
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string | null;
  salary_period: 'annual' | 'monthly' | 'weekly' | 'hourly' | null;
  original_salary_text: string | null;
  original_job_url: string | null;
  source_posted_at: string | null;
  collected_at: string;
  last_verified_at: string | null;
  listing_status: 'active' | 'historical' | 'unverified';
  raw_record_reference: string | null;
  source_key: string;
  source_name: string;
  attribution: string;
  documentation_url: string;
  skills: string[];
}

interface SnapshotIndicator {
  country_code: string;
  country_name: string;
  indicator_code: string;
  indicator_name: string;
  year: number;
  value: number;
  unit: string;
  updated_at: string;
}

interface StaticSnapshot {
  generatedAt: string;
  autoSync: AutoSyncInfo;
  filterOptions: FilterOptionsResponse;
  sourcesStatus: Omit<SourcesStatusResponse, 'syncInProgress' | 'autoSync'>;
  exchangeRates: Array<{
    target_currency: string;
    rate: number;
    rate_date: string;
    source_name: string;
  }>;
  skillCatalog: Record<string, { category: 'Technical' | 'Soft'; taxonomy_source: string }>;
  jobs: SnapshotJob[];
  laborIndicators: SnapshotIndicator[];
}

const CAREER_ONET_BASELINES: Record<string, string[]> = {
  'Data Analyst': ['SQL', 'Python', 'Excel', 'Power BI', 'Tableau', 'Data Visualization', 'Statistics', 'Communication', 'Problem Solving', 'Stakeholder Management'],
  'Business Analyst': ['SQL', 'Excel', 'Power BI', 'Tableau', 'Stakeholder Management', 'Communication', 'Project Management', 'Agile & Scrum', 'Problem Solving', 'Data Visualization'],
  'Data Scientist': ['Python', 'SQL', 'Machine Learning', 'Statistics', 'Data Visualization', 'AI & LLMs', 'ETL & Data Pipelines', 'R', 'Communication', 'Problem Solving'],
  'Software Engineer': ['JavaScript', 'TypeScript', 'Python', 'Git', 'REST & GraphQL APIs', 'SQL', 'AWS', 'Docker & Kubernetes', 'CI/CD & DevOps', 'Problem Solving'],
  'Web Developer': ['JavaScript', 'TypeScript', 'React', 'Node.js', 'REST & GraphQL APIs', 'Git', 'UI/UX Design', 'SQL', 'Agile & Scrum', 'Communication'],
  'Business Intelligence Analyst': ['SQL', 'Power BI', 'Tableau', 'Excel', 'Data Visualization', 'ETL & Data Pipelines', 'Statistics', 'Stakeholder Management', 'Communication', 'Problem Solving'],
  'Machine Learning Engineer': ['Python', 'Machine Learning', 'AI & LLMs', 'Docker & Kubernetes', 'AWS', 'SQL', 'ETL & Data Pipelines', 'CI/CD & DevOps', 'Statistics', 'Git'],
  'Database Administrator': ['SQL', 'Linux', 'AWS', 'ETL & Data Pipelines', 'Cybersecurity', 'Python', 'CI/CD & DevOps', 'Problem Solving', 'Communication', 'Project Management'],
};

const PERIOD_MULT: Record<'annual' | 'monthly' | 'weekly' | 'hourly', number> = {
  annual: 1,
  monthly: 12,
  weekly: 52,
  hourly: 2080,
};

const COUNTRY_REGIONS: Record<string, string> = {
  BGD: 'South Asia',
  USA: 'North America',
  GBR: 'Europe',
  DEU: 'Europe',
  CAN: 'North America',
  AUS: 'Oceania',
  IND: 'South Asia',
  WLD: 'Global / Remote',
};

const SAVED_CAREERS_KEY = 'jmi_saved_career_analyses_v1';

let snapshotPromise: Promise<StaticSnapshot> | null = null;

async function loadSnapshot(): Promise<StaticSnapshot> {
  if (!snapshotPromise) {
    const base = import.meta.env?.BASE_URL || '/';
    const normalizedBase = base.endsWith('/') ? base : `${base}/`;
    const url = `${normalizedBase}data/static-snapshot.json`;
    snapshotPromise = fetch(url)
      .then(async (res) => {
        if (!res.ok) throw new Error(`Unable to load static data snapshot (${res.status}).`);
        return (await res.json()) as StaticSnapshot;
      })
      .catch((err) => {
        snapshotPromise = null;
        throw err;
      });
  }
  return snapshotPromise;
}

function getRatesMap(snap: StaticSnapshot) {
  const rates: Record<string, number> = { USD: 1 };
  let rateDate: string | null = null;
  let sourceName = 'Frankfurter (ECB Reference Rates)';
  for (const r of snap.exchangeRates) {
    rates[r.target_currency.toUpperCase()] = r.rate;
    if (!rateDate && r.rate_date) rateDate = r.rate_date;
    if (r.source_name) sourceName = r.source_name;
  }
  return { rates, rateDate, sourceName };
}

function toAnnualDisplay(
  job: SnapshotJob,
  effectiveCurrency: string,
  rates: Record<string, number>
): number | null {
  if (!job.salary_min || !job.salary_currency || !job.salary_period) return null;
  const orig = job.salary_currency.toUpperCase();
  const maxRaw = job.salary_max ?? job.salary_min;
  const mult = PERIOD_MULT[job.salary_period] ?? 1;
  if (orig === effectiveCurrency) {
    return Math.round(((job.salary_min + maxRaw) / 2) * mult);
  }
  const origRate = orig === 'USD' ? 1 : rates[orig];
  const dispRate = effectiveCurrency === 'USD' ? 1 : rates[effectiveCurrency];
  if (!origRate || !dispRate) return null;
  const midUsd = (((job.salary_min + maxRaw) / 2) * mult) / origRate;
  return Math.round(midUsd * dispRate);
}

function median(sorted: number[]): number {
  if (sorted.length === 0) return 0;
  const m = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? Math.round((sorted[m - 1] + sorted[m]) / 2) : Math.round(sorted[m]);
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((p / 100) * (sorted.length - 1))));
  return Math.round(sorted[idx]);
}

function filterJobs(jobs: SnapshotJob[], sp: URLSearchParams): SnapshotJob[] {
  const search = (sp.get('search') || '').trim().toLowerCase();
  const country = sp.get('country') || 'ALL';
  const industry = sp.get('industry') || 'ALL';
  const occupation = sp.get('occupation') || 'ALL';
  const employmentType = sp.get('employmentType') || 'ALL';
  const experienceLevel = sp.get('experienceLevel') || 'ALL';
  const remoteType = sp.get('remoteType') || 'ALL';
  const source = sp.get('source') || 'ALL';
  const listingStatus = sp.get('listingStatus') || 'ALL';
  const skill = sp.get('skill') || 'ALL';
  const dateFrom = sp.get('dateFrom') || '';
  const dateTo = sp.get('dateTo') || '';

  return jobs.filter((j) => {
    if (country && country !== 'ALL') {
      if (country === 'BGD_REMOTE') {
        if (j.country_code !== 'BGD' && j.country_code !== 'WLD') return false;
      } else if (j.country_code !== country) {
        return false;
      }
    }
    if (industry !== 'ALL' && j.industry !== industry) return false;
    if (occupation !== 'ALL' && j.occupation !== occupation) return false;
    if (employmentType !== 'ALL' && j.employment_type !== employmentType) return false;
    if (experienceLevel !== 'ALL' && j.experience_level !== experienceLevel) return false;
    if (remoteType !== 'ALL' && j.remote_type !== remoteType) return false;
    if (source !== 'ALL' && j.source_key !== source) return false;
    if (listingStatus !== 'ALL' && j.listing_status !== listingStatus) return false;
    if (skill !== 'ALL' && !j.skills.includes(skill)) return false;
    const dStr = (j.source_posted_at || j.collected_at || '').slice(0, 10);
    if (dateFrom && dStr < dateFrom) return false;
    if (dateTo && dStr > dateTo) return false;
    if (search) {
      const hay = `${j.job_title} ${j.company_name} ${j.location || ''} ${j.industry} ${j.occupation} ${j.description || ''} ${j.skills.join(' ')}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });
}

function countBy<T>(items: T[], keyFn: (x: T) => string): Array<{ name: string; count: number }> {
  const m = new Map<string, number>();
  for (const item of items) {
    const k = keyFn(item);
    m.set(k, (m.get(k) || 0) + 1);
  }
  return [...m.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);
}

function buildOverview(snap: StaticSnapshot, sp: URLSearchParams): OverviewResponse {
  const matched = filterJobs(snap.jobs, sp);
  const country = sp.get('country') || 'ALL';
  const totalJobs = matched.length;
  const activeJobs = matched.filter((j) => j.listing_status === 'active').length;
  const historicalJobs = matched.filter((j) => j.listing_status === 'historical').length;
  const jobsWithSalary = matched.filter((j) => j.salary_min !== null).length;

  const countryMap = new Map<string, { country_code: string; country_name: string; count: number }>();
  const industrySet = new Set<string>();
  const skillCounts = new Map<string, number>();
  const dateCounts = new Map<string, number>();

  for (const j of matched) {
    industrySet.add(j.industry);
    const cur = countryMap.get(j.country_code) || {
      country_code: j.country_code,
      country_name: j.country_name,
      count: 0,
    };
    cur.count++;
    countryMap.set(j.country_code, cur);

    for (const sk of j.skills) {
      skillCounts.set(sk, (skillCounts.get(sk) || 0) + 1);
    }
    const day = (j.source_posted_at || j.collected_at).slice(0, 10);
    dateCounts.set(day, (dateCounts.get(day) || 0) + 1);
  }

  const jobsByCountry = [...countryMap.values()].sort((a, b) => b.count - a.count).slice(0, 10);
  const jobsByIndustry = countBy(matched, (j) => j.industry).slice(0, 10);
  const topSkills = [...skillCounts.entries()]
    .map(([name, count]) => ({
      name,
      category: snap.skillCatalog[name]?.category || 'Technical',
      count,
      sharePct: totalJobs > 0 ? Number(((count / totalJobs) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 12);

  const postingTrend = [...dateCounts.entries()]
    .map(([date, count]) => ({ date, count }))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-30);

  const laborFiltered =
    country === 'BGD' || country === 'BGD_REMOTE'
      ? snap.laborIndicators.filter((l) => l.country_code === 'BGD')
      : country !== 'ALL'
        ? snap.laborIndicators.filter((l) => l.country_code === country)
        : snap.laborIndicators;
  const laborCountriesCovered = new Set(laborFiltered.map((l) => l.country_code)).size;

  return {
    syncInProgress: false,
    autoSync: snap.autoSync,
    kpis: {
      totalJobs,
      activeJobs,
      historicalJobs,
      jobsWithSalary,
      countriesCovered: Math.max(countryMap.size, laborCountriesCovered),
      jobCountriesCovered: countryMap.size,
      laborCountriesCovered,
      industriesCovered: industrySet.size,
      uniqueSkillsIdentified: skillCounts.size,
      topSkill: topSkills[0]
        ? { name: topSkills[0].name, count: topSkills[0].count, sharePct: topSkills[0].sharePct }
        : null,
      latestUpdate: snap.generatedAt,
      laborObservations: laborFiltered.length,
    },
    jobsByCountry,
    jobsByIndustry,
    topSkills,
    postingTrend,
    recentJobs: matched.slice(0, 10).map((j) => ({
      id: j.id,
      job_title: j.job_title,
      company_name: j.company_name,
      country_code: j.country_code,
      country_name: j.country_name,
      location: j.location,
      industry: j.industry,
      remote_type: j.remote_type,
      employment_type: j.employment_type,
      original_salary_text: j.original_salary_text,
      source_posted_at: j.source_posted_at,
      collected_at: j.collected_at,
      listing_status: j.listing_status,
      original_job_url: j.original_job_url,
      source_name: j.source_name,
    })),
    sourceHealth: snap.sourcesStatus.sources.map((s) => ({
      source_key: s.source_key,
      source_name: s.source_name,
      source_type: s.source_type,
      status: s.status,
      last_sync_at: s.last_sync_at,
    })),
  };
}

function buildGlobalMarket(snap: StaticSnapshot, sp: URLSearchParams): GlobalMarketResponse {
  const matched = filterJobs(snap.jobs, sp);
  const cMap = new Map<string, { country_code: string; country_name: string; count: number; remote_count: number }>();
  const dateMap = new Map<string, number>();
  const titleMap = new Map<string, { count: number; countries: Set<string> }>();

  for (const j of matched) {
    const c = cMap.get(j.country_code) || {
      country_code: j.country_code,
      country_name: j.country_name,
      count: 0,
      remote_count: 0,
    };
    c.count++;
    if (j.remote_type === 'Remote') c.remote_count++;
    cMap.set(j.country_code, c);

    const d = (j.source_posted_at || j.collected_at).slice(0, 10);
    dateMap.set(d, (dateMap.get(d) || 0) + 1);

    const t = titleMap.get(j.job_title) || { count: 0, countries: new Set<string>() };
    t.count++;
    t.countries.add(j.country_code);
    titleMap.set(j.job_title, t);
  }

  return {
    sampleSize: matched.length,
    byCountry: [...cMap.values()].sort((a, b) => b.count - a.count).slice(0, 12),
    byIndustry: countBy(matched, (j) => j.industry).slice(0, 12),
    byOccupation: countBy(matched, (j) => j.occupation).slice(0, 12),
    byRemoteType: countBy(matched, (j) => j.remote_type),
    byEmploymentType: countBy(matched, (j) => j.employment_type),
    byExperienceLevel: countBy(matched, (j) => j.experience_level),
    overTime: [...dateMap.entries()]
      .map(([date, count]) => ({ date, count }))
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-45),
    topTitles: [...titleMap.entries()]
      .map(([title, v]) => ({ title, count: v.count, countries: v.countries.size }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 15),
  };
}

function buildCountryComparison(snap: StaticSnapshot, sp: URLSearchParams): CountryComparisonResponse {
  const raw = sp.get('countries') || 'BGD,USA,GBR,DEU,CAN,AUS,IND';
  const codes = raw
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean)
    .slice(0, 7);
  const { rates, rateDate, sourceName } = getRatesMap(snap);

  const latestInd = (code: string, indCode: string) => {
    const rows = snap.laborIndicators.filter((l) => l.country_code === code && l.indicator_code === indCode);
    if (rows.length === 0) return null;
    const latest = rows[rows.length - 1];
    return { value: latest.value, year: latest.year, unit: latest.unit };
  };

  const countries = codes.map((code) => {
    const cJobs = snap.jobs.filter((j) => j.country_code === code);
    const activeAds = cJobs.filter((j) => j.listing_status === 'active').length;
    const historicalAds = cJobs.filter((j) => j.listing_status === 'historical').length;
    const remoteAds = cJobs.filter((j) => j.remote_type === 'Remote').length;
    const usdSals = cJobs
      .map((j) => toAnnualDisplay(j, 'USD', rates))
      .filter((v): v is number => v !== null)
      .sort((a, b) => a - b);

    const skillCounts = new Map<string, number>();
    for (const j of cJobs) {
      for (const s of j.skills) skillCounts.set(s, (skillCounts.get(s) || 0) + 1);
    }

    const nameRow =
      snap.filterOptions.countries.find((c) => c.country_code === code)?.country_name ||
      snap.laborIndicators.find((l) => l.country_code === code)?.country_name ||
      code;

    return {
      country_code: code,
      country_name: nameRow,
      region: COUNTRY_REGIONS[code] || 'International',
      officialLabor: {
        unemploymentRate: latestInd(code, 'SL.UEM.TOTL.ZS'),
        youthUnemployment: latestInd(code, 'SL.UEM.1524.ZS'),
        advancedEduUnemployment: latestInd(code, 'SL.UEM.ADVN.ZS'),
        laborParticipation: latestInd(code, 'SL.TLF.CACT.ZS'),
        employmentRatio: latestInd(code, 'SL.EMP.TOTL.SP.ZS'),
        totalLaborForce: latestInd(code, 'SL.TLF.TOTL.IN'),
        servicesShare: latestInd(code, 'SL.SRV.EMPL.ZS'),
        industryShare: latestInd(code, 'SL.IND.EMPL.ZS'),
        agricultureShare: latestInd(code, 'SL.AGR.EMPL.ZS'),
        gdpPerCapita: latestInd(code, 'NY.GDP.PCAP.CD'),
        internetUsers: latestInd(code, 'IT.NET.USER.ZS'),
      },
      jobAdvertisements: {
        totalAds: cJobs.length,
        activeAds,
        historicalAds,
        remoteAds,
        remoteSharePct: cJobs.length > 0 ? Number(((remoteAds / cJobs.length) * 100).toFixed(1)) : null,
        medianSalaryUsd: usdSals.length > 0 ? median(usdSals) : null,
        salarySampleSize: usdSals.length,
        topSkills: [...skillCounts.entries()]
          .map(([name, count]) => ({ name, count }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 6),
        topOccupations: countBy(cJobs, (j) => j.occupation).slice(0, 5),
      },
    };
  });

  const trendMap = new Map<number, { year: number; [code: string]: number }>();
  for (const l of snap.laborIndicators) {
    if (l.indicator_code !== 'SL.UEM.TOTL.ZS' || !codes.includes(l.country_code)) continue;
    const row = trendMap.get(l.year) || { year: l.year };
    row[l.country_code] = l.value;
    trendMap.set(l.year, row);
  }

  return {
    countries,
    worldwideRemoteOpenings: snap.jobs.filter((j) => j.country_code === 'WLD').length,
    unemploymentTrend: [...trendMap.values()].sort((a, b) => a.year - b.year),
    methodology: {
      officialSource: 'World Bank Open Data (WDI / ILO Modeled), U.S. Bureau of Labor Statistics (BLS), and Eurostat',
      jobAdsSources:
        'BDJobs.com (Bangladesh), SmartRecruiters (incl. Bangladesh), Jobicy, Remotive, Arbeitnow, Himalayas, RemoteOK, Working Nomads, We Work Remotely, Greenhouse, Lever, and Ashby',
      exchangeRateDate: rateDate,
      exchangeRateSource: sourceName,
      separationNote:
        'Official labor-market statistics represent national macroeconomic surveys and are displayed separately from collected job-advertisement counts.',
    },
  };
}

function buildSalaries(snap: StaticSnapshot, sp: URLSearchParams): SalaryAnalyticsResponse {
  const { rates, rateDate, sourceName } = getRatesMap(snap);
  const reqCur = (sp.get('currency') || 'USD').toUpperCase();
  const displayCurrency = rates[reqCur] ? reqCur : 'USD';
  const salaryPeriod = sp.get('salaryPeriod') || 'ALL';

  const matched = filterJobs(snap.jobs, sp);
  const withSalary = matched.filter(
    (j) =>
      j.salary_min !== null &&
      j.salary_currency !== null &&
      j.salary_period !== null &&
      (salaryPeriod === 'ALL' || j.salary_period === salaryPeriod)
  );

  const obs = withSalary
    .map((j) => {
      const mid = toAnnualDisplay(j, displayCurrency, rates);
      if (mid === null) return null;
      return { j, mid };
    })
    .filter((x): x is { j: SnapshotJob; mid: number } => x !== null);

  const sortedAll = obs.map((o) => o.mid).sort((a, b) => a - b);

  const agg = (keyFn: (j: SnapshotJob) => string): SalaryAggregate[] => {
    const map = new Map<string, number[]>();
    for (const o of obs) {
      const k = keyFn(o.j);
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(o.mid);
    }
    return [...map.entries()]
      .map(([name, vals]) => {
        const s = [...vals].sort((a, b) => a - b);
        return {
          name,
          sampleSize: s.length,
          min: s[0],
          p25: percentile(s, 25),
          median: median(s),
          p75: percentile(s, 75),
          max: s[s.length - 1],
        };
      })
      .sort((a, b) => b.median - a.median);
  };

  const distribution: Array<{ range: string; count: number }> = [];
  if (sortedAll.length > 0) {
    const minV = sortedAll[0];
    const maxV = sortedAll[sortedAll.length - 1];
    const buckets = 6;
    const step = Math.max(1, Math.ceil((maxV - minV) / buckets));
    for (let i = 0; i < buckets; i++) {
      const lo = minV + i * step;
      const hi = i === buckets - 1 ? maxV : lo + step - 1;
      const cnt = sortedAll.filter((v) => v >= lo && (i === buckets - 1 ? v <= hi : v <= hi)).length;
      const fmt = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : `${Math.round(n / 1000)}k`);
      distribution.push({ range: `${fmt(lo)}–${fmt(hi)}`, count: cnt });
    }
  }

  return {
    displayCurrency,
    totalJobsInScope: matched.length,
    validSalarySampleSize: obs.length,
    disclosureRatePct: matched.length > 0 ? Number(((obs.length / matched.length) * 100).toFixed(1)) : 0,
    summary: {
      min: sortedAll.length ? sortedAll[0] : null,
      p25: sortedAll.length ? percentile(sortedAll, 25) : null,
      median: sortedAll.length ? median(sortedAll) : null,
      p75: sortedAll.length ? percentile(sortedAll, 75) : null,
      max: sortedAll.length ? sortedAll[sortedAll.length - 1] : null,
    },
    byOccupation: agg((j) => j.occupation),
    byCountry: agg((j) => j.country_name),
    byIndustry: agg((j) => j.industry),
    byExperience: agg((j) => j.experience_level),
    distribution,
    periodBreakdown: countBy(obs, (o) => o.j.salary_period || 'annual').map((x) => ({
      period: x.name,
      count: x.count,
    })),
    currencyBreakdown: countBy(obs, (o) => o.j.salary_currency || 'USD').map((x) => ({
      currency: x.name,
      count: x.count,
    })),
    observations: obs.slice(0, 60).map(({ j, mid }) => ({
      id: j.id,
      job_title: j.job_title,
      company_name: j.company_name,
      country_name: j.country_name,
      occupation: j.occupation,
      experience_level: j.experience_level,
      original_salary: j.original_salary_text || `${j.salary_currency} ${j.salary_min}–${j.salary_max} (${j.salary_period})`,
      salary_currency: j.salary_currency || 'USD',
      salary_period: j.salary_period || 'annual',
      converted_annual_mid: mid,
      source_name: j.source_name,
      listing_status: j.listing_status,
    })),
    exchangeRateMeta: {
      rateDate,
      sourceName,
      availableCurrencies: Object.keys(rates).sort(),
      conversionNote: `Normalized to annualized ${displayCurrency} using ${sourceName} (${rateDate || 'latest'}). Original pay is preserved verbatim.`,
    },
  };
}

function buildSkills(snap: StaticSnapshot, sp: URLSearchParams): SkillsAnalyticsResponse {
  const matched = filterJobs(snap.jobs, sp);
  const eligible = matched.length;
  const skillStats = new Map<string, { count: number; countries: Set<string> }>();
  const catMentions = new Map<string, { mentions: number; jobs: Set<number> }>();
  const pairCounts = new Map<string, number>();

  for (const j of matched) {
    const uniq = [...new Set(j.skills)];
    for (const sk of uniq) {
      const entry = skillStats.get(sk) || { count: 0, countries: new Set<string>() };
      entry.count++;
      entry.countries.add(j.country_code);
      skillStats.set(sk, entry);

      const cat = snap.skillCatalog[sk]?.category || 'Technical';
      const cEntry = catMentions.get(cat) || { mentions: 0, jobs: new Set<number>() };
      cEntry.mentions++;
      cEntry.jobs.add(j.id);
      catMentions.set(cat, cEntry);
    }
    const sorted = [...uniq].sort();
    for (let i = 0; i < sorted.length; i++) {
      for (let k = i + 1; k < sorted.length; k++) {
        const key = `${sorted[i]}|||${sorted[k]}`;
        pairCounts.set(key, (pairCounts.get(key) || 0) + 1);
      }
    }
  }

  const ranking = [...skillStats.entries()]
    .map(([name, st]) => ({
      name,
      category: (snap.skillCatalog[name]?.category || 'Technical') as 'Technical' | 'Soft',
      taxonomy_source: snap.skillCatalog[name]?.taxonomy_source || 'O*NET / ESCO',
      count: st.count,
      country_count: st.countries.size,
      sharePct: eligible > 0 ? Number(((st.count / eligible) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.count - a.count);

  const compareRaw = (sp.get('compare') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 5);
  const selectedSkills = compareRaw.length > 0 ? compareRaw : ranking.slice(0, 4).map((r) => r.name);

  const topCountries = countBy(matched, (j) => j.country_name)
    .slice(0, 7)
    .map((c) => c.name);
  const skillByCountry = topCountries.map((cname) => {
    const row: { country_name: string; [k: string]: string | number } = { country_name: cname };
    const cJobs = matched.filter((j) => j.country_name === cname);
    for (const sk of selectedSkills) {
      row[sk] = cJobs.filter((j) => j.skills.includes(sk)).length;
    }
    return row;
  });

  const dateBuckets = [...new Set(matched.map((j) => (j.source_posted_at || j.collected_at).slice(0, 10)))]
    .sort()
    .slice(-20);
  const skillOverTime = dateBuckets.map((dt) => {
    const row: { date: string; [k: string]: string | number } = { date: dt };
    const dJobs = matched.filter((j) => (j.source_posted_at || j.collected_at).slice(0, 10) === dt);
    for (const sk of selectedSkills) {
      row[sk] = dJobs.filter((j) => j.skills.includes(sk)).length;
    }
    return row;
  });

  return {
    eligibleJobCount: eligible,
    selectedSkills,
    ranking,
    categorySplit: [...catMentions.entries()].map(([category, v]) => ({
      category,
      mentions: v.mentions,
      jobs_with_category: v.jobs.size,
    })),
    coOccurrence: [...pairCounts.entries()]
      .map(([k, pair_count]) => {
        const [skill_a, skill_b] = k.split('|||');
        return { skill_a, skill_b, pair_count };
      })
      .sort((a, b) => b.pair_count - a.pair_count)
      .slice(0, 14),
    skillByCountry,
    skillOverTime,
    methodologyNote:
      'Skills are extracted via deterministic word-boundary matching against 38 O*NET & ESCO aligned competencies across normalized job descriptions.',
  };
}

function buildEmployment(snap: StaticSnapshot, sp: URLSearchParams): EmploymentTrendsResponse {
  const countries = (sp.get('countries') || 'BGD,USA,GBR,DEU,IND')
    .split(',')
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean);
  const indicatorCode = sp.get('indicator') || 'SL.UEM.TOTL.ZS';
  const yearFrom = Number(sp.get('yearFrom') || 2012);
  const yearTo = Number(sp.get('yearTo') || 2025);

  const availMap = new Map<string, { indicator_code: string; indicator_name: string; unit: string }>();
  for (const row of snap.laborIndicators) {
    if (!availMap.has(row.indicator_code)) {
      availMap.set(row.indicator_code, {
        indicator_code: row.indicator_code,
        indicator_name: row.indicator_name,
        unit: row.unit,
      });
    }
  }

  const rows = snap.laborIndicators.filter(
    (l) =>
      l.indicator_code === indicatorCode &&
      countries.includes(l.country_code) &&
      l.year >= yearFrom &&
      l.year <= yearTo
  );

  const seriesMap = new Map<number, { year: number; [c: string]: number }>();
  const latestMap = new Map<string, SnapshotIndicator>();
  for (const r of rows) {
    const s = seriesMap.get(r.year) || { year: r.year };
    s[r.country_code] = r.value;
    seriesMap.set(r.year, s);
    const prev = latestMap.get(r.country_code);
    if (!prev || r.year > prev.year) latestMap.set(r.country_code, r);
  }

  return {
    indicator: availMap.get(indicatorCode) || null,
    availableIndicators: [...availMap.values()],
    series: [...seriesMap.values()].sort((a, b) => a.year - b.year),
    latestObservations: [...latestMap.values()].map((l) => ({
      country_code: l.country_code,
      country_name: l.country_name,
      year: l.year,
      value: l.value,
      unit: l.unit,
    })),
    tableRows: [...rows].sort((a, b) => b.year - a.year || a.country_code.localeCompare(b.country_code)),
    sourceInfo: {
      name: 'World Bank Open Data API (WDI / ILO Modeled), U.S. BLS & Eurostat',
      url: 'https://data.worldbank.org/',
      disclaimer:
        'Official macroeconomic series represent national labor-force surveys and are strictly separated from public job-board counts.',
    },
  };
}

function buildJobsList(snap: StaticSnapshot, sp: URLSearchParams): JobsListResponse {
  const matched = filterJobs(snap.jobs, sp);
  const sortBy = sp.get('sortBy') || 'posted';
  const sortDir = sp.get('sortDir') === 'asc' ? 1 : -1;

  const sorted = [...matched].sort((a, b) => {
    if (sortBy === 'title') return a.job_title.localeCompare(b.job_title) * sortDir;
    if (sortBy === 'company') return a.company_name.localeCompare(b.company_name) * sortDir;
    if (sortBy === 'country') return a.country_name.localeCompare(b.country_name) * sortDir;
    if (sortBy === 'salary') return ((a.salary_max ?? a.salary_min ?? 0) - (b.salary_max ?? b.salary_min ?? 0)) * sortDir;
    return (a.source_posted_at || a.collected_at).localeCompare(b.source_posted_at || b.collected_at) * sortDir;
  });

  const page = Math.max(1, Number(sp.get('page') || 1));
  const pageSize = Math.min(50, Math.max(5, Number(sp.get('pageSize') || 15)));
  const start = (page - 1) * pageSize;

  return {
    total: sorted.length,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(sorted.length / pageSize)),
    items: sorted.slice(start, start + pageSize),
  };
}

function buildJobDetail(snap: StaticSnapshot, id: number): JobDetailRecord {
  const job = snap.jobs.find((j) => j.id === id);
  if (!job) throw new Error('Job record not found.');
  return {
    ...job,
    skills: job.skills.map((name) => ({
      name,
      category: snap.skillCatalog[name]?.category || 'Technical',
      extraction_method: 'taxonomy_keyword_regex',
    })),
  };
}

function buildCareerAnalysis(
  snap: StaticSnapshot,
  body: { career: string; countryCode: string; experienceLevel: string; userSkills: string[] }
): CareerAnalysisResponse {
  const { career, countryCode, experienceLevel, userSkills } = body;
  const userSet = new Set(userSkills.map((s) => s.trim().toLowerCase()));

  const careerJobs = snap.jobs.filter(
    (j) =>
      (j.occupation === career || j.job_title.toLowerCase().includes(career.toLowerCase())) &&
      (experienceLevel === 'ALL' || j.experience_level === experienceLevel)
  );
  const localJobs =
    countryCode === 'ALL'
      ? careerJobs
      : countryCode === 'BGD_REMOTE'
        ? careerJobs.filter((j) => j.country_code === 'BGD' || j.country_code === 'WLD')
        : careerJobs.filter((j) => j.country_code === countryCode);

  const pool = localJobs.length >= 3 ? localJobs : careerJobs;
  const skillCounts = new Map<string, number>();
  for (const j of pool) {
    for (const sk of j.skills) skillCounts.set(sk, (skillCounts.get(sk) || 0) + 1);
  }

  let requiredSkills: CareerAnalysisResponse['requiredSkills'];
  let basisLabel: string;

  if (skillCounts.size >= 5) {
    basisLabel =
      localJobs.length >= 3
        ? `Derived from ${localJobs.length} matching ${countryCode} job advertisements`
        : `Derived from ${careerJobs.length} global job advertisements (insufficient local sample for ${countryCode})`;
    requiredSkills = [...skillCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([name, mentions]) => ({
        name,
        category: snap.skillCatalog[name]?.category || 'Technical',
        mentions,
        demandPct: Number(((mentions / pool.length) * 100).toFixed(1)),
        sourceBasis: 'observed_jobs',
        matched: userSet.has(name.toLowerCase()),
      }));
  } else {
    const baseline = CAREER_ONET_BASELINES[career] || CAREER_ONET_BASELINES['Data Analyst'];
    basisLabel = 'O*NET / ESCO Occupational Baseline (supplemented by observed ads)';
    requiredSkills = baseline.map((name) => ({
      name,
      category: snap.skillCatalog[name]?.category || 'Technical',
      mentions: skillCounts.get(name) || 0,
      demandPct: pool.length > 0 ? Number((((skillCounts.get(name) || 0) / pool.length) * 100).toFixed(1)) : null,
      sourceBasis: 'onet_baseline',
      matched: userSet.has(name.toLowerCase()),
    }));
  }

  const matchedSkills = requiredSkills.filter((s) => s.matched).map((s) => s.name);
  const missingSkills = requiredSkills.filter((s) => !s.matched).map((s) => s.name);
  const coveragePct = requiredSkills.length ? Number(((matchedSkills.length / requiredSkills.length) * 100).toFixed(1)) : 0;

  const demandByCountryMap = new Map<string, { country_code: string; country_name: string; count: number }>();
  for (const j of careerJobs) {
    const cur = demandByCountryMap.get(j.country_code) || {
      country_code: j.country_code,
      country_name: j.country_name,
      count: 0,
    };
    cur.count++;
    demandByCountryMap.set(j.country_code, cur);
  }

  return {
    career,
    countryCode,
    experienceLevel,
    basisLabel,
    matchingLocalJobs: localJobs.length,
    matchingGlobalJobs: careerJobs.length,
    requiredSkills,
    matchedSkills,
    missingSkills,
    prioritizedSkills: requiredSkills.filter((s) => !s.matched),
    coveragePct,
    formula: '(Matched Skills / Required Skills) × 100',
    disclaimer:
      'Skill coverage measures overlap with explicitly listed competencies in collected job descriptions and O*NET/ESCO standards.',
    demandByCountry: [...demandByCountryMap.values()].sort((a, b) => b.count - a.count).slice(0, 8),
  };
}

function buildInsights(snap: StaticSnapshot, sp: URLSearchParams): InsightsResponse {
  const overview = buildOverview(snap, sp);
  const country = sp.get('country') || 'ALL';
  const currency = country === 'BGD' || country === 'BGD_REMOTE' ? 'BDT' : 'USD';
  const salParams = new URLSearchParams(sp);
  salParams.set('currency', currency);
  const salaries = buildSalaries(snap, salParams);
  const skills = buildSkills(snap, sp);
  const periodStr = `Synced ${snap.generatedAt.slice(0, 10)}`;

  const insights: InsightsResponse['insights'] = [];

  if (skills.ranking.length >= 2 && overview.kpis.totalJobs > 0) {
    const top1 = skills.ranking[0];
    const top2 = skills.ranking[1];
    insights.push({
      id: 'top-demanded-skill',
      category: 'Skills Demand',
      headline: `${top1.name} leads explicit skill mentions at ${top1.sharePct}% of analyzed records`,
      observation: `${top1.name} appeared in ${top1.count.toLocaleString()} of ${overview.kpis.totalJobs.toLocaleString()} eligible job records (${top1.sharePct}%), followed by ${top2.name} at ${top2.count.toLocaleString()} records (${top2.sharePct}%).`,
      datasetAnalyzed: 'Normalized Job Advertisements & Extracted Skills',
      timePeriod: periodStr,
      sampleSize: overview.kpis.totalJobs,
      method: '(Matching job records mentioning skill / Total eligible job records) × 100',
      sourceReference: 'BDJobs.com (Bangladesh), SmartRecruiters, Jobicy, Remotive, Arbeitnow, Himalayas, RemoteOK, Working Nomads, We Work Remotely, Greenhouse, Lever, Ashby',
    });
  }

  if (overview.jobsByCountry.length > 0 && overview.kpis.totalJobs > 0) {
    const lead = overview.jobsByCountry[0];
    const share = Number(((lead.count / overview.kpis.totalJobs) * 100).toFixed(1));
    insights.push({
      id: 'country-concentration',
      category: 'Geographic Distribution',
      headline: `${lead.country_name} accounts for ${share}% of collected job advertisements`,
      observation: `${lead.country_name} represents ${lead.count.toLocaleString()} of ${overview.kpis.totalJobs.toLocaleString()} eligible listings across ${overview.kpis.jobCountriesCovered} geographic buckets.`,
      datasetAnalyzed: 'Collected Job Advertisements by Country',
      timePeriod: periodStr,
      sampleSize: overview.kpis.totalJobs,
      method: '(Listings in top country / Total eligible listings) × 100',
      sourceReference: 'Connected Live Public Job Board APIs',
    });
  }

  if (salaries.validSalarySampleSize > 0 && salaries.summary.median !== null) {
    const monthly = Math.round(salaries.summary.median / 12);
    insights.push({
      id: 'salary-benchmark',
      category: 'Compensation Transparency',
      headline: `Median disclosed annual pay stands at ${salaries.displayCurrency} ${salaries.summary.median.toLocaleString()} (~${monthly.toLocaleString()}/mo)`,
      observation: `Across ${salaries.validSalarySampleSize.toLocaleString()} validated salary disclosures (${salaries.disclosureRatePct}% of ${salaries.totalJobsInScope.toLocaleString()} listings), interquartile pay spans ${salaries.displayCurrency} ${(salaries.summary.p25 ?? 0).toLocaleString()} to ${(salaries.summary.p75 ?? 0).toLocaleString()}.`,
      datasetAnalyzed: 'Validated Disclosed Salaries (Normalized)',
      timePeriod: periodStr,
      sampleSize: salaries.validSalarySampleSize,
      method: '50th percentile (median) of validated annualized salary midpoints',
      sourceReference: `Public Job APIs + ${salaries.exchangeRateMeta.sourceName}`,
    });
  }

  const bgdUnemp = snap.laborIndicators.filter((l) => l.country_code === 'BGD' && l.indicator_code === 'SL.UEM.TOTL.ZS');
  if (bgdUnemp.length > 0) {
    const latest = bgdUnemp[bgdUnemp.length - 1];
    insights.push({
      id: 'bangladesh-official-labor',
      category: 'Official Bangladesh Labor Context',
      headline: `Bangladesh official unemployment rate recorded at ${latest.value.toFixed(2)}% (${latest.year})`,
      observation: `World Bank WDI / ILO modeled series tracks Bangladesh across 16 official labor indicators separately from live corporate and BDJobs vacancy streams.`,
      datasetAnalyzed: 'World Bank Open Data (WDI / ILO Modeled)',
      timePeriod: `${bgdUnemp[0].year}–${latest.year}`,
      sampleSize: bgdUnemp.length,
      method: 'Latest official annual observation (SL.UEM.TOTL.ZS)',
      sourceReference: 'World Bank Open Data API v2',
    });
  }

  return {
    generatedAt: snap.generatedAt,
    eligibleJobs: overview.kpis.totalJobs,
    insights,
  };
}

function readSavedCareers(): SavedCareerAnalysis[] {
  try {
    const raw = localStorage.getItem(SAVED_CAREERS_KEY);
    return raw ? (JSON.parse(raw) as SavedCareerAnalysis[]) : [];
  } catch {
    return [];
  }
}

function writeSavedCareers(items: SavedCareerAnalysis[]) {
  try {
    localStorage.setItem(SAVED_CAREERS_KEY, JSON.stringify(items));
  } catch {
    // ignore quota errors
  }
}

async function lookupEscoDirect(q: string): Promise<EscoLookupResponse> {
  const searchUrl = `https://ec.europa.eu/esco/api/search?text=${encodeURIComponent(q)}&type=occupation&language=en&limit=1`;
  const searchRes = await fetch(searchUrl, { headers: { Accept: 'application/json' } });
  if (!searchRes.ok) throw new Error(`ESCO search failed (${searchRes.status})`);
  const searchJson = (await searchRes.json()) as {
    _embedded?: { results?: Array<{ title?: string; uri?: string }> };
  };
  const top = searchJson._embedded?.results?.[0];
  if (!top?.uri) {
    return {
      query: q,
      occupationTitle: null,
      iscoGroup: null,
      description: null,
      escoUri: null,
      essentialSkills: [],
      optionalSkills: [],
      source: 'European Commission ESCO API',
    };
  }
  const detailRes = await fetch(
    `https://ec.europa.eu/esco/api/resource/occupation?uri=${encodeURIComponent(top.uri)}&language=en`,
    { headers: { Accept: 'application/json' } }
  );
  if (!detailRes.ok) throw new Error(`ESCO detail failed (${detailRes.status})`);
  const detail = (await detailRes.json()) as {
    title?: string;
    code?: string;
    description?: { en?: { literal?: string } };
    _links?: {
      hasEssentialSkill?: Array<{ title?: string }>;
      hasOptionalSkill?: Array<{ title?: string }>;
    };
  };
  return {
    query: q,
    occupationTitle: detail.title || top.title || q,
    iscoGroup: detail.code || null,
    description: detail.description?.en?.literal || null,
    escoUri: top.uri,
    essentialSkills: (detail._links?.hasEssentialSkill || []).map((s) => s.title || '').filter(Boolean).slice(0, 18),
    optionalSkills: (detail._links?.hasOptionalSkill || []).map((s) => s.title || '').filter(Boolean).slice(0, 18),
    source: 'European Commission ESCO API',
  };
}

export async function handleStaticApiRequest<T>(rawUrl: string, options?: RequestInit): Promise<T> {
  const method = (options?.method || 'GET').toUpperCase();
  const parsed = new URL(rawUrl, 'https://static.local');
  const pathname = parsed.pathname;
  const sp = parsed.searchParams;
  const body =
    typeof options?.body === 'string' && options.body.trim().length > 0
      ? (JSON.parse(options.body) as Record<string, unknown>)
      : {};

  if (pathname === '/api/esco/lookup') {
    const q = sp.get('q') || '';
    return (await lookupEscoDirect(q)) as unknown as T;
  }

  if (pathname === '/api/admin/status') {
    return {
      configuredViaEnv: false,
      claimedInDb: false,
      needsInitialClaim: false,
      authenticated: false,
    } as unknown as T;
  }

  if (pathname === '/api/ai/status') {
    return { configured: false, model: 'gemini-4-hydrogen' } as unknown as T;
  }

  if (pathname.startsWith('/api/ai/')) {
    throw new Error(
      'Interactive Gemini synthesis requires the Node.js server backend (run locally with `npm run dev` or connect VITE_API_BASE_URL). All charts, filters, BDT/USD salaries, World Bank trends, and exports are live in static mode.'
    );
  }

  if (pathname === '/api/sync' || pathname === '/api/import/csv' || pathname.startsWith('/api/admin/')) {
    throw new Error(
      'Live manual sync and CSV import require the Node.js backend server. On GitHub Pages, data refreshes automatically every day via GitHub Actions.'
    );
  }

  const snap = await loadSnapshot();

  if (pathname === '/api/filters') return snap.filterOptions as unknown as T;
  if (pathname === '/api/overview') return buildOverview(snap, sp) as unknown as T;
  if (pathname === '/api/analytics/global') return buildGlobalMarket(snap, sp) as unknown as T;
  if (pathname === '/api/analytics/countries') return buildCountryComparison(snap, sp) as unknown as T;
  if (pathname === '/api/analytics/salaries') return buildSalaries(snap, sp) as unknown as T;
  if (pathname === '/api/analytics/skills') return buildSkills(snap, sp) as unknown as T;
  if (pathname === '/api/analytics/employment') return buildEmployment(snap, sp) as unknown as T;
  if (pathname === '/api/jobs') return buildJobsList(snap, sp) as unknown as T;

  const jobDetailMatch = pathname.match(/^\/api\/jobs\/(\d+)$/);
  if (jobDetailMatch) {
    return buildJobDetail(snap, Number(jobDetailMatch[1])) as unknown as T;
  }

  if (pathname === '/api/career/analyze' && method === 'POST') {
    return buildCareerAnalysis(snap, {
      career: String(body.career || 'Data Analyst'),
      countryCode: String(body.countryCode || 'ALL'),
      experienceLevel: String(body.experienceLevel || 'ALL'),
      userSkills: Array.isArray(body.userSkills) ? (body.userSkills as string[]) : [],
    }) as unknown as T;
  }

  if (pathname === '/api/career/saved' && method === 'GET') {
    return { items: readSavedCareers() } as unknown as T;
  }

  if (pathname === '/api/career/saved' && method === 'POST') {
    const analysis = buildCareerAnalysis(snap, {
      career: String(body.career || 'Data Analyst'),
      countryCode: String(body.countryCode || 'ALL'),
      experienceLevel: String(body.experienceLevel || 'ALL'),
      userSkills: Array.isArray(body.userSkills) ? (body.userSkills as string[]) : [],
    });
    const list = readSavedCareers();
    const item: SavedCareerAnalysis = {
      id: Date.now(),
      career: analysis.career,
      country_code: analysis.countryCode,
      experience_level: analysis.experienceLevel,
      user_skills: Array.isArray(body.userSkills) ? (body.userSkills as string[]) : [],
      matched_count: analysis.matchedSkills.length,
      required_count: analysis.requiredSkills.length,
      coverage_pct: analysis.coveragePct,
      created_at: new Date().toISOString(),
    };
    writeSavedCareers([item, ...list].slice(0, 25));
    return { ...item, analysis } as unknown as T;
  }

  const delSavedMatch = pathname.match(/^\/api\/career\/saved\/(\d+)$/);
  if (delSavedMatch && method === 'DELETE') {
    const id = Number(delSavedMatch[1]);
    writeSavedCareers(readSavedCareers().filter((x) => x.id !== id));
    return { ok: true } as unknown as T;
  }

  if (pathname === '/api/insights') return buildInsights(snap, sp) as unknown as T;

  if (pathname === '/api/sources' || pathname === '/api/sync/status') {
    return {
      ...snap.sourcesStatus,
      syncInProgress: false,
      autoSync: snap.autoSync,
    } as unknown as T;
  }

  throw new Error(`Unsupported static route: ${pathname}`);
}
