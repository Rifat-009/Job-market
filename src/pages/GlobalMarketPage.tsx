import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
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
  LoadingSkeleton,
  PageHeader,
} from '../components/ui/DataPrimitives';
import { apiFetch, buildQueryString, CHART_COLORS, downloadCsvFile, downloadExcelFile } from '../lib/api';
import type { FilterOptionsResponse, GlobalMarketResponse } from '../types/analytics';

export function GlobalMarketPage({ filterOptions }: { filterOptions: FilterOptionsResponse | null }) {
  const [country, setCountry] = useState('ALL');
  const [industry, setIndustry] = useState('ALL');
  const [occupation, setOccupation] = useState('ALL');
  const [employmentType, setEmploymentType] = useState('ALL');
  const [experienceLevel, setExperienceLevel] = useState('ALL');
  const [remoteType, setRemoteType] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');

  const [data, setData] = useState<GlobalMarketResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = buildQueryString({
        country,
        industry,
        occupation,
        employmentType,
        experienceLevel,
        remoteType,
        dateFrom,
      });
      const res = await apiFetch<GlobalMarketResponse>(`/api/analytics/global${qs}`);
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load global market analytics.');
    } finally {
      setLoading(false);
    }
  }, [country, industry, occupation, employmentType, experienceLevel, remoteType, dateFrom]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const resetFilters = () => {
    setCountry('ALL');
    setIndustry('ALL');
    setOccupation('ALL');
    setEmploymentType('ALL');
    setExperienceLevel('ALL');
    setRemoteType('ALL');
    setDateFrom('');
  };

  const getExportRows = () => {
    if (!data) return [];
    return [
      ...data.byCountry.map((r) => ['Country', r.country_name, r.count]),
      ...data.byIndustry.map((r) => ['Industry', r.name, r.count]),
      ...data.byOccupation.map((r) => ['Occupation', r.name, r.count]),
      ...data.byRemoteType.map((r) => ['Work Mode', r.name, r.count]),
      ...data.byEmploymentType.map((r) => ['Employment Type', r.name, r.count]),
    ];
  };

  const handleExport = () => {
    if (!data) return;
    downloadCsvFile(
      `global-market-breakdown-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Dimension', 'Category', 'Job Records'],
      getExportRows()
    );
  };

  const handleExportExcel = () => {
    if (!data) return;
    downloadExcelFile(
      `global-market-breakdown-${new Date().toISOString().slice(0, 10)}.xls`,
      'Global Market Summary',
      ['Dimension', 'Category', 'Job Records'],
      getExportRows()
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        meta="Multi-Dimensional Job Advertisement Analytics"
        title="Global Job Market Overview"
        description="Analyze collected hiring demand by country, sector, occupation, work modality (remote vs. onsite), employment contract, and publication timeline."
        actions={
          <>
            <ExportButton label="Export CSV" onClick={handleExport} disabled={!data || data.sampleSize === 0} />
            <ExportExcelButton label="Export Excel" onClick={handleExportExcel} disabled={!data || data.sampleSize === 0} />
          </>
        }
      />

      {/* Full Filter Matrix */}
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

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3 items-end">
          <FilterSelect
            label="Country"
            value={country}
            onChange={setCountry}
            options={[
              { value: 'ALL', label: 'All Countries' },
              { value: 'BGD_REMOTE', label: 'Bangladesh + Worldwide Remote' },
              ...(filterOptions?.countries || []).map((c) => ({ value: c.country_code, label: `${c.country_name} (${c.job_count})` })),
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
          label="Occupation"
          value={occupation}
          onChange={setOccupation}
          options={[
            { value: 'ALL', label: 'All Occupations' },
            ...(filterOptions?.occupations || []).map((o) => ({ value: o.name, label: o.name })),
          ]}
        />
        <FilterSelect
          label="Employment"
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
          label="Work Mode"
          value={remoteType}
          onChange={setRemoteType}
          options={[
            { value: 'ALL', label: 'Remote & Onsite' },
            { value: 'Remote', label: 'Remote' },
            { value: 'Hybrid', label: 'Hybrid' },
            { value: 'Onsite', label: 'Onsite' },
          ]}
        />
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Posted Since</span>
          <div className="flex gap-2">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <button
              type="button"
              onClick={resetFilters}
              className="h-10 px-2.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              Reset
            </button>
          </div>
        </div>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void loadData()} />}

      {loading && !data ? (
        <LoadingSkeleton />
      ) : data && data.sampleSize === 0 ? (
        <EmptyState
          title="No listings match this filter combination"
          description="Relax one or more filters above to inspect global hiring distributions across countries, industries, and occupations."
          actionLabel="Reset All Filters"
          onAction={resetFilters}
        />
      ) : data ? (
        <>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Active analytical scope: {data.sampleSize.toLocaleString()} eligible job records across all charts below.
          </p>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ChartPanel
              title="Country-Wise Demand (Total vs. Remote)"
              subtitle="Comparison of total listings and remote-capable roles by country"
              footnote={`Sample size: n = ${data.sampleSize.toLocaleString()}. "Worldwide / Remote" denotes borderless remote listings open internationally including Bangladesh.`}
            >
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.byCountry} margin={{ top: 8, right: 16, left: 0, bottom: 28 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                    <XAxis dataKey="country_name" angle={-22} textAnchor="end" interval={0} height={60} tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0f172a', border: 'none', borderRadius: '8px', color: '#f8fafc', fontSize: '12px' }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="count" name="Total Listings" fill={CHART_COLORS[0]} radius={[4, 4, 0, 0]} />
                    <Bar dataKey="remote_count" name="Remote Listings" fill={CHART_COLORS[1]} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartPanel>

            <ChartPanel
              title="Job Demand by Occupation"
              subtitle="Horizontal ranking of normalized career families"
              footnote="Occupations are classified deterministically from job titles and source categories."
            >
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.byOccupation} layout="vertical" margin={{ top: 4, right: 20, left: 10, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis type="category" dataKey="name" width={155} tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0f172a', border: 'none', borderRadius: '8px', color: '#f8fafc', fontSize: '12px' }}
                    />
                    <Bar dataKey="count" name="Job Records" fill={CHART_COLORS[2]} radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartPanel>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <ChartPanel
              title="Remote vs. Onsite Split"
              subtitle="Distribution of work arrangements"
              footnote={`n = ${data.sampleSize.toLocaleString()} listings.`}
            >
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.byRemoteType}
                      dataKey="count"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={56}
                      outerRadius={86}
                      paddingAngle={2}
                    >
                      {data.byRemoteType.map((entry, idx) => (
                        <Cell key={entry.name} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0f172a', border: 'none', borderRadius: '8px', color: '#f8fafc', fontSize: '12px' }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </ChartPanel>

            <ChartPanel
              title="Employment Contract Distribution"
              subtitle="Full-time, part-time, contract, and internship share"
              footnote="Normalized from source job_type metadata."
            >
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.byEmploymentType}
                      dataKey="count"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={56}
                      outerRadius={86}
                      paddingAngle={2}
                    >
                      {data.byEmploymentType.map((entry, idx) => (
                        <Cell key={entry.name} fill={CHART_COLORS[(idx + 2) % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0f172a', border: 'none', borderRadius: '8px', color: '#f8fafc', fontSize: '12px' }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </ChartPanel>

            <ChartPanel
              title="Experience Seniority Mix"
              subtitle="Listings segmented by inferred seniority level"
              footnote="Derived from jobLevel field and title seniority cues."
            >
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.byExperienceLevel} margin={{ top: 10, right: 16, left: 0, bottom: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0f172a', border: 'none', borderRadius: '8px', color: '#f8fafc', fontSize: '12px' }}
                    />
                    <Bar dataKey="count" name="Listings" fill={CHART_COLORS[4]} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartPanel>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ChartPanel
              title="Top Hiring Industries"
              subtitle="Industries ranked by volume of eligible job advertisements"
              footnote={`n = ${data.sampleSize.toLocaleString()} listings across ${data.byIndustry.length} industries.`}
            >
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.byIndustry} layout="vertical" margin={{ top: 4, right: 20, left: 10, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis type="category" dataKey="name" width={160} tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0f172a', border: 'none', borderRadius: '8px', color: '#f8fafc', fontSize: '12px' }}
                    />
                    <Bar dataKey="count" name="Listings" fill={CHART_COLORS[1]} radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartPanel>

            <ChartPanel
              title="Job Demand Over Time"
              subtitle="Daily posting count across the filtered observation window"
              footnote="Grouped by UTC calendar date of source publication."
            >
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.overTime} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0f172a', border: 'none', borderRadius: '8px', color: '#f8fafc', fontSize: '12px' }}
                    />
                    <Line type="monotone" dataKey="count" name="Listings" stroke={CHART_COLORS[0]} strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </ChartPanel>
          </div>

          {/* Top Job Titles Table */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Most Frequent Job Titles</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Exact normalized titles appearing most frequently in the filtered dataset
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-5 font-medium">Job Title</th>
                    <th className="py-3 px-4 font-medium text-right">Listings</th>
                    <th className="py-3 px-5 font-medium text-right">Countries Present</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.topTitles.map((row) => (
                    <tr key={row.title} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td className="py-2.5 px-5 font-medium text-slate-900 dark:text-slate-100">{row.title}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {row.count.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-5 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {row.countries}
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
