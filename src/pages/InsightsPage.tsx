import { useCallback, useEffect, useState } from 'react';
import { Loader2, Send, Sparkles } from 'lucide-react';
import {
  EmptyState,
  ErrorBanner,
  ExportButton,
  ExportExcelButton,
  FilterSelect,
  LoadingSkeleton,
  PageHeader,
} from '../components/ui/DataPrimitives';
import { apiFetch, buildQueryString, downloadCsvFile, downloadExcelFile, formatDateTime } from '../lib/api';
import type {
  FilterOptionsResponse,
  InsightsResponse,
  MarketBriefResponse,
  MarketQuestionResponse,
} from '../types/analytics';

const QUICK_QUESTIONS = [
  'What are the median monthly and annual BDT salaries in Bangladesh right now?',
  'Which technical skills have the highest hiring demand in this scope?',
  'How do Bangladesh domestic roles compare with global remote pay?',
];

export function InsightsPage({ filterOptions }: { filterOptions: FilterOptionsResponse | null }) {
  const [country, setCountry] = useState('ALL');
  const [industry, setIndustry] = useState('ALL');

  const [data, setData] = useState<InsightsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [brief, setBrief] = useState<MarketBriefResponse | null>(null);
  const [briefLoading, setBriefLoading] = useState(false);
  const [briefError, setBriefError] = useState<string | null>(null);

  const [question, setQuestion] = useState('');
  const [qaResult, setQaResult] = useState<MarketQuestionResponse | null>(null);
  const [qaLoading, setQaLoading] = useState(false);
  const [qaError, setQaError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = buildQueryString({ country, industry });
      const res = await apiFetch<InsightsResponse>(`/api/insights${qs}`);
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to compute analytical insights.');
    } finally {
      setLoading(false);
    }
  }, [country, industry]);

  useEffect(() => {
    void loadData();
    setBrief(null);
    setBriefError(null);
  }, [loadData]);

  const handleGenerateBrief = async () => {
    setBriefLoading(true);
    setBriefError(null);
    try {
      const res = await apiFetch<MarketBriefResponse>('/api/ai/market-brief', {
        method: 'POST',
        body: JSON.stringify({ country, industry }),
      });
      setBrief(res);
    } catch (e) {
      setBriefError(e instanceof Error ? e.message : 'Failed to generate executive brief.');
    } finally {
      setBriefLoading(false);
    }
  };

  const handleAskQuestion = async (qText?: string) => {
    const trimmed = (qText ?? question).trim();
    if (trimmed.length < 4) return;
    if (qText) setQuestion(trimmed);
    setQaLoading(true);
    setQaError(null);
    try {
      const res = await apiFetch<MarketQuestionResponse>('/api/ai/ask', {
        method: 'POST',
        body: JSON.stringify({ question: trimmed, country, industry }),
      });
      setQaResult(res);
    } catch (e) {
      setQaError(e instanceof Error ? e.message : 'Unable to answer question.');
    } finally {
      setQaLoading(false);
    }
  };

  const exportHeaders = ['Category', 'Headline', 'Observation', 'Dataset Analyzed', 'Time Period', 'Sample Size', 'Method', 'Source Reference'];
  const getExportRows = () =>
    data
      ? data.insights.map((ins) => [
          ins.category,
          ins.headline,
          ins.observation,
          ins.datasetAnalyzed,
          ins.timePeriod,
          ins.sampleSize,
          ins.method,
          ins.sourceReference,
        ])
      : [];

  const handleExport = () => {
    if (!data) return;
    downloadCsvFile(`analytical-insights-${new Date().toISOString().slice(0, 10)}.csv`, exportHeaders, getExportRows());
  };

  const handleExportExcel = () => {
    if (!data) return;
    downloadExcelFile(
      `analytical-insights-${new Date().toISOString().slice(0, 10)}.xls`,
      'Analytical Insights',
      exportHeaders,
      getExportRows()
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        meta="Deterministic SQL & Grounded Market Synthesis"
        title="Data Insights"
        description="Structured findings computed directly from verified SQLite database queries, paired with on-demand executive briefs and natural-language Q&A grounded strictly in the live dataset."
        actions={
          <>
            <ExportButton
              label="Export CSV"
              onClick={handleExport}
              disabled={!data || data.insights.length === 0}
            />
            <ExportExcelButton
              label="Export Excel"
              onClick={handleExportExcel}
              disabled={!data || data.insights.length === 0}
            />
          </>
        }
      />

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Quick Focus:</span>
          {[
            { value: 'ALL', label: 'Global' },
            { value: 'BGD', label: 'Bangladesh Only' },
            { value: 'BGD_REMOTE', label: 'Bangladesh + Worldwide Remote' },
          ].map((preset) => (
            <button
              key={preset.value}
              type="button"
              onClick={() => setCountry(preset.value)}
              className={`px-3 py-1 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                country === preset.value
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 items-end">
          <FilterSelect
            label="Country Scope"
            value={country}
            onChange={setCountry}
            options={[
              { value: 'ALL', label: 'All Countries' },
              { value: 'BGD_REMOTE', label: 'Bangladesh + Worldwide Remote' },
              ...(filterOptions?.countries || []).map((c) => ({ value: c.country_code, label: `${c.country_name} (${c.job_count})` })),
            ]}
          />
          <FilterSelect
            label="Industry Scope"
            value={industry}
            onChange={setIndustry}
            options={[
              { value: 'ALL', label: 'All Industries' },
              ...(filterOptions?.industries || []).map((i) => ({ value: i.name, label: i.name })),
            ]}
          />
          <div className="flex flex-wrap items-center justify-between gap-2 lg:justify-end">
            {(country !== 'ALL' || industry !== 'ALL') && (
              <button
                type="button"
                onClick={() => { setCountry('ALL'); setIndustry('ALL'); }}
                className="h-10 px-3.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                Reset Scope
              </button>
            )}
            {data && (
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                Computed {formatDateTime(data.generatedAt)} · n = {data.eligibleJobs.toLocaleString()}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Grounded Executive Brief & Interactive Market Q&A */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
                  Database-Grounded Synthesis
                </p>
                <h2 className="mt-0.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                  Executive Market Brief
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Synthesizes live SQL vacancy, BDT/USD salary, skill, and World Bank statistics for your active filter scope.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleGenerateBrief()}
                disabled={briefLoading || !data || data.eligibleJobs === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {briefLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                <span>{briefLoading ? 'Synthesizing...' : brief ? 'Refresh Brief' : 'Generate Brief'}</span>
              </button>
            </div>

            {briefError && (
              <p className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 rounded-lg px-3 py-2">
                {briefError}
              </p>
            )}

            {brief ? (
              <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                  {brief.executiveSummary}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <p className="font-semibold text-slate-700 dark:text-slate-300 mb-1">Key Opportunities</p>
                    <ul className="space-y-1 text-slate-600 dark:text-slate-400 list-disc pl-4">
                      {brief.keyOpportunities.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-700 dark:text-slate-300 mb-1">Skill Priorities</p>
                    <ul className="space-y-1 text-slate-600 dark:text-slate-400 list-disc pl-4">
                      {brief.skillPriorities.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </div>
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                  <p className="text-slate-700 dark:text-slate-300">
                    <span className="font-semibold">Compensation:</span> {brief.compensationTakeaway}
                  </p>
                  <p className="text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">Data Caveats:</span> {brief.risksAndCaveats}
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800 leading-relaxed">
                Click &ldquo;Generate Brief&rdquo; to produce a concise executive summary of hiring volume, disclosed pay medians, top requested skills, and official labor trends for{' '}
                <strong className="text-slate-700 dark:text-slate-200">
                  {country === 'BGD' ? 'Bangladesh Only' : country === 'BGD_REMOTE' ? 'Bangladesh + Worldwide Remote' : country === 'ALL' ? 'Global Scope' : country}
                </strong>.
              </p>
            )}
          </div>

          {brief && (
            <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
              Scope: {brief.scopeLabel} · n = {brief.sampleSize.toLocaleString()} · Generated {formatDateTime(brief.generatedAt)}
            </p>
          )}
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div>
              <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
                Interactive Dataset Analyst
              </p>
              <h2 className="mt-0.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                Ask About Current Market Data
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Answers are constrained strictly to verified records stored in the active filter scope.
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleAskQuestion();
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask about salaries, skills, or Bangladesh trends..."
                maxLength={320}
                className="h-10 flex-1 min-w-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="submit"
                disabled={qaLoading || question.trim().length < 4}
                className="h-10 px-4 inline-flex items-center gap-1.5 text-xs font-medium rounded-lg bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {qaLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                <span>{qaLoading ? 'Analyzing...' : 'Ask'}</span>
              </button>
            </form>

            <div className="flex flex-wrap gap-1.5">
              {QUICK_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={qaLoading}
                  onClick={() => void handleAskQuestion(q)}
                  className="text-left px-2.5 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>

            {qaError && (
              <p className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 rounded-lg px-3 py-2">
                {qaError}
              </p>
            )}

            {qaResult && (
              <div className="space-y-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                  {qaResult.answer}
                </p>
                {qaResult.citedMetrics.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Cited Database Metrics</p>
                    <ul className="space-y-1 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {qaResult.citedMetrics.map((m, idx) => (
                        <li key={idx}>• {m}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>

          {qaResult && (
            <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
              Grounded in n = {qaResult.scopeSampleSize.toLocaleString()} records · {formatDateTime(qaResult.generatedAt)}
            </p>
          )}
        </section>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void loadData()} />}

      {loading && !data ? (
        <LoadingSkeleton rows={4} />
      ) : data && data.insights.length === 0 ? (
        <EmptyState
          title="Insufficient data for calculated findings in this scope"
          description="Select a broader country or industry filter so enough verified observations exist to generate reliable findings."
          actionLabel="Reset Scope"
          onAction={() => { setCountry('ALL'); setIndustry('ALL'); }}
        />
      ) : data ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {data.insights.map((ins, idx) => (
            <article
              key={ins.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between gap-5"
            >
              <div>
                <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
                  {String(idx + 1).padStart(2, '0')}. {ins.category}
                </p>
                <h2 className="mt-2 text-lg font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                  {ins.headline}
                </h2>
                <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {ins.observation}
                </p>
              </div>

              <dl className="pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 text-xs">
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Dataset Analyzed</dt>
                  <dd className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">{ins.datasetAnalyzed}</dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Sample Size &amp; Period</dt>
                  <dd className="mt-0.5 font-mono tabular-nums text-slate-800 dark:text-slate-200">
                    n = {ins.sampleSize.toLocaleString()} · {ins.timePeriod}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-slate-500 dark:text-slate-400">Calculation Method</dt>
                  <dd className="mt-0.5 text-slate-700 dark:text-slate-300">{ins.method}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-slate-500 dark:text-slate-400">Source Reference</dt>
                  <dd className="mt-0.5 text-slate-700 dark:text-slate-300">{ins.sourceReference}</dd>
                </div>
              </dl>
            </article>
          ))}
        </div>
      ) : null}
    </div>
  );
}
