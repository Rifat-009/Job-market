import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { db, initializeDatabase } from './server/db.ts';
import {
  claimInitialAdminPasscode,
  extractBearerToken,
  getAdminAuthStatus,
  isValidAdminToken,
  requireAdminAuth,
  revokeSessionToken,
  verifyAdminLogin,
} from './server/lib/security.ts';
import {
  analyzeCareerSkills,
  deleteSavedCareerAnalysis,
  exportJobsCsv,
  exportJobsExcel,
  getCalculatedInsights,
  getCountryComparisonAnalytics,
  getEmploymentTrends,
  getFilterOptions,
  getGlobalMarketAnalytics,
  getJobById,
  getJobsList,
  getOverviewAnalytics,
  getSalaryAnalytics,
  getSkillsAnalytics,
  getSourcesAndSyncStatus,
  listSavedCareerAnalyses,
  saveCareerAnalysis,
  type JobFilterParams,
} from './server/services/analytics.ts';
import {
  getAutoSyncScheduleInfo,
  getIsSyncInProgress,
  importHistoricalCsv,
  lookupEscoOccupation,
  runSyncByKey,
  startAutoSyncScheduler,
  syncMissingFreeSources,
} from './server/services/connectors.ts';
import {
  askMarketQuestion,
  GeminiServiceError,
  generateCareerRoadmap,
  generateMarketBrief,
  getGeminiStatus,
} from './server/services/gemini.ts';

initializeDatabase();

const app = express();
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

app.set('trust proxy', 1);
app.use(express.json({ limit: '2.5mb' }));

// Security headers (iframe-compatible)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const JobFilterSchema = z.object({
  search: z.string().max(120).optional(),
  country: z.string().max(16).optional(),
  industry: z.string().max(80).optional(),
  occupation: z.string().max(80).optional(),
  employmentType: z.string().max(40).optional(),
  experienceLevel: z.string().max(40).optional(),
  remoteType: z.string().max(30).optional(),
  source: z.string().max(40).optional(),
  listingStatus: z.string().max(30).optional(),
  skill: z.string().max(60).optional(),
  dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal('')),
  dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal('')),
});

function parseFilters(query: Record<string, unknown>): JobFilterParams {
  const parsed = JobFilterSchema.safeParse(query);
  if (!parsed.success) return {};
  const d = parsed.data;
  return {
    search: d.search || undefined,
    country: d.country || undefined,
    industry: d.industry || undefined,
    occupation: d.occupation || undefined,
    employmentType: d.employmentType || undefined,
    experienceLevel: d.experienceLevel || undefined,
    remoteType: d.remoteType || undefined,
    source: d.source || undefined,
    listingStatus: d.listingStatus || undefined,
    skill: d.skill || undefined,
    dateFrom: d.dateFrom || undefined,
    dateTo: d.dateTo || undefined,
  };
}

// ---------- Public Analytics & Data API Routes ----------

app.get('/api/health', (_req, res) => {
  const counts = db
    .prepare('SELECT (SELECT COUNT(*) FROM jobs) AS jobs, (SELECT COUNT(*) FROM labor_indicators) AS indicators')
    .get() as { jobs: number; indicators: number };
  res.json({ ok: true, syncInProgress: getIsSyncInProgress(), autoSync: getAutoSyncScheduleInfo(), ...counts });
});

app.get('/api/filters', (_req, res) => {
  res.json(getFilterOptions());
});

app.get('/api/countries', (_req, res) => {
  res.json(getFilterOptions().countries);
});

app.get('/api/industries', (_req, res) => {
  res.json(getFilterOptions().industries);
});

app.get('/api/skills', (_req, res) => {
  res.json(getFilterOptions().skills);
});

app.get('/api/overview', (req, res) => {
  const filters = parseFilters(req.query as Record<string, unknown>);
  res.json({
    ...getOverviewAnalytics(filters),
    syncInProgress: getIsSyncInProgress(),
    autoSync: getAutoSyncScheduleInfo(),
  });
});

app.get('/api/analytics/global', (req, res) => {
  const filters = parseFilters(req.query as Record<string, unknown>);
  res.json(getGlobalMarketAnalytics(filters));
});

