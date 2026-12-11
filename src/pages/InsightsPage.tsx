import { useCallback, useEffect, useState } from 'react';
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
import type { FilterOptionsResponse, InsightsResponse } from '../types/analytics';

export function InsightsPage({ filterOptions }: { filterOptions: FilterOptionsResponse | null }) {
  const [country, setCountry] = useState('ALL');
  const [industry, setIndustry] = useState('ALL');

  const [data, setData] = useState<InsightsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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
  }, [loadData]);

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
        meta="Deterministic SQL & Statistical Findings"
        title="Data Insights"
        description="Structured findings generated exclusively from verified database calculations. Every finding discloses the dataset analyzed, observation period, sample size, formula, and source attribution."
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

        <div className="flex flex-wrap items-end gap-4">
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
            <p className="ml-auto text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              Computed {formatDateTime(data.generatedAt)} · n = {data.eligibleJobs.toLocaleString()} job records
            </p>
          )}
        </div>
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
