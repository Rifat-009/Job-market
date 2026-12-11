import { useCallback, useEffect, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ExternalLink } from 'lucide-react';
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
} from '../components/ui/DataPrimitives';
import { apiFetch, CHART_COLORS, COUNTRY_COLORS, downloadCsvFile, downloadExcelFile } from '../lib/api';
import type { EmploymentTrendsResponse } from '../types/analytics';

const FOCUS_COUNTRIES = [
  { code: 'BGD', name: 'Bangladesh' },
  { code: 'USA', name: 'United States' },
  { code: 'GBR', name: 'United Kingdom' },
  { code: 'DEU', name: 'Germany' },
  { code: 'CAN', name: 'Canada' },
  { code: 'AUS', name: 'Australia' },
  { code: 'IND', name: 'India' },
];

function formatIndicatorValue(value: number, unit: string): string {
  if (unit === 'USD') {
    return `$${Math.round(value).toLocaleString()}`;
  }
  if (unit === 'M') {
    return `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}M`;
  }
  return `${value}${unit}`;
}

export function EmploymentTrendsPage() {
  const [selectedCountries, setSelectedCountries] = useState<string[]>(['BGD', 'USA', 'GBR', 'DEU', 'IND']);
  const [indicator, setIndicator] = useState('SL.UEM.TOTL.ZS');
  const [yearFrom, setYearFrom] = useState('2012');
  const [yearTo, setYearTo] = useState('2025');

  const [data, setData] = useState<EmploymentTrendsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const handleIndicatorChange = (nextCode: string) => {
    setIndicator(nextCode);
    if (nextCode.startsWith('BLS.') && !selectedCountries.includes('USA')) {
      setSelectedCountries((prev) => [...prev, 'USA']);
    } else if (nextCode.startsWith('EUROSTAT.') && !selectedCountries.includes('DEU')) {
      setSelectedCountries((prev) => [...prev, 'DEU']);
    }
  };

  const toggleCountry = (code: string) => {
    setSelectedCountries((prev) => {
      if (prev.includes(code)) {
        if (prev.length <= 1) return prev;
        return prev.filter((c) => c !== code);
      }
      return [...prev, code];
    });
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        countries: selectedCountries.join(','),
        indicator,
        yearFrom,
        yearTo,
      });
      const res = await apiFetch<EmploymentTrendsResponse>(`/api/analytics/employment?${qs.toString()}`);
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load official labor indicators.');
    } finally {
      setLoading(false);
    }
  }, [selectedCountries, indicator, yearFrom, yearTo]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleExport = () => {
    if (!data) return;
    downloadCsvFile(
      `employment-trends-${indicator}-${yearFrom}-${yearTo}.csv`,
      ['Country Code', 'Country', 'Indicator Code', 'Indicator Name', 'Year', 'Value', 'Unit'],
      data.tableRows.map((r) => [
        r.country_code,
        r.country_name,
        r.indicator_code,
        r.indicator_name,
        r.year,
        r.value,
        r.unit,
      ])
    );
  };

  const handleExportExcel = () => {
    if (!data) return;
    downloadExcelFile(
      `employment-trends-${indicator}-${yearFrom}-${yearTo}.xls`,
      'Employment Trends',
      ['Country Code', 'Country', 'Indicator Code', 'Indicator Name', 'Year', 'Value', 'Unit'],
      data.tableRows.map((r) => [
        r.country_code,
        r.country_name,
        r.indicator_code,
        r.indicator_name,
        r.year,
        r.value,
        r.unit,
      ])
    );
  };

  const years = Array.from({ length: 16 }, (_, i) => String(2010 + i));

  return (
    <div className="space-y-6">
      <PageHeader
        meta="Official Annual Macroeconomic Labor Indicators · World Bank · U.S. BLS · Eurostat"
        title="Employment Trends"
        description="Explore verified historical employment, unemployment, youth unemployment, labor-force participation, and sectoral structure series from the World Bank Open Data API, U.S. Bureau of Labor Statistics (BLS), and European Commission Eurostat."
        actions={
          <>
            <ExportButton label="Export CSV" onClick={handleExport} disabled={!data || data.tableRows.length === 0} />
            <ExportExcelButton label="Export Excel" onClick={handleExportExcel} disabled={!data || data.tableRows.length === 0} />
          </>
        }
      />

      {/* Controls */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
          <div className="md:col-span-2">
            <FilterSelect
              label="Labor-Market Indicator"
              value={indicator}
              onChange={handleIndicatorChange}
              options={
                data && data.availableIndicators.length > 0
                  ? data.availableIndicators.map((i) => ({ value: i.indicator_code, label: i.indicator_name }))
                  : [{ value: 'SL.UEM.TOTL.ZS', label: 'Unemployment rate (% of total labor force)' }]
              }
            />
          </div>
          <FilterSelect
            label="Start Year"
            value={yearFrom}
            onChange={(v) => {
              setYearFrom(v);
              if (Number(v) > Number(yearTo)) setYearTo(v);
            }}
            options={years.map((y) => ({ value: y, label: y }))}
          />
          <FilterSelect
            label="End Year"
            value={yearTo}
            onChange={setYearTo}
            options={years.filter((y) => Number(y) >= Number(yearFrom)).map((y) => ({ value: y, label: y }))}
          />
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-400">Countries</p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedCountries(['BGD'])}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer whitespace-nowrap"
              >
                Bangladesh Only
              </button>
              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => setSelectedCountries(['BGD', 'USA', 'GBR', 'DEU', 'IND'])}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer whitespace-nowrap"
              >
                Bangladesh vs. Global
              </button>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {FOCUS_COUNTRIES.map((c) => {
              const active = selectedCountries.includes(c.code);
              return (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => toggleCountry(c.code)}
                  aria-pressed={active}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {c.name}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void loadData()} />}

      {loading && !data ? (
        <LoadingSkeleton />
      ) : data && data.series.length === 0 ? (
        <EmptyState
          title="No historical indicator observations in this range"
          description="World Bank labor series may still be synchronizing, or no values were published for the chosen year span."
          actionLabel="Retry Query"
          onAction={() => void loadData()}
        />
      ) : data ? (
        <>
          {/* Latest Available Observation Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-4">
            {data.latestObservations.map((obs) => (
              <KpiCard
                key={obs.country_code}
                label={obs.country_name}
                value={formatIndicatorValue(obs.value, obs.unit)}
                subtext={`Latest official observation: ${obs.year}`}
              />
            ))}
          </div>

          <ChartPanel
            title={data.indicator?.indicator_name || indicator}
            subtitle={`Official annual time series (${yearFrom}–${yearTo})`}
            headerAction={
              <a
                href={data.sourceInfo.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
              >
                <span>Official Indicator Page</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            }
            footnote={`${data.sourceInfo.name}. ${data.sourceInfo.disclaimer}`}
          >
            <div className="h-80 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.series} margin={{ top: 10, right: 20, left: 10, bottom: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                  <XAxis dataKey="year" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickFormatter={(v: number) => formatIndicatorValue(v, data.indicator?.unit || '%')}
                    width={68}
                  />
                  <Tooltip
                    formatter={(val: unknown) => formatIndicatorValue(Number(val), data.indicator?.unit || '%')}
                    contentStyle={{ backgroundColor: '#0f172a', border: 'none', borderRadius: '8px', color: '#f8fafc', fontSize: '12px' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  {selectedCountries.map((code, idx) => {
                    const label = FOCUS_COUNTRIES.find((c) => c.code === code)?.name || code;
                    return (
                      <Line
                        key={code}
                        type="monotone"
                        dataKey={code}
                        name={label}
                        stroke={COUNTRY_COLORS[code] || CHART_COLORS[idx % CHART_COLORS.length]}
                        strokeWidth={2.2}
                        dot={{ r: 2.5 }}
                      />
                    );
                  })}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </ChartPanel>

          {/* Historical Data Table */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Historical Observations Table ({data.tableRows.length.toLocaleString()} rows)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Original annual units preserved verbatim from {data.sourceInfo.name}
              </p>
            </div>
            <div className="overflow-x-auto max-h-96">
              <table className="w-full text-left border-collapse text-sm">
                <thead className="sticky top-0 bg-white dark:bg-slate-900">
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-5 font-medium">Year</th>
                    <th className="py-3 px-4 font-medium">Country</th>
                    <th className="py-3 px-4 font-medium">Indicator Code</th>
                    <th className="py-3 px-5 font-medium text-right">Official Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.tableRows.map((row) => (
                    <tr key={`${row.country_code}-${row.year}`} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td className="py-2.5 px-5 font-mono tabular-nums text-slate-900 dark:text-slate-100">{row.year}</td>
                      <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">
                        {row.country_name} ({row.country_code})
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-500 dark:text-slate-400">{row.indicator_code}</td>
                      <td className="py-2.5 px-5 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                        {formatIndicatorValue(row.value, row.unit)}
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