app.get('/api/analytics/countries', (req, res) => {
  const raw = typeof req.query.countries === 'string' ? req.query.countries : '';
  const codes = raw
    .split(',')
    .map((c) => c.trim().toUpperCase())
    .filter((c) => /^[A-Z]{2,6}$/.test(c))
    .slice(0, 7);
  res.json(getCountryComparisonAnalytics(codes));
});

app.get('/api/analytics/salaries', (req, res) => {
  const filters = parseFilters(req.query as Record<string, unknown>);
  const displayCurrency = typeof req.query.currency === 'string' && /^[A-Za-z]{3}$/.test(req.query.currency)
    ? req.query.currency.toUpperCase()
    : 'USD';
  const salaryPeriodFilter = typeof req.query.salaryPeriod === 'string' ? req.query.salaryPeriod : 'ALL';
  res.json(getSalaryAnalytics({ ...filters, displayCurrency, salaryPeriodFilter }));
});

app.get('/api/analytics/skills', (req, res) => {
  const filters = parseFilters(req.query as Record<string, unknown>);
  const compareRaw = typeof req.query.compare === 'string' ? req.query.compare : '';
  const compareSkills = compareRaw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    .slice(0, 5);
  res.json(getSkillsAnalytics({ ...filters, compareSkills }));
});

app.get('/api/analytics/employment', (req, res) => {
  const rawCountries = typeof req.query.countries === 'string' ? req.query.countries : 'BGD,USA,GBR,DEU,IND';
  const countries = rawCountries
    .split(',')
    .map((c) => c.trim().toUpperCase())
    .filter((c) => /^[A-Z]{3}$/.test(c))
    .slice(0, 7);
  const indicatorCode =
    typeof req.query.indicator === 'string' && /^[A-Z0-9._-]+$/.test(req.query.indicator)
      ? req.query.indicator
      : 'SL.UEM.TOTL.ZS';
  const yearFrom = Math.max(2000, Math.min(2025, Number(req.query.yearFrom) || 2012));
  const yearTo = Math.max(yearFrom, Math.min(2026, Number(req.query.yearTo) || 2025));

  res.json(getEmploymentTrends({ countries, indicatorCode, yearFrom, yearTo }));
});

app.get('/api/insights', (req, res) => {
  const filters = parseFilters(req.query as Record<string, unknown>);
  res.json(getCalculatedInsights(filters));
});

app.get('/api/jobs', (req, res) => {
  const filters = parseFilters(req.query as Record<string, unknown>);
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(100, Math.max(5, Number(req.query.pageSize) || 15));
  const sortBy = typeof req.query.sortBy === 'string' ? req.query.sortBy : 'date';
  const sortDir = req.query.sortDir === 'asc' ? 'asc' : 'desc';
  res.json(getJobsList({ ...filters, page, pageSize, sortBy, sortDir }));
});

