import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Lock, LogOut, RefreshCw, Upload } from 'lucide-react';
import {
  ErrorBanner,
  LoadingSkeleton,
  PageHeader,
  StatusLabel,
} from '../components/ui/DataPrimitives';
import { apiFetch, formatDateTime } from '../lib/api';
import type { SourcesStatusResponse } from '../types/analytics';

interface AdminStatus {
  configuredViaEnv: boolean;
  claimedInDb: boolean;
  needsInitialClaim: boolean;
  authenticated: boolean;
}

const SOURCE_TYPE_GROUPS: Array<{ key: string; title: string; subtitle: string }> = [
  {
    key: 'job_advertisements',
    title: '01. Live Job Advertisement APIs',
    subtitle: 'Publicly documented job boards and participating employer career endpoints.',
  },
  {
    key: 'official_labor_statistics',
    title: '02. Official Labor-Market Statistics',
    subtitle: 'Annual macroeconomic labor indicators — strictly separated from vacancy postings.',
  },
  {
    key: 'currency_rates',
    title: '03. Exchange Rate & Salary Normalization References',
    subtitle: 'Public reference FX rates used strictly alongside original disclosed currencies.',
  },
  {
    key: 'historical_research_dataset',
    title: '04. Historical Research Datasets',
    subtitle: 'Verified downloadable CSV datasets (such as Bangladesh Career Bridge & BBS) flagged strictly as historical.',
  },
  {
    key: 'taxonomy',
    title: '05. Occupation & Skill Taxonomies',
    subtitle: 'Structured skill dictionaries aligned with O*NET and ESCO frameworks.',
  },
];

