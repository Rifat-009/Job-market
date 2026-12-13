import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ExternalLink, RefreshCw } from 'lucide-react';
import {
  ChartPanel,
  EmptyState,
  ErrorBanner,
  FilterSelect,
  KpiCard,
  LoadingSkeleton,
  PageHeader,
  StatusLabel,
} from '../components/ui/DataPrimitives';
import { apiFetch, buildQueryString, CHART_COLORS, formatDateTime, formatShortDate } from '../lib/api';
import type { FilterOptionsResponse, OverviewResponse, PageId } from '../types/analytics';

export function OverviewPage({
  filterOptions,
  onNavigate,
  onDataUpdated,
}: {
  filterOptions: FilterOptionsResponse | null;
  onNavigate: (page: PageId) => void;
  onDataUpdated?: () => void;
}) {
  const [country, setCountry] = useState('ALL');
  const [industry, setIndustry] = useState('ALL');
  const [employmentType, setEmploymentType] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [chartView, setChartView] = useState<'country' | 'industry'>('country');

  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = buildQueryString({ country, industry, employmentType, dateFrom });
      const res = await apiFetch<OverviewResponse>(`/api/overview${qs}`);
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to fetch overview analytics.');
    } finally {
      setLoading(false);
    }
  }, [country, industry, employmentType, dateFrom]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const prevSyncRef = useRef<boolean>(false);

  // If initial background sync is still running on a fresh database, poll gently until complete
  useEffect(() => {
    const isSyncing = Boolean(data?.syncInProgress);
    if (prevSyncRef.current && !isSyncing) {
      onDataUpdated?.();
    }
    prevSyncRef.current = isSyncing;
    if (!isSyncing) return;
    const id = window.setInterval(() => {
      void loadData();
    }, 3000);
    return () => window.clearInterval(id);
  }, [data?.syncInProgress, loadData, onDataUpdated]);

  const resetFilters = () => {
    setCountry('ALL');
    setIndustry('ALL');
    setEmploymentType('ALL');
    setDateFrom('');
  };

  const hasActiveFilters = country !== 'ALL' || industry !== 'ALL' || employmentType !== 'ALL' || dateFrom !== '';

  return (
    <div className="space-y-6">
      <PageHeader
        meta="Global & Bangladesh Labor Intelligence"
        title="Job Market Overview"
        description="Calculated directly from 17 live free public APIs — including BDJobs.com Bangladesh, Dhaka corporate boards, global job boards, World Bank, U.S. BLS, and Eurostat labor indicators — with automatic scheduled real-world refresh."
        actions={
          <>
            <button
              type="button"
              onClick={() => void loadData()}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('job-explorer')}
              className="inline-flex items-center px-4 py-2 text-xs font-medium rounded-lg bg-blue-700 text-white hover:bg-blue-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              Explore Listings
            </button>
          </>
        }
      />

      {data?.syncInProgress && (
        <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/30 px-4 py-3 text-xs text-blue-800 dark:text-blue-200 flex items-center justify-between gap-3">
          <span>
            Live synchronization with World Bank (16 indicators), U.S. BLS, Eurostat, Frankfurter ECB, BDJobs.com (Bangladesh), SmartRecruiters (incl. Bangladesh), Jobicy, Remotive, Arbeitnow, Himalayas, RemoteOK, Working Nomads, We Work Remotely, Greenhouse, Lever, and Ashby is currently running. Charts refresh automatically as records arrive.
          </span>
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Quick Focus:</span>
            <button
              type="button"
              onClick={() => setCountry('ALL')}
              className={`px-3 py-1 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                country === 'ALL'
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              Global
            </button>
            <button
              type="button"
              onClick={() => setCountry('BGD')}
              className={`px-3 py-1 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                country === 'BGD'
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              Bangladesh Only
            </button>
            <button
              type="button"
              onClick={() => setCountry('BGD_REMOTE')}
              className={`px-3 py-1 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                country === 'BGD_REMOTE'
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              Bangladesh + Worldwide Remote
            </button>
          </div>
          {data?.autoSync && (
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {data.autoSync.enabled
                ? `Auto-sync every ${Math.round(data.autoSync.intervalMinutes / 60)}h · ${data.autoSync.activeFreeSourcesCount} free APIs`
                : `${data.autoSync.activeFreeSourcesCount} free APIs connected`}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <FilterSelect
            label="Country"
            value={country}
            onChange={setCountry}
            options={[
              { value: 'ALL', label: 'All Countries' },
              { value: 'BGD_REMOTE', label: 'Bangladesh + Worldwide Remote' },
              ...(filterOptions?.countries || []).map((c) => ({
                value: c.country_code,
                label: `${c.country_name} (${c.job_count})`,
              })),
            ]}
          />
          <FilterSelect
            label="Industry"
            value={industry}
            onChange={setIndustry}
            options={[
              { value: 'ALL', label: 'All Industries' },
              ...(filterOptions?.industries || []).map((i) => ({
                value: i.name,
                label: `${i.name} (${i.count})`,
              })),
            ]}
          />
          <FilterSelect
            label="Employment Type"
            value={employmentType}
            onChange={setEmploymentType}
            options={[
              { value: 'ALL', label: 'All Types' },
              { value: 'Full-Time', label: 'Full-Time' },
              { value: 'Part-Time', label: 'Part-Time' },
              { value: 'Contract', label: 'Contract' },
              { value: 'Internship', label: 'Internship' },
            ]}
          />
          <div className="flex items-end gap-2 min-w-0">
            <label className="flex flex-col gap-1 min-w-0 flex-1">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Posted Since</span>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="h-10 w-full min-w-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="h-10 px-3 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void loadData()} />}

      {loading && !data ? (
        <LoadingSkeleton />
      ) : data && data.kpis.totalJobs === 0 && !data.syncInProgress ? (
        <EmptyState
          title="No job records match the selected filters"
          description={
            hasActiveFilters
              ? 'Try widening your country, industry, job-type, or date filters to view matching job advertisements.'
              : 'No job advertisements have been synchronized yet. Visit Data Sources to run synchronization or import a historical CSV dataset.'
          }
          actionLabel={hasActiveFilters ? 'Reset Filters' : 'Open Data Sources'}
          onAction={hasActiveFilters ? resetFilters : () => onNavigate('data-sources')}
        />
      ) : data ? (
        <>
          {/* Clickable KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
            <KpiCard
              label="Total Job Records"
              value={data.kpis.totalJobs.toLocaleString()}
              subtext={`${data.kpis.activeJobs.toLocaleString()} active · ${data.kpis.historicalJobs.toLocaleString()} historical`}
              onClick={() => onNavigate('job-explorer')}
            />
            <KpiCard
              label="Countries Covered"
              value={data.kpis.countriesCovered}
              subtext={`${data.kpis.jobCountriesCovered} in ads · ${data.kpis.laborCountriesCovered} World Bank`}
              onClick={() => onNavigate('country-comparison')}
            />
            <KpiCard
              label="Industries"
              value={data.kpis.industriesCovered}
              subtext="Normalized sector groups"
              onClick={() => onNavigate('global-market')}
            />
            <KpiCard
              label="Unique Skills"
              value={data.kpis.uniqueSkillsIdentified}
              subtext="O*NET & ESCO aligned"
              onClick={() => onNavigate('skills-analytics')}
            />
            <KpiCard
              label="Top Demanded Skill"
              value={data.kpis.topSkill ? data.kpis.topSkill.name : '—'}
              subtext={
                data.kpis.topSkill
                  ? `${data.kpis.topSkill.count.toLocaleString()} ads (${data.kpis.topSkill.sharePct}%)`
                  : 'No skill mentions yet'
              }
              onClick={() => onNavigate('skills-analytics')}
            />
            <KpiCard
              label="Latest Data Update"
              value={data.kpis.latestUpdate ? formatShortDate(data.kpis.latestUpdate) : 'Pending'}
              subtext={`${data.kpis.laborObservations.toLocaleString()} official labor obs.`}
              onClick={() => onNavigate('data-sources')}
            />
          </div>

          {/* Primary Charts Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ChartPanel
              title={chartView === 'country' ? 'Job Demand by Country' : 'Job Demand by Industry'}
              subtitle={
                chartView === 'country'
                  ? 'Collected job advertisements grouped by normalized ISO-3 country code'
                  : 'Collected job advertisements grouped by normalized industry taxonomy'
              }
              headerAction={
                <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setChartView('country')}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      chartView === 'country'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    By Country
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartView('industry')}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      chartView === 'industry'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    By Industry
                  </button>
                </div>
              }
              footnote={`Sample size: n = ${data.kpis.totalJobs.toLocaleString()} eligible job records. Reflects connected public API coverage rather than national censuses.`}
            >
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={
                      chartView === 'country'
                        ? data.jobsByCountry.map((d) => ({ name: d.country_name, count: d.count }))
                        : data.jobsByIndustry
                    }
                    layout="vertical"
                    margin={{ top: 4, right: 20, left: 20, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={130}
                      tick={{ fontSize: 11, fill: '#64748b' }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        border: 'none',
                        borderRadius: '8px',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="count" name="Job Records" fill={CHART_COLORS[0]} radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartPanel>

            <ChartPanel
              title="Most Requested Skills"
              subtitle="Percentage of eligible job records mentioning each O*NET/ESCO taxonomy skill"
              headerAction={
                <button
                  type="button"
                  onClick={() => onNavigate('skills-analytics')}
                  className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer whitespace-nowrap"
                >
                  Full Skills View
                </button>
              }
              footnote={`Denominator: ${data.kpis.totalJobs.toLocaleString()} eligible job records. Keyword extraction covers titles, tags, and job descriptions.`}
            >
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={data.topSkills.slice(0, 10)}
                    layout="vertical"
                    margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} horizontal={false} />
                    <XAxis type="number" unit="%" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={125}
                      tick={{ fontSize: 11, fill: '#64748b' }}
                    />
                    <Tooltip
                      formatter={(val: unknown, _name: unknown, props: { payload?: { count?: number } }) => [
                        `${val}% (${props?.payload?.count ?? 0} jobs)`,
                        'Mention Rate',
                      ]}
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        border: 'none',
                        borderRadius: '8px',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="sharePct" name="Share %" fill={CHART_COLORS[1]} radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartPanel>
          </div>

          {/* Posting Trend + Source Coverage */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2">
              <ChartPanel
                title="Posting Volume by Publication Date"
                subtitle="Daily count of collected listings based on source publication date"
                footnote="Dates reflect source_posted_at where available, falling back to collected_at. Spikes may correspond to bulk corporate board updates."
              >
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={data.postingTrend} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          border: 'none',
                          borderRadius: '8px',
                          color: '#f8fafc',
                          fontSize: '12px',
                        }}
                      />
                      <Line
                        type="monotone"
                        dataKey="count"
                        name="Listings"
                        stroke={CHART_COLORS[0]}
                        strokeWidth={2}
                        dot={{ r: 3 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </ChartPanel>
            </div>

            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 flex flex-col">
              <div className="flex items-center justify-between gap-2 mb-4">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Data Coverage Status</h2>
                <button
                  type="button"
                  onClick={() => onNavigate('data-sources')}
                  className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer whitespace-nowrap"
                >
                  Manage
                </button>
              </div>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-xs flex-1">
                {data.sourceHealth.filter((s) => s.status === 'connected').slice(0, 8).map((s) => (
                  <li key={s.source_key} className="py-2 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-800 dark:text-slate-200 truncate">{s.source_name}</p>
                      <p className="text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        {s.last_sync_at ? formatDateTime(s.last_sync_at) : 'Live on-demand API'}
                      </p>
                    </div>
                    <StatusLabel status={s.status} />
                  </li>
                ))}
              </ul>
              {data.autoSync?.nextScheduledSyncAt && (
                <p className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  Next auto-refresh: {formatDateTime(data.autoSync.nextScheduledSyncAt)}
                </p>
              )}
            </section>
          </div>

          {/* Recent Job Listings Table */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Recent Collected Job Listings</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Latest normalized records with verified source attribution
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('job-explorer')}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer whitespace-nowrap"
              >
                Open Job Explorer
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-5 font-medium">Role &amp; Employer</th>
                    <th className="py-3 px-4 font-medium">Location</th>
                    <th className="py-3 px-4 font-medium">Industry</th>
                    <th className="py-3 px-4 font-medium">Disclosed Salary</th>
                    <th className="py-3 px-4 font-medium">Status &amp; Source</th>
                    <th className="py-3 px-5 font-medium text-right">Posted</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.recentJobs.map((job) => (
                    <tr key={job.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                      <td className="py-3 px-5">
                        <div className="font-medium text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                          <span>{job.job_title}</span>
                          {job.original_job_url && (
                            <a
                              href={job.original_job_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Open original posting for ${job.job_title}`}
                              className="text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 shrink-0"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {job.company_name} · {job.employment_type} · {job.remote_type}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                        {job.country_name}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">{job.industry}</td>
                      <td className="py-3 px-4 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {job.original_salary_text || 'Not disclosed'}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5 text-xs">
                          <StatusLabel status={job.listing_status} />
                          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                          <span className="text-slate-500 dark:text-slate-400">{job.source_name.split(' ')[0]}</span>
                        </div>
                      </td>
                      <td className="py-3 px-5 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 text-right whitespace-nowrap">
                        {formatShortDate(job.source_posted_at || job.collected_at)}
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