app.get('/api/jobs/export', (req, res) => {
  const filters = parseFilters(req.query as Record<string, unknown>);
  const format = typeof req.query.format === 'string' ? req.query.format.toLowerCase() : 'csv';
  const dateStamp = new Date().toISOString().slice(0, 10);
  if (format === 'excel' || format === 'xls') {
    const xml = exportJobsExcel(filters);
    res.setHeader('Content-Type', 'application/vnd.ms-excel; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="job-market-export-${dateStamp}.xls"`);
    res.send(xml);
    return;
  }
  const csv = exportJobsCsv(filters);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="job-market-export-${dateStamp}.csv"`);
  res.send(csv);
});

app.get('/api/jobs/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid job record ID.' });
    return;
  }
  const job = getJobById(id);
  if (!job) {
    res.status(404).json({ error: 'Job record not found.' });
    return;
  }
  res.json(job);
});

// Career Skills Analyzer
const CareerAnalyzeSchema = z.object({
  career: z.string().min(2).max(80),
  countryCode: z.string().max(16).default('ALL'),
  experienceLevel: z.string().max(30).default('ALL'),
  userSkills: z.array(z.string().max(60)).max(50).default([]),
});

app.get('/api/career/analyze', (req, res) => {
  const career = typeof req.query.career === 'string' && req.query.career.trim() ? req.query.career.trim() : 'Data Analyst';
  const countryCode = typeof req.query.country === 'string' && req.query.country.trim() ? req.query.country.trim().toUpperCase() : 'ALL';
  const experienceLevel = typeof req.query.experienceLevel === 'string' && req.query.experienceLevel.trim() ? req.query.experienceLevel.trim() : 'ALL';
  const skillsRaw = typeof req.query.skills === 'string' ? req.query.skills : '';
  const userSkills = skillsRaw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 50);

  res.json(analyzeCareerSkills({ career, countryCode, experienceLevel, userSkills }));
});

app.post('/api/career/analyze', (req, res) => {
  const parsed = CareerAnalyzeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid career analysis request.', details: parsed.error.flatten() });
    return;
  }
  res.json(analyzeCareerSkills(parsed.data));
});

app.get('/api/career/saved', (_req, res) => {
  res.json({ items: listSavedCareerAnalyses() });
});

app.post('/api/career/saved', (req, res) => {
  const parsed = CareerAnalyzeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid saved career payload.' });
    return;
  }
  const analysis = analyzeCareerSkills(parsed.data);
  const saved = saveCareerAnalysis({
    career: analysis.career,
    countryCode: analysis.countryCode,
    experienceLevel: analysis.experienceLevel,
    userSkills: parsed.data.userSkills,
    matchedCount: analysis.matchedSkills.length,
    requiredCount: analysis.requiredSkills.length,
    coveragePct: analysis.coveragePct,
  });
  res.status(201).json({ ...saved, analysis });
});

app.delete('/api/career/saved/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid saved analysis ID.' });
    return;
  }
  const deleted = deleteSavedCareerAnalysis(id);
  if (!deleted) {
    res.status(404).json({ error: 'Saved analysis not found.' });
    return;
  }
  res.json({ ok: true });
});

// Live European Commission ESCO Occupation & Essential Skills Lookup
const EscoQuerySchema = z.object({
  q: z.string().trim().min(2).max(80),
});

app.get('/api/esco/lookup', async (req, res) => {
  const parsed = EscoQuerySchema.safeParse({ q: typeof req.query.q === 'string' ? req.query.q : '' });
  if (!parsed.success) {
    res.status(400).json({ error: 'Query parameter q must be between 2 and 80 characters.' });
    return;
  }
  try {
    const result = await lookupEscoOccupation(parsed.data.q);
    res.json(result);
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to reach European Commission ESCO API.',
    });
  }
});

// ---------- Server-Side Gemini Analytics Synthesis (Database-Grounded) ----------

app.get('/api/ai/status', (_req, res) => {
  res.json(getGeminiStatus());
});

const MarketBriefSchema = z.object({
  country: z.string().max(16).optional(),
  industry: z.string().max(80).optional(),
});

app.post('/api/ai/market-brief', async (req, res) => {
  const parsed = MarketBriefSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid filter parameters for market brief.' });
    return;
  }
  try {
    const brief = await generateMarketBrief({
      country: parsed.data.country && parsed.data.country !== 'ALL' ? parsed.data.country : undefined,
      industry: parsed.data.industry && parsed.data.industry !== 'ALL' ? parsed.data.industry : undefined,
    });
    res.json(brief);
  } catch (err) {
    const status = err instanceof GeminiServiceError ? err.statusCode : 502;
    res.status(status).json({
      error: err instanceof Error ? err.message : 'Failed to generate market brief.',
    });
  }
});

app.post('/api/ai/career-roadmap', async (req, res) => {
  const parsed = CareerAnalyzeSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid career roadmap input parameters.' });
    return;
  }
  try {
    const roadmap = await generateCareerRoadmap(parsed.data);
    res.json(roadmap);
  } catch (err) {
    const status = err instanceof GeminiServiceError ? err.statusCode : 502;
    res.status(status).json({
      error: err instanceof Error ? err.message : 'Failed to generate career roadmap.',
    });
  }
});

const AskMarketSchema = z.object({
  question: z.string().trim().min(4).max(320),
  country: z.string().max(16).optional(),
  industry: z.string().max(80).optional(),
});

app.post('/api/ai/ask', async (req, res) => {
  const parsed = AskMarketSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a question between 4 and 320 characters.' });
    return;
  }
  try {
    const result = await askMarketQuestion(parsed.data);
    res.json(result);
  } catch (err) {
    const status = err instanceof GeminiServiceError ? err.statusCode : 502;
    res.status(status).json({
      error: err instanceof Error ? err.message : 'Failed to answer labor-market question.',
    });
  }
});

app.get('/api/sources', (_req, res) => {
  res.json({
    ...getSourcesAndSyncStatus(),
    syncInProgress: getIsSyncInProgress(),
    autoSync: getAutoSyncScheduleInfo(),
  });
});

app.get('/api/sync/status', (_req, res) => {
  res.json({
    ...getSourcesAndSyncStatus(),
    syncInProgress: getIsSyncInProgress(),
    autoSync: getAutoSyncScheduleInfo(),
  });
});

// ---------- Admin Auth & Protected Data Operations ----------

app.get('/api/admin/status', (req, res) => {
  const token = extractBearerToken(req);
  res.json({
    ...getAdminAuthStatus(),
    authenticated: isValidAdminToken(token),
  });
});

app.post('/api/admin/claim', (req, res) => {
  const parsed = z.object({ passcode: z.string().min(6).max(128) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Passcode must be between 6 and 128 characters.' });
    return;
  }
  const result = claimInitialAdminPasscode(parsed.data.passcode);
  if (!result.ok) {
    res.status(409).json({ error: result.error });
    return;
  }
  res.status(201).json({ ok: true, token: result.token });
});

app.post('/api/admin/login', (req, res) => {
  const parsed = z.object({ passcode: z.string().min(1).max(128) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Passcode is required.' });
    return;
  }
  const result = verifyAdminLogin(parsed.data.passcode);
  if (!result.ok) {
    res.status(401).json({ error: result.error });
    return;
  }
  res.json({ ok: true, token: result.token });
});

app.post('/api/admin/logout', (req, res) => {
  revokeSessionToken(extractBearerToken(req));
  res.json({ ok: true });
});

const SyncRequestSchema = z.object({
  sourceKey: z.enum([
    'all',
    'worldbank',
    'bls',
    'eurostat',
    'frankfurter',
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
    'adzuna',
    'usajobs',
  ]),
});

app.post('/api/sync', requireAdminAuth, async (req, res) => {
  const parsed = SyncRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid sourceKey parameter.' });
    return;
  }
  const results = await runSyncByKey(parsed.data.sourceKey);
  res.json({ ok: true, results });
});

const CsvImportSchema = z.object({
  datasetLabel: z.string().min(2).max(80),
  csvContent: z.string().min(10).max(2_000_000),
});

app.post('/api/import/csv', requireAdminAuth, (req, res) => {
  const parsed = CsvImportSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid CSV upload payload. Must be valid CSV text under 2 MB.' });
    return;
  }
  const result = importHistoricalCsv(parsed.data.csvContent, parsed.data.datasetLabel);
  if (result.status === 'error') {
    res.status(400).json({ error: result.errorMessage || 'CSV import failed.', result });
    return;
  }
  res.status(201).json({ ok: true, result });
});

// JSON 404 fallback for unknown /api routes
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// ---------- Frontend Serving (Vite Dev Middleware or Production Dist) ----------

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Production build not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Job Market Intelligence server listening on http://0.0.0.0:${PORT}`);
    // Start autonomous periodic real-world data synchronization scheduler
    startAutoSyncScheduler();

    const syncOnStartup = (process.env.SYNC_ON_STARTUP || 'true').toLowerCase() !== 'false';
    const stats = db
      .prepare('SELECT (SELECT COUNT(*) FROM jobs) AS jobs, (SELECT COUNT(*) FROM labor_indicators) AS indicators')
      .get() as { jobs: number; indicators: number };
    if (stats.jobs === 0 || stats.indicators === 0) {
      console.log('Database empty on startup — running initial live public API synchronization...');
      void runSyncByKey('all')
        .then((results) => {
          const summary = results.map((r) => `${r.sourceKey}:${r.status}(+${r.recordsInserted})`).join(', ');
          console.log(`Initial synchronization completed: ${summary}`);
        })
        .catch((err) => {
          console.error('Initial synchronization error:', err);
        });
    } else if (syncOnStartup) {
      void syncMissingFreeSources()
        .then((results) => {
          if (results.length > 0) {
            const summary = results.map((r) => `${r.sourceKey}:${r.status}(+${r.recordsInserted})`).join(', ');
            console.log(`Auto-synced free public APIs on startup: ${summary}`);
          }
        })
        .catch((err) => {
          console.error('Auto-sync missing free sources error:', err);
        });
    }
  });
}

void startServer();
