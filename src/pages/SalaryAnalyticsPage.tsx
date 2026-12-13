import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ChartPanel,
  EmptyState,
  ErrorBanner,
  ExportButton,
  ExportExcelButton,
  FilterSelect,
  KpiCard,
  LoadingSkeleton,
  PageHeader,
  StatusLabel,
} from '../components/ui/DataPrimitives';
import { apiFetch, buildQueryString, CHART_COLORS, downloadCsvFile, downloadExcelFile, formatCurrency } from '../lib/api';
import type { FilterOptionsResponse, SalaryAnalyticsResponse } from '../types/analytics';

const DISPLAY_CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'INR', 'BDT'];

function formatCompactAxisTick(value: number): string {
  if (!Number.isFinite(value)) return '';
  if (Math.abs(value) >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (Math.abs(value) >= 1_000) return `${Math.round(value / 1_000)}k`;
  return String(value);
}

export function SalaryAnalyticsPage({ filterOptions }: { filterOptions: FilterOptionsResponse | null }) {
  const [country, setCountry] = useState('ALL');
  const [occupation, setOccupation] = useState('ALL');
  const [industry, setIndustry] = useState('ALL');
  const [experienceLevel, setExperienceLevel] = useState('ALL');
  const [currency, setCurrency] = useState('USD');
  const [salaryPeriod, setSalaryPeriod] = useState('ALL');

  const [data, setData] = useState<SalaryAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = buildQueryString({
        country,
        occupation,
        industry,
        experienceLevel,
        currency,
        salaryPeriod,
      });
      const res = await apiFetch<SalaryAnalyticsResponse>(`/api/analytics/salaries${qs}`);
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load salary analytics.');
    } finally {
      setLoading(false);
    }
  }, [country, occupation, industry, experienceLevel, currency, salaryPeriod]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const resetFilters = () => {
    setCountry('ALL');
    setOccupation('ALL');
    setIndustry('ALL');
    setExperienceLevel('ALL');
    setCurrency('USD');
    setSalaryPeriod('ALL');
  };

  const getExportData = () => {
    if (!data) return null;
    const headers = [
      'Job Title',
      'Company',
      'Country',
      'Occupation',
      'Experience',
      'Original Disclosed Salary',
      'Original Currency',
      'Original Period',
      `Annualized Midpoint (${data.displayCurrency})`,
      'Source',
      'Listing Status',
    ];
    const rows = data.observations.map((o) => [
      o.job_title,
      o.company_name,
      o.country_name,
      o.occupation,
      o.experience_level,
      o.original_salary,
      o.salary_currency,
      o.salary_period,
      o.converted_annual_mid,
      o.source_name,
      o.listing_status,
    ]);
    return { headers, rows };
  };

  const handleExport = () => {
    const exp = getExportData();
    if (!exp || !data) return;
    downloadCsvFile(`salary-analytics-${data.displayCurrency}-${new Date().toISOString().slice(0, 10)}.csv`, exp.headers, exp.rows);
  };

  const handleExportExcel = () => {
    const exp = getExportData();
    if (!exp || !data) return;
    downloadExcelFile(
      `salary-analytics-${data.displayCurrency}-${new Date().toISOString().slice(0, 10)}.xls`,
      'Salary Analytics',
      exp.headers,
      exp.rows
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        meta="Currency-Normalized Compensation Transparency"
        title="Salary Analytics"
        description="Analyzes only job advertisements with validated disclosed pay. Original currencies and pay periods are preserved alongside annualized conversions using ECB/Frankfurter reference exchange rates."
        actions={
          <>
            <ExportButton
              label="Export CSV"
              onClick={handleExport}
              disabled={!data || data.validSalarySampleSize === 0}
            />
            <ExportExcelButton
              label="Export Excel"
              onClick={handleExportExcel}
              disabled={!data || data.validSalarySampleSize === 0}
            />
          </>
        }
      />

      {/* Filter Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Quick Scope:</span>
          <button
            type="button"
            onClick={() => { setCountry('ALL'); setCurrency('USD'); }}
            className={`px-3 py-1 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
              country === 'ALL' && currency === 'USD'
                ? 'bg-blue-700 text-white border-blue-700'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            Global (USD)
          </button>
          <button
            type="button"
            onClick={() => { setCountry('BGD_REMOTE'); setCurrency('BDT'); }}
            className={`px-3 py-1 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
              country === 'BGD_REMOTE' && currency === 'BDT'
                ? 'bg-blue-700 text-white border-blue-700'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            Bangladesh + Worldwide Remote (BDT)
          </button>
          <button
            type="button"
            onClick={() => { setCountry('BGD'); setCurrency('BDT'); }}
            className={`px-3 py-1 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
              country === 'BGD'
                ? 'bg-blue-700 text-white border-blue-700'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            Bangladesh Domestic Only (BDT)
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 items-end">
          <FilterSelect
            label="Display Currency"
            value={currency}
            onChange={setCurrency}
            options={DISPLAY_CURRENCIES.map((c) => ({ value: c, label: c }))}
          />
          <FilterSelect
            label="Country"
            value={country}
            onChange={setCountry}
            options={[
              { value: 'ALL', label: 'All Countries' },
              { value: 'BGD_REMOTE', label: 'Bangladesh + Worldwide Remote' },
              ...(filterOptions?.countries || []).map((c) => ({ value: c.country_code, label: c.country_name })),
            ]}
          />
        <FilterSelect
          label="Occupation"
          value={occupation}
          onChange={setOccupation}
          options={[
            { value: 'ALL', label: 'All Occupations' },
            ...(filterOptions?.occupations || []).map((o) => ({ value: o.name, label: o.name })),
          ]}
        />
        <FilterSelect
          label="Industry"
          value={industry}
          onChange={setIndustry}
          options={[
            { value: 'ALL', label: 'All Industries' },
            ...(filterOptions?.industries || []).map((i) => ({ value: i.name, label: i.name })),
          ]}
        />
        <FilterSelect
          label="Experience"
          value={experienceLevel}
          onChange={setExperienceLevel}
          options={[
            { value: 'ALL', label: 'All Levels' },
            { value: 'Entry / Junior', label: 'Entry / Junior' },
            { value: 'Mid-Level', label: 'Mid-Level' },
            { value: 'Senior', label: 'Senior' },
            { value: 'Lead / Executive', label: 'Lead / Executive' },
          ]}
        />
        <FilterSelect
          label="Original Period"
          value={salaryPeriod}
          onChange={setSalaryPeriod}
          options={[
            { value: 'ALL', label: 'All Periods' },
            { value: 'annual', label: 'Annual' },
            { value: 'monthly', label: 'Monthly' },
            { value: 'weekly', label: 'Weekly' },
            { value: 'hourly', label: 'Hourly' },
          ]}
        />
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void loadData()} />}

      {loading && !data ? (
        <LoadingSkeleton />
      ) : data && data.validSalarySampleSize === 0 ? (
        <EmptyState
          title="No validated disclosed salary observations for this selection"
          description={
            country === 'BGD'
              ? `Out of ${data.totalJobsInScope.toLocaleString()} domestic Bangladesh listings in this scope, employers did not publicly disclose numeric salary ranges. Missing salaries are excluded rather than fabricated. Switch to Bangladesh + Worldwide Remote to inspect disclosed salaries open to applicants in Bangladesh (converted to BDT).`
              : `Out of ${data.totalJobsInScope.toLocaleString()} listings in this filter scope, none disclosed a validated numeric salary. Missing salaries are intentionally excluded rather than estimated.`
          }
          actionLabel={country === 'BGD' ? 'Include Worldwide Remote Roles (in BDT)' : 'Reset Salary Filters'}
          onAction={
            country === 'BGD'
              ? () => {
                  setCountry('BGD_REMOTE');
                  setCurrency('BDT');
                }
              : resetFilters
          }
          secondaryActionLabel={country === 'BGD' ? 'Reset All Filters' : undefined}
          onSecondaryAction={country === 'BGD' ? resetFilters : undefined}
        />
      ) : data ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <KpiCard
              label="Validated Sample Size"
              value={`n = ${data.validSalarySampleSize.toLocaleString()}`}
              subtext={`${data.disclosureRatePct}% of ${data.totalJobsInScope.toLocaleString()} matching ads`}
            />
            <KpiCard
              label={`Median Annual (${data.displayCurrency})`}
              value={formatCurrency(data.summary.median, data.displayCurrency)}
              subtext={
                data.summary.median !== null
                  ? `~${formatCurrency(Math.round(data.summary.median / 12), data.displayCurrency)} / mo · 50th pct`
                  : '50th percentile midpoint'
              }
            />
            <KpiCard
              label={`25th Percentile (${data.displayCurrency})`}
              value={formatCurrency(data.summary.p25, data.displayCurrency)}
              subtext={
                data.summary.p25 !== null
                  ? `~${formatCurrency(Math.round(data.summary.p25 / 12), data.displayCurrency)} / mo · Lower quartile`
                  : 'Lower quartile'
              }
            />
            <KpiCard
              label={`75th Percentile (${data.displayCurrency})`}
              value={formatCurrency(data.summary.p75, data.displayCurrency)}
              subtext={
                data.summary.p75 !== null
                  ? `~${formatCurrency(Math.round(data.summary.p75 / 12), data.displayCurrency)} / mo · Upper quartile`
                  : 'Upper quartile'
              }
            />
            <KpiCard
              label={`Observed Range (${data.displayCurrency})`}
              value={`${formatCurrency(data.summary.min, data.displayCurrency)} – ${formatCurrency(data.summary.max, data.displayCurrency)}`}
              subtext={`FX: ${data.exchangeRateMeta.rateDate || 'Latest'}`}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ChartPanel
              title={`Median Annualized Salary by Occupation (${data.displayCurrency})`}
              subtitle="Calculated strictly from listings with validated disclosed compensation"
              footnote={`Sample size: n = ${data.validSalarySampleSize}. ${data.exchangeRateMeta.conversionNote}`}
            >
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.byOccupation.slice(0, 10)} layout="vertical" margin={{ top: 4, right: 20, left: 10, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} horizontal={false} />
                    <XAxis type="number" tickFormatter={formatCompactAxisTick} tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis type="category" dataKey="name" width={155} tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip
                      formatter={(val: unknown, _n: unknown, props: { payload?: { sampleSize?: number; min?: number; max?: number } }) => [
                        `${formatCurrency(Number(val), data.displayCurrency)} (n=${props?.payload?.sampleSize ?? 0})`,
                        'Median Annual',
                      ]}
                      contentStyle={{ backgroundColor: '#0f172a', border: 'none', borderRadius: '8px', color: '#f8fafc', fontSize: '12px' }}
                    />
                    <Bar dataKey="median" name="Median" fill={CHART_COLORS[0]} radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartPanel>

            <ChartPanel
              title={`Salary Distribution Histogram (${data.displayCurrency})`}
              subtitle="Frequency of annualized salary midpoints across equal-width brackets"
              footnote={`Excluded ${(data.totalJobsInScope - data.validSalarySampleSize).toLocaleString()} listings without disclosed compensation.`}
            >
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.distribution} margin={{ top: 8, right: 16, left: 0, bottom: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                    <XAxis dataKey="range" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0f172a', border: 'none', borderRadius: '8px', color: '#f8fafc', fontSize: '12px' }}
                    />
                    <Bar dataKey="count" name="Listings" fill={CHART_COLORS[1]} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartPanel>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ChartPanel
              title={`Median Salary by Country (${data.displayCurrency})`}
              subtitle="Comparison across countries with disclosed salary samples"
              footnote="Job-advertisement pay reflects employer postings in connected APIs, not national wage averages."
            >
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.byCountry} margin={{ top: 8, right: 16, left: 0, bottom: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis tickFormatter={formatCompactAxisTick} tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip
                      formatter={(val: unknown, _n: unknown, props: { payload?: { sampleSize?: number } }) => [
                        `${formatCurrency(Number(val), data.displayCurrency)} (n=${props?.payload?.sampleSize ?? 0})`,
                        'Median Annual',
                      ]}
                      contentStyle={{ backgroundColor: '#0f172a', border: 'none', borderRadius: '8px', color: '#f8fafc', fontSize: '12px' }}
                    />
                    <Bar dataKey="median" name="Median" fill={CHART_COLORS[2]} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartPanel>

            <ChartPanel
              title={`Median Salary by Experience Level (${data.displayCurrency})`}
              subtitle="Annualized midpoint across inferred seniority tiers"
              footnote={`FX Source: ${data.exchangeRateMeta.sourceName} · Rate Date: ${data.exchangeRateMeta.rateDate || 'latest'}.`}
            >
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.byExperience} margin={{ top: 8, right: 16, left: 0, bottom: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis tickFormatter={formatCompactAxisTick} tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip
                      formatter={(val: unknown, _n: unknown, props: { payload?: { sampleSize?: number } }) => [
                        `${formatCurrency(Number(val), data.displayCurrency)} (n=${props?.payload?.sampleSize ?? 0})`,
                        'Median Annual',
                      ]}
                      contentStyle={{ backgroundColor: '#0f172a', border: 'none', borderRadius: '8px', color: '#f8fafc', fontSize: '12px' }}
                    />
                    <Bar dataKey="median" name="Median" fill={CHART_COLORS[3]} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartPanel>
          </div>

          {/* Transparent Audit Table: Original Disclosed Pay vs. Normalized Equivalent */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Disclosed Salary Audit Table (Original vs. Converted)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Every converted value is shown beside the original source salary, currency, and pay period.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-5 font-medium">Role &amp; Employer</th>
                    <th className="py-3 px-4 font-medium">Country</th>
                    <th className="py-3 px-4 font-medium">Original Disclosed Pay</th>
                    <th className="py-3 px-4 font-medium text-right">Annualized ({data.displayCurrency})</th>
                    <th className="py-3 px-5 font-medium">Source &amp; Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.observations.map((obs) => (
                    <tr key={obs.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td className="py-2.5 px-5">
                        <p className="font-medium text-slate-900 dark:text-slate-100">{obs.job_title}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {obs.company_name} · {obs.occupation} · {obs.experience_level}
                        </p>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600 dark:text-slate-300">{obs.country_name}</td>
                      <td className="py-2.5 px-4 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {obs.original_salary}
                      </td>
                      <td className="py-2.5 px-4 text-right text-xs font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                        {formatCurrency(obs.converted_annual_mid, data.displayCurrency)}
                      </td>
                      <td className="py-2.5 px-5 text-xs">
                        <span className="text-slate-600 dark:text-slate-400">{obs.source_name.split(' ')[0]}</span>
                        <span className="mx-1.5 text-slate-300 dark:text-slate-700">·</span>
                        <StatusLabel status={obs.listing_status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
