export type PageId =
  | 'overview'
  | 'global-market'
  | 'country-comparison'
  | 'salary-analytics'
  | 'skills-analytics'
  | 'job-explorer'
  | 'career-analyzer'
  | 'employment-trends'
  | 'insights'
  | 'data-sources'
  | 'about';

export interface FilterOptionsResponse {
  countries: Array<{
    country_code: string;
    country_name: string;
    region: string;
    job_count: number;
    indicator_count: number;
  }>;
  industries: Array<{ name: string; count: number }>;
  occupations: Array<{ name: string; count: number }>;
  skills: Array<{ name: string; category: 'Technical' | 'Soft'; count: number }>;
  sources: Array<{
    source_key: string;
    source_name: string;
    source_type: string;
    status: string;
    last_sync_at: string | null;
  }>;
}

export interface AutoSyncInfo {
  enabled: boolean;
  intervalMinutes: number;
  lastSyncAt: string | null;
  nextScheduledSyncAt: string | null;
  activeFreeSourcesCount: number;
}

export interface OverviewResponse {
  syncInProgress: boolean;
  autoSync?: AutoSyncInfo;
  kpis: {
    totalJobs: number;
    activeJobs: number;
    historicalJobs: number;
    jobsWithSalary: number;
    countriesCovered: number;
    jobCountriesCovered: number;
    laborCountriesCovered: number;
    industriesCovered: number;
    uniqueSkillsIdentified: number;
    topSkill: { name: string; count: number; sharePct: number } | null;
    latestUpdate: string | null;
    laborObservations: number;
  };
  jobsByCountry: Array<{ country_code: string; country_name: string; count: number }>;
  jobsByIndustry: Array<{ name: string; count: number }>;
  topSkills: Array<{ name: string; category: string; count: number; sharePct: number }>;
  postingTrend: Array<{ date: string; count: number }>;
  recentJobs: Array<{
    id: number;
    job_title: string;
    company_name: string;
    country_code: string;
    country_name: string;
    location: string | null;
    industry: string;
    remote_type: string;
    employment_type: string;
    original_salary_text: string | null;
    source_posted_at: string | null;
    collected_at: string;
    listing_status: string;
    original_job_url: string | null;
    source_name: string;
  }>;
  sourceHealth: Array<{
    source_key: string;
    source_name: string;
    source_type: string;
    status: string;
    last_sync_at: string | null;
  }>;
}

export interface GlobalMarketResponse {
  sampleSize: number;
  byCountry: Array<{ country_code: string; country_name: string; count: number; remote_count: number }>;
  byIndustry: Array<{ name: string; count: number }>;
  byOccupation: Array<{ name: string; count: number }>;
  byRemoteType: Array<{ name: string; count: number }>;
  byEmploymentType: Array<{ name: string; count: number }>;
  byExperienceLevel: Array<{ name: string; count: number }>;
  overTime: Array<{ date: string; count: number }>;
  topTitles: Array<{ title: string; count: number; countries: number }>;
}

export interface CountryComparisonItem {
  country_code: string;
  country_name: string;
  region: string;
  officialLabor: {
    unemploymentRate: { value: number; year: number; unit: string } | null;
    youthUnemployment: { value: number; year: number; unit: string } | null;
    advancedEduUnemployment?: { value: number; year: number; unit: string } | null;
    laborParticipation: { value: number; year: number; unit: string } | null;
    employmentRatio: { value: number; year: number; unit: string } | null;
    totalLaborForce?: { value: number; year: number; unit: string } | null;
    servicesShare: { value: number; year: number; unit: string } | null;
    industryShare: { value: number; year: number; unit: string } | null;
    agricultureShare: { value: number; year: number; unit: string } | null;
    gdpPerCapita?: { value: number; year: number; unit: string } | null;
    internetUsers?: { value: number; year: number; unit: string } | null;
  };
  jobAdvertisements: {
    totalAds: number;
    activeAds: number;
    historicalAds: number;
    remoteAds: number;
    remoteSharePct: number | null;
    medianSalaryUsd: number | null;
    salarySampleSize: number;
    topSkills: Array<{ name: string; count: number }>;
    topOccupations: Array<{ name: string; count: number }>;
  };
}

export interface CountryComparisonResponse {
  countries: CountryComparisonItem[];
  worldwideRemoteOpenings: number;
  unemploymentTrend: Array<{ year: number; [code: string]: number }>;
  methodology: {
    officialSource: string;
    jobAdsSources: string;
    exchangeRateDate: string | null;
    exchangeRateSource: string;
    separationNote: string;
  };
}

export interface SalaryAggregate {
  name: string;
  sampleSize: number;
  min: number;
  p25: number;
  median: number;
  p75: number;
  max: number;
}

export interface SalaryAnalyticsResponse {
  displayCurrency: string;
  totalJobsInScope: number;
  validSalarySampleSize: number;
  disclosureRatePct: number;
  summary: {
    min: number | null;
    p25: number | null;
    median: number | null;
    p75: number | null;
    max: number | null;
  };
  byOccupation: SalaryAggregate[];
  byCountry: SalaryAggregate[];
  byIndustry: SalaryAggregate[];
  byExperience: SalaryAggregate[];
  distribution: Array<{ range: string; count: number }>;
  periodBreakdown: Array<{ period: string; count: number }>;
  currencyBreakdown: Array<{ currency: string; count: number }>;
  observations: Array<{
    id: number;
    job_title: string;
    company_name: string;
    country_name: string;
    occupation: string;
    experience_level: string;
    original_salary: string;
    salary_currency: string;
    salary_period: string;
    converted_annual_mid: number;
    source_name: string;
    listing_status: string;
  }>;
  exchangeRateMeta: {
    rateDate: string | null;
    sourceName: string;
    availableCurrencies: string[];
    conversionNote: string;
  };
}

