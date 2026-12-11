import { useCallback, useEffect, useState } from 'react';
import { ArrowUpDown, ChevronLeft, ChevronRight, ExternalLink, Search, X } from 'lucide-react';
import {
  EmptyState,
  ErrorBanner,
  ExportButton,
  ExportExcelButton,
  FilterSelect,
  LoadingSkeleton,
  PageHeader,
  StatusLabel,
} from '../components/ui/DataPrimitives';
import { apiFetch, buildQueryString, formatDateTime, formatShortDate } from '../lib/api';
import type { FilterOptionsResponse, JobDetailRecord, JobsListResponse } from '../types/analytics';

export function JobExplorerPage({
  filterOptions,
  initialSearch,
}: {
  filterOptions: FilterOptionsResponse | null;
  initialSearch: string;
}) {
  const [searchInput, setSearchInput] = useState(initialSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(initialSearch);
  const [country, setCountry] = useState('ALL');
  const [industry, setIndustry] = useState('ALL');
  const [employmentType, setEmploymentType] = useState('ALL');
  const [remoteType, setRemoteType] = useState('ALL');
  const [source, setSource] = useState('ALL');
  const [listingStatus, setListingStatus] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [sortBy, setSortBy] = useState<'date' | 'title' | 'country' | 'company' | 'salary'>('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  const [data, setData] = useState<JobsListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedJobId, setSelectedJobId] = useState<number | null>(null);
  const [jobDetail, setJobDetail] = useState<JobDetailRecord | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    setSearchInput(initialSearch);
    setDebouncedSearch(initialSearch);
    setPage(1);
  }, [initialSearch]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadJobs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = buildQueryString({
        search: debouncedSearch,
        country,
        industry,
        employmentType,
        remoteType,
        source,
        listingStatus,
        dateFrom,
        sortBy,
        sortDir,
        page,
        pageSize: 15,
      });
      const res = await apiFetch<JobsListResponse>(`/api/jobs${qs}`);
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to query job listings.');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, country, industry, employmentType, remoteType, source, listingStatus, dateFrom, sortBy, sortDir, page]);

  useEffect(() => {
    void loadJobs();
  }, [loadJobs]);

  useEffect(() => {
    if (!selectedJobId) {
      setJobDetail(null);
      return;
    }
    setDetailLoading(true);
    void apiFetch<JobDetailRecord>(`/api/jobs/${selectedJobId}`)
      .then((detail) => setJobDetail(detail))
      .catch(() => setJobDetail(null))
      .finally(() => setDetailLoading(false));
  }, [selectedJobId]);

  const toggleSort = (col: 'date' | 'title' | 'country' | 'company' | 'salary') => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir(col === 'date' || col === 'salary' ? 'desc' : 'asc');
    }
    setPage(1);
  };

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setCountry('ALL');
    setIndustry('ALL');
    setEmploymentType('ALL');
    setRemoteType('ALL');
    setSource('ALL');
    setListingStatus('ALL');
    setDateFrom('');
    setPage(1);
  };

  const handleServerExport = (format: 'csv' | 'excel') => {
    const qs = buildQueryString({
      search: debouncedSearch,
      country,
      industry,
      employmentType,
      remoteType,
      source,
      listingStatus,
      dateFrom,
      format: format === 'excel' ? 'excel' : undefined,
    });
    const a = document.createElement('a');
    a.href = `/api/jobs/export${qs}`;
    a.download = `job-market-export-${new Date().toISOString().slice(0, 10)}.${format === 'excel' ? 'xls' : 'csv'}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        meta="Server-Side Paginated & Searchable Job Repository"
        title="Job Explorer"
        description="Search job titles, employers, locations, and extracted skills. Active API listings are explicitly distinguished from imported historical research records."
        actions={
          <>
            <ExportButton
              label="Export CSV"
              onClick={() => handleServerExport('csv')}
              disabled={!data || data.total === 0}
            />
            <ExportExcelButton
              label="Export Excel"
              onClick={() => handleServerExport('excel')}
              disabled={!data || data.total === 0}
            />
          </>
        }
      />

      {/* Search & Filter Matrix */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search job title, company name, location, or skill (e.g., Python, SQL, Stripe, Berlin)..."
              aria-label="Search job listings"
              className="w-full h-10 pl-9 pr-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <button
            type="button"
            onClick={resetFilters}
            className="h-10 px-4 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
          >
            Reset Filters
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Quick Focus:</span>
          {[
            { value: 'ALL', label: 'All Countries' },
            { value: 'BGD', label: 'Bangladesh Only' },
            { value: 'BGD_REMOTE', label: 'Bangladesh + Worldwide Remote' },
          ].map((preset) => (
            <button
              key={preset.value}
              type="button"
              onClick={() => { setCountry(preset.value); setPage(1); }}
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

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-7 gap-3">
          <FilterSelect
            label="Country"
            value={country}
            onChange={(v) => { setCountry(v); setPage(1); }}
            options={[
              { value: 'ALL', label: 'All Countries' },
              { value: 'BGD_REMOTE', label: 'Bangladesh + Worldwide Remote' },
              ...(filterOptions?.countries || []).map((c) => ({ value: c.country_code, label: `${c.country_name} (${c.job_count})` })),
            ]}
          />
          <FilterSelect
            label="Industry"
            value={industry}
            onChange={(v) => { setIndustry(v); setPage(1); }}
            options={[
              { value: 'ALL', label: 'All Industries' },
              ...(filterOptions?.industries || []).map((i) => ({ value: i.name, label: i.name })),
            ]}
          />
          <FilterSelect
            label="Job Type"
            value={employmentType}
            onChange={(v) => { setEmploymentType(v); setPage(1); }}
            options={[
              { value: 'ALL', label: 'All Types' },
              { value: 'Full-Time', label: 'Full-Time' },
              { value: 'Part-Time', label: 'Part-Time' },
              { value: 'Contract', label: 'Contract' },
              { value: 'Internship', label: 'Internship' },
            ]}
          />
          <FilterSelect
            label="Work Mode"
            value={remoteType}
            onChange={(v) => { setRemoteType(v); setPage(1); }}
            options={[
              { value: 'ALL', label: 'All Modes' },
              { value: 'Remote', label: 'Remote' },
              { value: 'Hybrid', label: 'Hybrid' },
              { value: 'Onsite', label: 'Onsite' },
            ]}
          />
          <FilterSelect
            label="Source"
            value={source}
            onChange={(v) => { setSource(v); setPage(1); }}
            options={[
              { value: 'ALL', label: 'All Sources' },
              ...(filterOptions?.sources || [])
                .filter((s) => s.source_type === 'job_advertisements' || s.source_type === 'historical_research_dataset')
                .map((s) => ({ value: s.source_key, label: s.source_name })),
            ]}
          />
          <FilterSelect
            label="Listing Status"
            value={listingStatus}
            onChange={(v) => { setListingStatus(v); setPage(1); }}
            options={[
              { value: 'ALL', label: 'Active & Historical' },
              { value: 'active', label: 'Active (Verified API)' },
              { value: 'historical', label: 'Historical Archive' },
            ]}
          />
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Posted Since</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => { setDateFrom(e.target.value); setPage(1); }}
              className="h-10 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </label>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void loadJobs()} />}

      {loading && !data ? (
        <LoadingSkeleton rows={6} />
      ) : data && data.total === 0 ? (
        <EmptyState
          title="No matching job records found"
          description="Try clearing search terms or adjusting country, industry, source, or date filters."
          actionLabel="Clear All Filters"
          onAction={resetFilters}
        />
      ) : data ? (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono tabular-nums">
              Showing {((data.page - 1) * data.pageSize + 1).toLocaleString()}–
              {Math.min(data.page * data.pageSize, data.total).toLocaleString()} of {data.total.toLocaleString()} records
            </span>
            <span>Click any row to inspect full record details and attribution</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-5 font-medium">
                    <button type="button" onClick={() => toggleSort('title')} className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer">
                      <span>Job Title &amp; Employer</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-4 font-medium">
                    <button type="button" onClick={() => toggleSort('country')} className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer">
                      <span>Country &amp; Location</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-4 font-medium">Extracted Skills</th>
                  <th className="py-3 px-4 font-medium">
                    <button type="button" onClick={() => toggleSort('salary')} className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer">
                      <span>Disclosed Salary</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-4 font-medium">Status &amp; Source</th>
                  <th className="py-3 px-5 font-medium text-right">
                    <button type="button" onClick={() => toggleSort('date')} className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer">
                      <span>Posted</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.items.map((job) => (
                  <tr
                    key={job.id}
                    onClick={() => setSelectedJobId(job.id)}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
                  >
                    <td className="py-3 px-5 max-w-[280px]">
                      <p className="font-medium text-slate-900 dark:text-slate-100 truncate">{job.job_title}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        {job.company_name} · {job.industry} · {job.employment_type}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300 max-w-[180px]">
                      <p className="truncate font-medium">{job.country_name}</p>
                      <p className="text-slate-500 dark:text-slate-400 truncate">
                        {job.remote_type} {job.city ? `· ${job.city}` : ''}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 max-w-[220px]">
                      {job.skills.length > 0
                        ? job.skills.slice(0, 4).join(' · ') + (job.skills.length > 4 ? ` +${job.skills.length - 4}` : '')
                        : '—'}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {job.original_salary_text || 'Not disclosed'}
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      <StatusLabel status={job.listing_status} />
                      <span className="mx-1.5 text-slate-300 dark:text-slate-700">·</span>
                      <span className="text-slate-500 dark:text-slate-400">{job.source_name.split(' ')[0]}</span>
                    </td>
                    <td className="py-3 px-5 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 text-right whitespace-nowrap">
                      {formatShortDate(job.source_posted_at || job.collected_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              Page {data.page} of {data.totalPages}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={data.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </button>
              <button
                type="button"
                disabled={data.page >= data.totalPages}
                onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {/* Record Details Drawer */}
      {selectedJobId !== null && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setSelectedJobId(null)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-full max-w-xl bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 h-full overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div className="min-w-0">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Normalized Job Record #{selectedJobId}
                </p>
                <h2 className="mt-1 text-lg font-bold text-slate-900 dark:text-slate-100">
                  {jobDetail?.job_title || 'Loading record...'}
                </h2>
                {jobDetail && (
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                    {jobDetail.company_name} · {jobDetail.location || jobDetail.country_name}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedJobId(null)}
                aria-label="Close job details"
                className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {detailLoading || !jobDetail ? (
              <LoadingSkeleton rows={2} />
            ) : (
              <>
                <dl className="grid grid-cols-2 gap-4 text-xs">
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400">Listing Status</dt>
                    <dd className="mt-1"><StatusLabel status={jobDetail.listing_status} /></dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400">Data Source</dt>
                    <dd className="mt-1 font-medium text-slate-900 dark:text-slate-100">{jobDetail.source_name}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400">Industry / Occupation</dt>
                    <dd className="mt-1 text-slate-800 dark:text-slate-200">{jobDetail.industry} · {jobDetail.occupation}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400">Contract &amp; Work Mode</dt>
                    <dd className="mt-1 text-slate-800 dark:text-slate-200">
                      {jobDetail.employment_type} · {jobDetail.remote_type} · {jobDetail.experience_level}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400">Disclosed Salary</dt>
                    <dd className="mt-1 font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {jobDetail.original_salary_text || 'Not disclosed by employer'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400">Posted / Collected</dt>
                    <dd className="mt-1 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatShortDate(jobDetail.source_posted_at)} / {formatDateTime(jobDetail.collected_at)}
                    </dd>
                  </div>
                </dl>

                <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Extracted Skills ({jobDetail.skills.length})
                  </h3>
                  <p className="mt-2 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    {jobDetail.skills.length > 0
                      ? jobDetail.skills.map((s) => `${s.name} (${s.category})`).join(' · ')
                      : 'No taxonomy keywords explicitly matched in this posting.'}
                  </p>
                </div>

                {jobDetail.description && (
                  <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Cleaned Posting Description
                    </h3>
                    <p className="mt-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                      {jobDetail.description}
                    </p>
                  </div>
                )}

                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Attribution: {jobDetail.attribution}
                  </p>
                  {jobDetail.original_job_url && (
                    <a
                      href={jobDetail.original_job_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-blue-700 text-white hover:bg-blue-800 transition-colors"
                    >
                      <span>View Original Listing</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
