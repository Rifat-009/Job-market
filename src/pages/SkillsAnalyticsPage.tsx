import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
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
import type { FilterOptionsResponse, SkillsAnalyticsResponse } from '../types/analytics';

export function SkillsAnalyticsPage({ filterOptions }: { filterOptions: FilterOptionsResponse | null }) {
  const [country, setCountry] = useState('ALL');
  const [industry, setIndustry] = useState('ALL');
  const [occupation, setOccupation] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [compareSkills, setCompareSkills] = useState<string[]>([]);

  const [data, setData] = useState<SkillsAnalyticsResponse | null>(null);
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
        dateFrom,
        compare: compareSkills.length > 0 ? compareSkills.join(',') : undefined,
      });
      const res = await apiFetch<SkillsAnalyticsResponse>(`/api/analytics/skills${qs}`);
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load skills analytics.');
    } finally {
      setLoading(false);
    }
  }, [country, industry, occupation, dateFrom, compareSkills]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const toggleCompareSkill = (skillName: string) => {
    setCompareSkills((prev) => {
      if (prev.includes(skillName)) return prev.filter((s) => s !== skillName);
      if (prev.length >= 5) return [...prev.slice(1), skillName];
      return [...prev, skillName];
    });
  };

  const resetFilters = () => {
    setCountry('ALL');
    setIndustry('ALL');
    setOccupation('ALL');
    setDateFrom('');
    setCompareSkills([]);
  };

  const handleExport = () => {
    if (!data) return;
    downloadCsvFile(
      `skills-analytics-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Skill', 'Category', 'Matching Jobs', 'Share of Eligible Jobs (%)', 'Countries Present', 'Taxonomy'],
      data.ranking.map((r) => [r.name, r.category, r.count, r.sharePct, r.country_count, r.taxonomy_source])
    );
  };

  const handleExportExcel = () => {
    if (!data) return;
    downloadExcelFile(
      `skills-analytics-${new Date().toISOString().slice(0, 10)}.xls`,
      'Skills Analytics',
      ['Skill', 'Category', 'Matching Jobs', 'Share of Eligible Jobs (%)', 'Countries Present', 'Taxonomy'],
      data.ranking.map((r) => [r.name, r.category, r.count, r.sharePct, r.country_count, r.taxonomy_source])
    );
  };

  const activeCompared = data?.selectedSkills || [];

  return (
    <div className="space-y-6">
      <PageHeader
        meta="O*NET & ESCO Aligned Skill Taxonomy Extraction"
        title="Skills Analytics"
        description="Measure explicit skill demand across collected job advertisements, compare multiple skills across countries and dates, and inspect co-occurring skill bundles."
        actions={
          <>
            <ExportButton
              label="Export CSV"
              onClick={handleExport}
              disabled={!data || data.ranking.length === 0}
            />
            <ExportExcelButton
              label="Export Excel"
              onClick={handleExportExcel}
              disabled={!data || data.ranking.length === 0}
            />
          </>
        }
      />

      {/* Filter Controls */}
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

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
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
            <button
              type="button"
              onClick={resetFilters}
              className="h-10 px-3 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
            >
              Reset
            </button>
          </div>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void loadData()} />}

      {loading && !data ? (
        <LoadingSkeleton />
      ) : data && data.eligibleJobCount === 0 ? (
        <EmptyState
          title="No job records match these skill filters"
          description="Broaden your country, industry, occupation, or date filter to analyze skill mentions across stored listings."
          actionLabel="Reset Filters"
          onAction={resetFilters}
        />
      ) : data ? (
        <>
          {/* Multi-skill interactive comparison selector */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Select up to 5 skills to compare across countries and publication dates
              </p>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                Eligible denominator: n = {data.eligibleJobCount.toLocaleString()} jobs
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {data.ranking.slice(0, 18).map((s) => {
                const isSelected = activeCompared.includes(s.name);
                return (
                  <button
                    key={s.name}
                    type="button"
                    onClick={() => toggleCompareSkill(s.name)}
                    aria-pressed={isSelected}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {s.name} ({s.sharePct}%)
                  </button>
                );
              })}
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ChartPanel
              title="Top Demanded Skills (% of Eligible Listings)"
              subtitle="Click any skill chip above to include it in the comparison charts"
              footnote={`Denominator: ${data.eligibleJobCount.toLocaleString()} eligible job advertisements.`}
            >
              <div className="h-80 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.ranking.slice(0, 12)} layout="vertical" margin={{ top: 4, right: 20, left: 10, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} horizontal={false} />
                    <XAxis type="number" unit="%" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis type="category" dataKey="name" width={145} tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip
                      formatter={(val: unknown, _n: unknown, props: { payload?: { count?: number; category?: string } }) => [
                        `${val}% (${props?.payload?.count ?? 0} jobs · ${props?.payload?.category ?? ''})`,
                        'Mention Rate',
                      ]}
                      contentStyle={{ backgroundColor: '#0f172a', border: 'none', borderRadius: '8px', color: '#f8fafc', fontSize: '12px' }}
                    />
                    <Bar dataKey="sharePct" name="Share %" fill={CHART_COLORS[0]} radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartPanel>

            <ChartPanel
              title="Compared Skills by Country"
              subtitle={`Job record mentions for: ${activeCompared.join(', ')}`}
              footnote="Grouped by normalized ISO-3 country code."
            >
              <div className="h-80 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.skillByCountry} margin={{ top: 8, right: 16, left: 0, bottom: 24 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                    <XAxis dataKey="country_name" angle={-18} textAnchor="end" height={54} tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0f172a', border: 'none', borderRadius: '8px', color: '#f8fafc', fontSize: '12px' }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    {activeCompared.map((skill, idx) => (
                      <Bar key={skill} dataKey={skill} fill={CHART_COLORS[idx % CHART_COLORS.length]} radius={[3, 3, 0, 0]} />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartPanel>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2">
              <ChartPanel
                title="Skill Demand Over Publication Dates"
                subtitle="Daily mention counts for selected comparison skills"
                footnote="Based on source publication date across the stored observation window."
              >
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={data.skillOverTime} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                      <Tooltip
                        contentStyle={{ backgroundColor: '#0f172a', border: 'none', borderRadius: '8px', color: '#f8fafc', fontSize: '12px' }}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      {activeCompared.map((skill, idx) => (
                        <Line
                          key={skill}
                          type="monotone"
                          dataKey={skill}
                          stroke={CHART_COLORS[idx % CHART_COLORS.length]}
                          strokeWidth={2}
                          dot={false}
                        />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </ChartPanel>
            </div>

            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Technical vs. Soft Skills</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-4">
                Aggregate extraction counts by O*NET/ESCO skill category
              </p>
              <div className="space-y-4">
                {data.categorySplit.map((cat) => {
                  const totalMentions = data.categorySplit.reduce((acc, c) => acc + c.mentions, 0) || 1;
                  const pct = Number(((cat.mentions / totalMentions) * 100).toFixed(1));
                  return (
                    <div key={cat.category} className="space-y-1.5">
                      <div className="flex items-baseline justify-between text-xs">
                        <span className="font-medium text-slate-800 dark:text-slate-200">{cat.category} Skills</span>
                        <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                          {cat.mentions.toLocaleString()} mentions ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${cat.category === 'Technical' ? 'bg-blue-700' : 'bg-teal-600'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Present in {cat.jobs_with_category.toLocaleString()} distinct job records
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800">
                <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-2">
                  Top Co-Occurring Skill Pairs
                </h3>
                <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {data.coOccurrence.slice(0, 6).map((p) => (
                    <li key={`${p.skill_a}-${p.skill_b}`} className="py-1.5 flex items-center justify-between gap-2">
                      <span className="text-slate-700 dark:text-slate-300">
                        {p.skill_a} + {p.skill_b}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {p.pair_count.toLocaleString()} ads
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          </div>

          {/* Methodology disclosure */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Keyword-Matching Methodology &amp; Limitations
            </h2>
            <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {data.methodologyNote}
            </p>
          </section>
        </>
      ) : null}
    </div>
  );
}
