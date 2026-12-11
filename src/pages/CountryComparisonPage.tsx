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
  ErrorBanner,
  ExportButton,
  ExportExcelButton,
  LoadingSkeleton,
  PageHeader,
} from '../components/ui/DataPrimitives';
import { apiFetch, CHART_COLORS, COUNTRY_COLORS, downloadCsvFile, downloadExcelFile, formatCurrency } from '../lib/api';
import type { CountryComparisonResponse } from '../types/analytics';

const FOCUS_COUNTRY_OPTIONS = [
  { code: 'BGD', name: 'Bangladesh' },
  { code: 'USA', name: 'United States' },
  { code: 'GBR', name: 'United Kingdom' },
  { code: 'DEU', name: 'Germany' },
  { code: 'CAN', name: 'Canada' },
  { code: 'AUS', name: 'Australia' },
  { code: 'IND', name: 'India' },
];

export function CountryComparisonPage() {
  const [selected, setSelected] = useState<string[]>(['BGD', 'USA', 'GBR', 'DEU', 'IND']);
  const [data, setData] = useState<CountryComparisonResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const toggleCountry = (code: string) => {
    setSelected((prev) => {
      if (prev.includes(code)) {
        if (prev.length <= 2) return prev; // keep at least 2 for comparison
        return prev.filter((c) => c !== code);
      }
      return [...prev, code];
    });
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<CountryComparisonResponse>(
        `/api/analytics/countries?countries=${encodeURIComponent(selected.join(','))}`
      );
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load country comparison data.');
    } finally {
      setLoading(false);
    }
  }, [selected]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const exportHeaders = [
    'Country Code',
    'Country',
    'Official Unemployment (%)',
    'Unemployment Year',
    'Graduate Unemp. (%)',
    'Labor Participation (%)',
    'Employment Ratio (%)',
    'Total Labor Force (M)',
    'Services Employment Share (%)',
    'GDP per Capita (USD)',
    'Collected Job Ads (n)',
    'Remote Share (%)',
    'Median Disclosed Ad Salary (USD)',
    'Salary Sample Size (n)',
  ];

  const getExportRows = () =>
    data
      ? data.countries.map((c) => [
          c.country_code,
          c.country_name,
          c.officialLabor.unemploymentRate?.value ?? '',
          c.officialLabor.unemploymentRate?.year ?? '',
          c.officialLabor.advancedEduUnemployment?.value ?? '',
          c.officialLabor.laborParticipation?.value ?? '',
          c.officialLabor.employmentRatio?.value ?? '',
          c.officialLabor.totalLaborForce?.value ?? '',
          c.officialLabor.servicesShare?.value ?? '',
          c.officialLabor.gdpPerCapita?.value ?? '',
          c.jobAdvertisements.totalAds,
          c.jobAdvertisements.remoteSharePct ?? '',
          c.jobAdvertisements.medianSalaryUsd ?? '',
          c.jobAdvertisements.salarySampleSize,
        ])
      : [];

  const handleExport = () => {
    if (!data) return;
    downloadCsvFile(`country-comparison-${new Date().toISOString().slice(0, 10)}.csv`, exportHeaders, getExportRows());
  };

  const handleExportExcel = () => {
    if (!data) return;
    downloadExcelFile(
      `country-comparison-${new Date().toISOString().slice(0, 10)}.xls`,
      'Country Comparison',
      exportHeaders,
      getExportRows()
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        meta="Bangladesh & International Labor Benchmarks"
        title="Country Comparison"
        description="Compare Bangladesh alongside major global economies. Official macroeconomic labor statistics (World Bank / ILO, U.S. BLS, Eurostat) are strictly separated from collected public job-advertisement counts."
        actions={
          <>
            <ExportButton label="Export CSV" onClick={handleExport} disabled={!data} />
            <ExportExcelButton label="Export Excel" onClick={handleExportExcel} disabled={!data} />
          </>
        }
      />

      {/* Interactive Country Multi-Selector */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
            Select Countries to Compare (minimum 2)
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {FOCUS_COUNTRY_OPTIONS.map((c) => {
              const isSelected = selected.includes(c.code);
              return (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => toggleCountry(c.code)}
                  aria-pressed={isSelected}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                    isSelected
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {c.name} ({c.code})
                </button>
              );
            })}
          </div>
        </div>
        {data && (
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Borderless Worldwide Remote listings also accessible from Bangladesh: {data.worldwideRemoteOpenings.toLocaleString()}
          </p>
        )}
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void loadData()} />}

      {loading && !data ? (
        <LoadingSkeleton />
      ) : data ? (
        <>
          {/* Section A: Official Labor-Market Statistics (World Bank / ILO) */}
          <div className="space-y-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                01. Official National Labor Statistics
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Source: {data.methodology.officialSource}. Annual national indicators — distinct from online vacancy counts.
              </p>
            </div>

            {/* Side-by-Side Official KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
              {data.countries.map((c) => (
                <div
                  key={c.country_code}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
                >
                  <div className="flex items-baseline justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{c.country_name}</h3>
                    <span className="text-xs font-mono text-slate-500 dark:text-slate-400">{c.country_code}</span>
                  </div>
                  <dl className="space-y-2 text-xs">
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">Unemployment</dt>
                      <dd className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                        {c.officialLabor.unemploymentRate
                          ? `${c.officialLabor.unemploymentRate.value}% (${c.officialLabor.unemploymentRate.year})`
                          : '—'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">Youth Unemp. (15–24)</dt>
                      <dd className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                        {c.officialLabor.youthUnemployment
                          ? `${c.officialLabor.youthUnemployment.value}%`
                          : '—'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">Labor Participation</dt>
                      <dd className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                        {c.officialLabor.laborParticipation
                          ? `${c.officialLabor.laborParticipation.value}%`
                          : '—'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">Employment Ratio</dt>
                      <dd className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                        {c.officialLabor.employmentRatio
                          ? `${c.officialLabor.employmentRatio.value}%`
                          : '—'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">Services Sector Share</dt>
                      <dd className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                        {c.officialLabor.servicesShare
                          ? `${c.officialLabor.servicesShare.value}%`
                          : '—'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">Graduate Unemp. (Adv.)</dt>
                      <dd className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                        {c.officialLabor.advancedEduUnemployment
                          ? `${c.officialLabor.advancedEduUnemployment.value}%`
                          : '—'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">Total Labor Force</dt>
                      <dd className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                        {c.officialLabor.totalLaborForce
                          ? `${c.officialLabor.totalLaborForce.value}M`
                          : '—'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">GDP per Capita</dt>
                      <dd className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                        {c.officialLabor.gdpPerCapita
                          ? `$${Math.round(c.officialLabor.gdpPerCapita.value).toLocaleString()}`
                          : '—'}
                      </dd>
                    </div>
                  </dl>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <ChartPanel
                title="Labor Participation vs. Employment-to-Population Ratio"
                subtitle="Latest official World Bank / ILO annual observation per selected country (%)"
                footnote="Indicator codes: SL.TLF.CACT.ZS (Labor force participation 15+) and SL.EMP.TOTL.SP.ZS (Employment ratio 15+)."
              >
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={data.countries.map((c) => ({
                        name: c.country_name,
                        participation: c.officialLabor.laborParticipation?.value ?? 0,
                        employment: c.officialLabor.employmentRatio?.value ?? 0,
                      }))}
                      margin={{ top: 8, right: 16, left: 0, bottom: 16 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                      <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
                      <YAxis unit="%" domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} />
                      <Tooltip
                        contentStyle={{ backgroundColor: '#0f172a', border: 'none', borderRadius: '8px', color: '#f8fafc', fontSize: '12px' }}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Bar dataKey="participation" name="Labor Participation %" fill={CHART_COLORS[0]} radius={[4, 4, 0, 0]} />
                      <Bar dataKey="employment" name="Employment Ratio %" fill={CHART_COLORS[1]} radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartPanel>

              <ChartPanel
                title="Historical Unemployment Rate Trajectory"
                subtitle="Official annual unemployment rate (% of total labor force, 2010–latest)"
                footnote="Source: World Bank Open Data API (SL.UEM.TOTL.ZS, ILO modeled estimates)."
              >
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={data.unemploymentTrend} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                      <XAxis dataKey="year" tick={{ fontSize: 11, fill: '#64748b' }} />
                      <YAxis unit="%" tick={{ fontSize: 11, fill: '#64748b' }} />
                      <Tooltip
                        contentStyle={{ backgroundColor: '#0f172a', border: 'none', borderRadius: '8px', color: '#f8fafc', fontSize: '12px' }}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      {data.countries.map((c, idx) => (
                        <Line
                          key={c.country_code}
                          type="monotone"
                          dataKey={c.country_code}
                          name={c.country_name}
                          stroke={COUNTRY_COLORS[c.country_code] || CHART_COLORS[idx % CHART_COLORS.length]}
                          strokeWidth={2}
                          dot={false}
                        />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </ChartPanel>
            </div>
          </div>

          {/* Section B: Collected Job Advertisement Comparison (Strictly Separated) */}
          <div className="space-y-4 pt-4 border-t border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                02. Collected Job-Advertisement Market Signals
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {data.methodology.separationNote} Active Bangladesh postings are synced live from participating SmartRecruiters employers (foodpanda / Delivery Hero BD, Avery Dennison BD, H&amp;M Group BD, ShopUp BD, Primark BD), and additional historical Bangladesh Career Bridge CSV archives can be imported on the Data Sources page.
              </p>
            </div>

            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-5 font-medium">Country</th>
                      <th className="py-3 px-4 font-medium text-right">Collected Ads</th>
                      <th className="py-3 px-4 font-medium text-right">Remote Share</th>
                      <th className="py-3 px-4 font-medium text-right">Median Disclosed Pay (USD)</th>
                      <th className="py-3 px-4 font-medium">Top Requested Skills</th>
                      <th className="py-3 px-5 font-medium">Leading Occupation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {data.countries.map((c) => (
                      <tr key={c.country_code} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                        <td className="py-3 px-5">
                          <span className="font-medium text-slate-900 dark:text-slate-100">{c.country_name}</span>
                          <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">{c.region}</span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                          {c.jobAdvertisements.totalAds.toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {c.jobAdvertisements.remoteSharePct !== null
                            ? `${c.jobAdvertisements.remoteSharePct}%`
                            : 'No local ads'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                          {c.jobAdvertisements.medianSalaryUsd
                            ? `${formatCurrency(c.jobAdvertisements.medianSalaryUsd, 'USD')} (n=${c.jobAdvertisements.salarySampleSize})`
                            : 'Not disclosed'}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                          {c.jobAdvertisements.topSkills.length > 0
                            ? c.jobAdvertisements.topSkills.map((s) => `${s.name} (${s.count})`).join(' · ')
                            : 'No country-tagged job ads stored yet'}
                        </td>
                        <td className="py-3 px-5 text-xs text-slate-600 dark:text-slate-300">
                          {c.jobAdvertisements.topOccupations[0]
                            ? `${c.jobAdvertisements.topOccupations[0].name} (${c.jobAdvertisements.topOccupations[0].count})`
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                FX Reference: {data.methodology.exchangeRateSource} ({data.methodology.exchangeRateDate || 'latest'}). Job ad salaries reflect only listings with validated disclosed pay and are never national averages.
              </div>
            </section>
          </div>
        </>
      ) : null}
    </div>
  );
}