export function DataSourcesPage({
  adminToken,
  onSetAdminToken,
  onDataUpdated,
}: {
  adminToken: string | null;
  onSetAdminToken: (token: string | null) => void;
  onDataUpdated: () => void;
}) {
  const [data, setData] = useState<SourcesStatusResponse | null>(null);
  const [adminStatus, setAdminStatus] = useState<AdminStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [syncingKey, setSyncingKey] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const [datasetLabel, setDatasetLabel] = useState('Bangladesh Career Bridge Historical CSV');
  const [csvFileName, setCsvFileName] = useState<string | null>(null);
  const [csvContent, setCsvContent] = useState<string>('');
  const [importingCsv, setImportingCsv] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const headers: Record<string, string> = adminToken ? { Authorization: `Bearer ${adminToken}` } : {};
      const [sourcesRes, authRes] = await Promise.all([
        apiFetch<SourcesStatusResponse>('/api/sources'),
        apiFetch<AdminStatus>('/api/admin/status', { headers }),
      ]);
      setData(sourcesRes);
      setAdminStatus(authRes);
      if (adminToken && !authRes.authenticated) {
        onSetAdminToken(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load data source registry.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, onSetAdminToken]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError(null);
    try {
      const endpoint = adminStatus?.needsInitialClaim ? '/api/admin/claim' : '/api/admin/login';
      const res = await apiFetch<{ ok: boolean; token: string }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ passcode }),
      });
      onSetAdminToken(res.token);
      setPasscode('');
      setActionMessage(
        adminStatus?.needsInitialClaim
          ? 'Administrator passcode claimed and unlocked for this session.'
          : 'Administrator session unlocked.'
      );
      await loadAll();
    } catch (e) {
      setAuthError(e instanceof Error ? e.message : 'Authentication failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    if (adminToken) {
      await apiFetch('/api/admin/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      }).catch(() => {});
    }
    onSetAdminToken(null);
    setActionMessage('Administrator session locked.');
  };

  const handleTriggerSync = async (sourceKey: string) => {
    if (!adminToken) return;
    setSyncingKey(sourceKey);
    setActionMessage(null);
    setError(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        results: Array<{ sourceKey: string; status: string; recordsInserted: number; recordsUpdated: number }>;
      }>('/api/sync', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ sourceKey }),
      });
      const summary = res.results
        .map((r) => `${r.sourceKey}: ${r.status} (+${r.recordsInserted} new, ${r.recordsUpdated} updated)`)
        .join(' · ');
      setActionMessage(`Synchronization completed — ${summary}`);
      await loadAll();
      onDataUpdated();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Synchronization failed.');
    } finally {
      setSyncingKey(null);
    }
  };

  const handleCsvFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setError('Only .csv files are accepted for historical dataset import.');
      return;
    }
    if (file.size > 2_000_000) {
      setError('CSV file exceeds the 2 MB upload limit.');
      return;
    }
    setCsvFileName(file.name);
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      setCsvContent(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.readAsText(file);
  };

  const handleCsvImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || !csvContent.trim()) return;
    setImportingCsv(true);
    setError(null);
    setActionMessage(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        result: { recordsReceived: number; recordsInserted: number; recordsUpdated: number; recordsRejected: number };
      }>('/api/import/csv', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ datasetLabel: datasetLabel.trim(), csvContent }),
      });
      setActionMessage(
        `Historical CSV imported (${res.result.recordsInserted} inserted, ${res.result.recordsUpdated} updated, ${res.result.recordsRejected} rejected). All imported rows are labeled as historical archive records.`
      );
      setCsvContent('');
      setCsvFileName(null);
      await loadAll();
      onDataUpdated();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Historical CSV import failed.');
    } finally {
      setImportingCsv(false);
    }
  };

  return (
    <div className="space-y-8">
      <PageHeader
        meta="Source Attribution, Sync Controls & Data Pipeline Documentation"
        title="Data Sources & Methodology"
        description="Full provenance for every integrated API and dataset, live synchronization audit logs, historical CSV research dataset import, and documentation of cleaning, deduplication, currency conversion, and skill extraction."
        actions={
          adminToken ? (
            <>
              <button
                type="button"
                disabled={syncingKey !== null}
                onClick={() => void handleTriggerSync('all')}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingKey === 'all' ? 'animate-spin' : ''}`} />
                <span>{syncingKey === 'all' ? 'Synchronizing All...' : 'Sync All Sources'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Lock Admin</span>
              </button>
            </>
          ) : undefined
        }
      />

      {error && <ErrorBanner message={error} onRetry={() => void loadAll()} />}

      {actionMessage && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 px-4 py-3 text-xs text-emerald-900 dark:text-emerald-200">
          {actionMessage}
        </div>
      )}

      {/* Administrator Unlock / First-Run Claim Panel */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Lock className="w-4 h-4 text-slate-500" aria-hidden="true" />
              <span>Protected Data Synchronization &amp; CSV Import Controls</span>
            </div>
            <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {adminToken
                ? 'Administrator access is active for this session (in-memory Bearer token). You can trigger source-by-source synchronization or import verified historical CSV datasets below.'
                : adminStatus?.needsInitialClaim
                  ? 'First-run setup: Set an administrator passcode (min. 6 characters) to protect manual API syncs and CSV dataset imports. You can also configure ADMIN_SYNC_PASSCODE in server environment secrets.'
                  : 'Public analytics remain open to all visitors. Enter the administrator passcode to run manual API syncs or import historical CSV datasets.'}
            </p>
          </div>

          {!adminToken && adminStatus && (
            <form onSubmit={handleAdminSubmit} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
              <input
                type="password"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder={adminStatus.needsInitialClaim ? 'Create admin passcode (6+ chars)' : 'Enter admin passcode'}
                required
                minLength={adminStatus.needsInitialClaim ? 6 : 1}
                className="h-10 px-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 min-w-[230px]"
              />
              <button
                type="submit"
                disabled={authBusy}
                className="h-10 px-4 text-xs font-medium rounded-lg bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                {authBusy
                  ? 'Verifying...'
                  : adminStatus.needsInitialClaim
                    ? 'Claim Admin Passcode'
                    : 'Unlock Sync Controls'}
              </button>
            </form>
          )}
        </div>
        {authError && <p className="mt-2.5 text-xs text-rose-600 dark:text-rose-400">{authError}</p>}
      </section>

      {loading && !data ? (
        <LoadingSkeleton rows={6} />
      ) : data ? (
        <>
          {/* Autonomous Free Real-World Sync Schedule Summary */}
          {data.autoSync && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Autonomous Real-World Data Refresh Schedule (Zero-Key Free Setup)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Configured via server environment variables (<code className="font-mono">ENABLE_AUTO_SYNC</code>, <code className="font-mono">SYNC_ON_STARTUP</code>, <code className="font-mono">AUTO_SYNC_INTERVAL_MINUTES</code>) — automatically keeps Bangladesh and global data current over time.
                  </p>
                </div>
                <StatusLabel status={data.autoSync.enabled ? 'connected' : 'paused'} />
              </div>
              <dl className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Active Free Live APIs</dt>
                  <dd className="mt-1 font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                    {data.autoSync.activeFreeSourcesCount} Connected (Zero Keys)
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Refresh Cadence</dt>
                  <dd className="mt-1 font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                    {data.autoSync.enabled ? `Every ${data.autoSync.intervalMinutes} min (${Math.round(data.autoSync.intervalMinutes / 60)}h)` : 'Manual Only'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Last Completed Sync</dt>
                  <dd className="mt-1 font-mono tabular-nums text-slate-800 dark:text-slate-200">
                    {data.autoSync.lastSyncAt ? formatDateTime(data.autoSync.lastSyncAt) : 'Startup sync running...'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Next Scheduled Refresh</dt>
                  <dd className="mt-1 font-mono tabular-nums text-slate-800 dark:text-slate-200">
                    {data.autoSync.nextScheduledSyncAt ? formatDateTime(data.autoSync.nextScheduledSyncAt) : '—'}
                  </dd>
                </div>
              </dl>
            </section>
          )}

          {/* Categorized Data Sources Registry */}
          <div className="space-y-8">
            {SOURCE_TYPE_GROUPS.map((group) => {
              const items = data.sources.filter(
                (s) => s.source_type === group.key && s.status !== 'credentials_required'
              );
              if (items.length === 0) return null;
              return (
                <section key={group.key} className="space-y-3">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{group.title}</h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{group.subtitle}</p>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {items.map((src) => {
                      const canManualSync =
                        adminToken &&
                        [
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
                          'worldbank',
                          'bls',
                          'eurostat',
                          'frankfurter',
                          'adzuna',
                          'usajobs',
                        ].includes(src.source_key);
                      return (
                        <article
                          key={src.source_key}
                          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
                        >
                          <div className="space-y-2.5">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                                  {src.source_name}
                                </h3>
                                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{src.provider}</p>
                              </div>
                              <StatusLabel status={src.status} />
                            </div>

                            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
                              <div>
                                <dt className="text-slate-500 dark:text-slate-400">Countries Covered</dt>
                                <dd className="mt-0.5 text-slate-800 dark:text-slate-200">{src.country_coverage}</dd>
                              </div>
                              <div>
                                <dt className="text-slate-500 dark:text-slate-400">Data Period / Last Sync</dt>
                                <dd className="mt-0.5 font-mono tabular-nums text-slate-800 dark:text-slate-200">
                                  {src.data_period} · {src.last_sync_at ? formatDateTime(src.last_sync_at) : 'Never'}
                                </dd>
                              </div>
                              <div className="sm:col-span-2">
                                <dt className="text-slate-500 dark:text-slate-400">Stored Records</dt>
                                <dd className="mt-0.5 font-mono tabular-nums text-slate-800 dark:text-slate-200">
                                  {src.source_type === 'official_labor_statistics'
                                    ? `${src.stored_indicator_count.toLocaleString()} official indicator observations`
                                    : src.source_type === 'currency_rates'
                                      ? `${data.exchangeRates.count} reference currencies (${data.exchangeRates.rateDate || 'latest'})`
                                      : src.source_type === 'taxonomy'
                                        ? '38 O*NET/ESCO core skills + live European Commission ESCO REST API lookup'
                                        : `${src.stored_job_count.toLocaleString()} normalized job listings`}
                                </dd>
                              </div>
                              <div className="sm:col-span-2">
                                <dt className="text-slate-500 dark:text-slate-400">License &amp; Attribution</dt>
                                <dd className="mt-0.5 text-slate-700 dark:text-slate-300">
                                  {src.license_info}. {src.attribution}
                                </dd>
                              </div>
                              <div className="sm:col-span-2">
                                <dt className="text-slate-500 dark:text-slate-400">Known Limitations</dt>
                                <dd className="mt-0.5 text-slate-600 dark:text-slate-400">{src.limitations}</dd>
                              </div>
                            </dl>
                          </div>

                          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                            <a
                              href={src.documentation_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
                            >
                              <span>Official Documentation</span>
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                            {canManualSync && (
                              <button
                                type="button"
                                disabled={syncingKey !== null}
                                onClick={() => void handleTriggerSync(src.source_key)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                              >
                                <RefreshCw className={`w-3 h-3 ${syncingKey === src.source_key ? 'animate-spin' : ''}`} />
                                <span>{syncingKey === src.source_key ? 'Syncing...' : 'Sync Source'}</span>
                              </button>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              );
            })}

            {/* Optional Key-Based Connectors — Separated from Free Autonomous Sources */}
            {data.sources.some((s) => s.status === 'credentials_required') && (
              <section className="space-y-3">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                    06. Optional Key-Based Connectors (Not Required for Free Setup)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    The platform runs 100% autonomously on the 17 free public APIs above. These optional connectors activate automatically only if you choose to add API credentials to server environment secrets.
                  </p>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {data.sources
                    .filter((s) => s.status === 'credentials_required')
                    .map((src) => (
                      <article
                        key={src.source_key}
                        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-3"
                      >
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{src.source_name}</h3>
                              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{src.provider}</p>
                            </div>
                            <StatusLabel status={src.status} />
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{src.limitations}</p>
                        </div>
                        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                          <a
                            href={src.documentation_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
                          >
                            <span>Official Documentation</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                          <span className="text-xs text-slate-500 dark:text-slate-400">Optional</span>
                        </div>
                      </article>
                    ))}
                </div>
              </section>
            )}
          </div>

          {/* Historical Research CSV Importer */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Historical Research Dataset CSV Importer (e.g., Bangladesh Career Bridge / BBS)
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed max-w-3xl">
                Upload legitimate downloadable CSV datasets (max 2 MB). Expected columns include <code className="font-mono">job_title</code> (required), <code className="font-mono">company_name</code>, <code className="font-mono">country_code</code> or <code className="font-mono">location</code>, <code className="font-mono">industry</code>, <code className="font-mono">salary_min</code>, <code className="font-mono">salary_max</code>, <code className="font-mono">salary_currency</code>, <code className="font-mono">salary_period</code>, <code className="font-mono">source_posted_at</code>, and <code className="font-mono">description</code>. Every imported row is strictly tagged as <span className="font-semibold">historical</span> so archives are never mistaken for live vacancies.
              </p>
            </div>

            <form onSubmit={handleCsvImport} className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Dataset Attribution Label</span>
                <input
                  type="text"
                  value={datasetLabel}
                  onChange={(e) => setDatasetLabel(e.target.value)}
                  disabled={!adminToken}
                  required
                  className="h-10 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-50"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">CSV File (.csv, max 2 MB)</span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  disabled={!adminToken}
                  onChange={handleCsvFileChange}
                  className="h-10 pt-2 text-xs text-slate-600 dark:text-slate-300 file:mr-3 file:px-3 file:py-1 file:rounded-md file:border file:border-slate-200 dark:file:border-slate-700 file:bg-slate-50 dark:file:bg-slate-800 file:text-xs file:font-medium disabled:opacity-50"
                />
              </label>

              <button
                type="submit"
                disabled={!adminToken || !csvContent || importingCsv}
                className="h-10 px-4 inline-flex items-center justify-center gap-2 text-xs font-medium rounded-lg bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{importingCsv ? 'Importing...' : csvFileName ? `Import ${csvFileName}` : 'Import Historical CSV'}</span>
              </button>
            </form>
          </section>

          {/* Synchronization Audit Logs */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Synchronization Audit Log</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Every ingestion run records received, inserted, updated, and rejected counts alongside any upstream API errors.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-5 font-medium">Source</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Received</th>
                    <th className="py-3 px-4 font-medium text-right">Inserted</th>
                    <th className="py-3 px-4 font-medium text-right">Updated</th>
                    <th className="py-3 px-4 font-medium text-right">Rejected</th>
                    <th className="py-3 px-4 font-medium">Completed</th>
                    <th className="py-3 px-5 font-medium">Notes / Errors</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.recentLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td className="py-2.5 px-5 font-medium text-slate-900 dark:text-slate-100">{log.source_name}</td>
                      <td className="py-2.5 px-4"><StatusLabel status={log.status} /></td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">{log.records_received}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">{log.records_inserted}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">{log.records_updated}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">{log.records_rejected}</td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {formatDateTime(log.finished_at || log.started_at)}
                      </td>
                      <td className="py-2.5 px-5 text-slate-600 dark:text-slate-400 max-w-xs truncate">
                        {log.error_message || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Methodology Documentation */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Data Processing &amp; Analytical Methodology
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-slate-100 mb-1">1. Cleaning &amp; Duplicate Detection</h3>
                <p>
                  HTML markup is stripped from job descriptions, URLs are validated to allow only <code className="font-mono">http:</code> and <code className="font-mono">https:</code> schemes, and every record computes a SHA-256 deduplication hash from source key, external ID, canonical URL, normalized title, and company name so re-syncs update rather than duplicate entries.
                </p>
              </div>
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-slate-100 mb-1">2. Salary Validation &amp; Currency Conversion</h3>
                <p>
                  Missing or implausible salary strings are excluded from all compensation statistics. Validated observations retain their original currency and period (annual, monthly, weekly, hourly) alongside annualized conversions using standard multipliers (1, 12, 52, 2080) and European Central Bank reference rates via Frankfurter (supplemented by ExchangeRate-API for BDT).
                </p>
              </div>
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-slate-100 mb-1">3. Skill Extraction &amp; Limitations</h3>
                <p>
                  Skills are extracted via word-boundary regular expressions aligned to O*NET and ESCO across job titles, source tags, and cleaned descriptions. Explicit keyword presence is a proxy for demand and may undercount unstated expectations or overcount boilerplate mentions.
                </p>
              </div>
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-slate-100 mb-1">4. Separation of Measurements</h3>
                <p>
                  Official annual national labor statistics (World Bank WDI / ILO modeled estimates, U.S. Bureau of Labor Statistics CPS, and European Commission Eurostat EU-LFS) are stored in <code className="font-mono">labor_indicators</code> and never blended with online vacancy counts in <code className="font-mono">jobs</code>. Historical CSV research imports are strictly tagged <code className="font-mono">listing_status = &apos;historical&apos;</code>.
                </p>
              </div>
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