export interface SkillsAnalyticsResponse {
  eligibleJobCount: number;
  selectedSkills: string[];
  ranking: Array<{
    name: string;
    category: 'Technical' | 'Soft';
    taxonomy_source: string;
    count: number;
    country_count: number;
    sharePct: number;
  }>;
  categorySplit: Array<{ category: string; mentions: number; jobs_with_category: number }>;
  coOccurrence: Array<{ skill_a: string; skill_b: string; pair_count: number }>;
  skillByCountry: Array<{ country_name: string; [skill: string]: string | number }>;
  skillOverTime: Array<{ date: string; [skill: string]: string | number }>;
  methodologyNote: string;
}

export interface JobRecord {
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
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string | null;
  salary_period: string | null;
  original_salary_text: string | null;
  original_job_url: string | null;
  source_posted_at: string | null;
  collected_at: string;
  listing_status: 'active' | 'historical' | 'unverified';
  source_key: string;
  source_name: string;
  skills: string[];
}

export interface JobDetailRecord extends Omit<JobRecord, 'skills'> {
  description: string | null;
  attribution: string;
  documentation_url: string;
  last_verified_at: string | null;
  raw_record_reference: string | null;
  skills: Array<{ name: string; category: string; extraction_method: string }>;
}

export interface JobsListResponse {
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  items: JobRecord[];
}

export interface CareerAnalysisResponse {
  career: string;
  countryCode: string;
  experienceLevel: string;
  basisLabel: string;
  matchingLocalJobs: number;
  matchingGlobalJobs: number;
  requiredSkills: Array<{
    name: string;
    category: string;
    mentions: number;
    demandPct: number | null;
    sourceBasis: 'observed_jobs' | 'onet_baseline';
    matched: boolean;
  }>;
  matchedSkills: string[];
  missingSkills: string[];
  prioritizedSkills: Array<{
    name: string;
    category: string;
    mentions: number;
    demandPct: number | null;
    sourceBasis: 'observed_jobs' | 'onet_baseline';
    matched: boolean;
  }>;
  coveragePct: number;
  formula: string;
  disclaimer: string;
  demandByCountry: Array<{ country_code: string; country_name: string; count: number }>;
}

export interface EscoLookupResponse {
  query: string;
  occupationTitle: string | null;
  iscoGroup: string | null;
  description: string | null;
  escoUri: string | null;
  essentialSkills: string[];
  optionalSkills: string[];
  source: string;
}

export interface SavedCareerAnalysis {
  id: number;
  career: string;
  country_code: string;
  experience_level: string;
  user_skills: string[];
  matched_count: number;
  required_count: number;
  coverage_pct: number;
  created_at: string;
}

export interface EmploymentTrendsResponse {
  indicator: { indicator_code: string; indicator_name: string; unit: string } | null;
  availableIndicators: Array<{ indicator_code: string; indicator_name: string; unit: string }>;
  series: Array<{ year: number; [country: string]: number }>;
  latestObservations: Array<{
    country_code: string;
    country_name: string;
    year: number;
    value: number;
    unit: string;
  }>;
  tableRows: Array<{
    country_code: string;
    country_name: string;
    indicator_code: string;
    indicator_name: string;
    year: number;
    value: number;
    unit: string;
    updated_at: string;
  }>;
  sourceInfo: {
    name: string;
    url: string;
    disclaimer: string;
  };
}

export interface InsightsResponse {
  generatedAt: string;
  eligibleJobs: number;
  insights: Array<{
    id: string;
    category: string;
    headline: string;
    observation: string;
    datasetAnalyzed: string;
    timePeriod: string;
    sampleSize: number;
    method: string;
    sourceReference: string;
  }>;
}

export interface SourcesStatusResponse {
  syncInProgress: boolean;
  autoSync?: AutoSyncInfo;
  sources: Array<{
    id: number;
    source_key: string;
    source_name: string;
    provider: string;
    source_type: string;
    documentation_url: string;
    license_info: string;
    attribution: string;
    country_coverage: string;
    data_fields: string;
    limitations: string;
    data_period: string;
    enabled: number;
    status: string;
    last_sync_at: string | null;
    stored_job_count: number;
    stored_indicator_count: number;
  }>;
  recentLogs: Array<{
    id: number;
    source_key: string;
    source_name: string;
    started_at: string;
    finished_at: string | null;
    records_received: number;
    records_inserted: number;
    records_updated: number;
    records_rejected: number;
    status: string;
    error_message: string | null;
  }>;
  exchangeRates: {
    rateDate: string | null;
    sourceName: string;
    count: number;
  };
}

export interface MarketBriefResponse {
  generatedAt: string;
  model: string;
  scopeLabel: string;
  sampleSize: number;
  executiveSummary: string;
  keyOpportunities: string[];
  compensationTakeaway: string;
  skillPriorities: string[];
  risksAndCaveats: string;
}

export interface CareerRoadmapResponse {
  generatedAt: string;
  model: string;
  career: string;
  countryCode: string;
  coveragePct: number;
  readinessAssessment: string;
  priorityMilestones: Array<{
    phase: string;
    focusSkills: string[];
    actionPlan: string;
    portfolioDeliverable: string;
  }>;
  marketStrategy: string;
  interviewTopics: string[];
}

export interface MarketQuestionResponse {
  generatedAt: string;
  model: string;
  question: string;
  answer: string;
  citedMetrics: string[];
  scopeSampleSize: number;
}

