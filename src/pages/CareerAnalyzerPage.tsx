import { useCallback, useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Bookmark, Check, ExternalLink, Loader2, Plus, Search, Sparkles, Trash2, X } from 'lucide-react';
import {
  ChartPanel,
  ErrorBanner,
  ExportButton,
  ExportExcelButton,
  FilterSelect,
  KpiCard,
  LoadingSkeleton,
  PageHeader,
} from '../components/ui/DataPrimitives';
import { apiFetch, CHART_COLORS, downloadCsvFile, downloadExcelFile, formatShortDate } from '../lib/api';
import type {
  CareerAnalysisResponse,
  CareerRoadmapResponse,
  EscoLookupResponse,
  FilterOptionsResponse,
  SavedCareerAnalysis,
} from '../types/analytics';

const CAREER_OPTIONS = [
  'Data Analyst',
  'Business Analyst',
  'Data Scientist',
  'Software Engineer',
  'Web Developer',
  'Business Intelligence Analyst',
  'Machine Learning Engineer',
  'Database Administrator',
];

export function CareerAnalyzerPage({ filterOptions }: { filterOptions: FilterOptionsResponse | null }) {
  const [career, setCareer] = useState('Data Analyst');
  const [countryCode, setCountryCode] = useState('ALL');
  const [experienceLevel, setExperienceLevel] = useState('ALL');
  const [userSkills, setUserSkills] = useState<string[]>(['SQL', 'Excel', 'Python', 'Communication']);
  const [customSkill, setCustomSkill] = useState('');

  const [analysis, setAnalysis] = useState<CareerAnalysisResponse | null>(null);
  const [savedList, setSavedList] = useState<SavedCareerAnalysis[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [escoQuery, setEscoQuery] = useState('Data Analyst');
  const [escoData, setEscoData] = useState<EscoLookupResponse | null>(null);
  const [escoLoading, setEscoLoading] = useState(false);
  const [escoError, setEscoError] = useState<string | null>(null);

  const [roadmap, setRoadmap] = useState<CareerRoadmapResponse | null>(null);
  const [roadmapLoading, setRoadmapLoading] = useState(false);
  const [roadmapError, setRoadmapError] = useState<string | null>(null);

  const runAnalysis = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<CareerAnalysisResponse>('/api/career/analyze', {
        method: 'POST',
        body: JSON.stringify({ career, countryCode, experienceLevel, userSkills }),
      });
      setAnalysis(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to compute career skill gap.');
    } finally {
      setLoading(false);
    }
  }, [career, countryCode, experienceLevel, userSkills]);

  const loadSaved = useCallback(async () => {
    try {
      const res = await apiFetch<{ items: SavedCareerAnalysis[] }>('/api/career/saved');
      setSavedList(res.items);
    } catch {
      // Non-blocking
    }
  }, []);

  const fetchEsco = useCallback(async (q: string) => {
    const trimmed = q.trim();
    if (trimmed.length < 2) return;
    setEscoLoading(true);
    setEscoError(null);
    try {
      const res = await apiFetch<EscoLookupResponse>(`/api/esco/lookup?q=${encodeURIComponent(trimmed)}`);
      setEscoData(res);
    } catch (e) {
      setEscoError(e instanceof Error ? e.message : 'Unable to reach European Commission ESCO API.');
    } finally {
      setEscoLoading(false);
    }
  }, []);

  useEffect(() => {
    void runAnalysis();
    setRoadmap(null);
    setRoadmapError(null);
  }, [runAnalysis]);

  useEffect(() => {
    setEscoQuery(career);
    void fetchEsco(career);
  }, [career, fetchEsco]);

  useEffect(() => {
    void loadSaved();
  }, [loadSaved]);

  const handleGenerateRoadmap = async () => {
    setRoadmapLoading(true);
    setRoadmapError(null);
    try {
      const res = await apiFetch<CareerRoadmapResponse>('/api/ai/career-roadmap', {
        method: 'POST',
        body: JSON.stringify({ career, countryCode, experienceLevel, userSkills }),
      });
      setRoadmap(res);
    } catch (e) {
      setRoadmapError(e instanceof Error ? e.message : 'Unable to generate career roadmap.');
    } finally {
      setRoadmapLoading(false);
    }
  };

  const toggleSkill = (name: string) => {
    setUserSkills((prev) =>
      prev.some((s) => s.toLowerCase() === name.toLowerCase())
        ? prev.filter((s) => s.toLowerCase() !== name.toLowerCase())
        : [...prev, name]
    );
  };

  const addCustomSkill = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = customSkill.trim();
    if (!cleaned) return;
    if (!userSkills.some((s) => s.toLowerCase() === cleaned.toLowerCase())) {
      setUserSkills((prev) => [...prev, cleaned]);
    }
    setCustomSkill('');
  };

  const handleSave = async () => {
    setSaving(true);
    setSaveMessage(null);
    try {
      await apiFetch('/api/career/saved', {
        method: 'POST',
        body: JSON.stringify({ career, countryCode, experienceLevel, userSkills }),
      });
      setSaveMessage('Career comparison saved to database.');
      await loadSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save comparison.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSaved = async (id: number) => {
    try {
      await apiFetch(`/api/career/saved/${id}`, { method: 'DELETE' });
      await loadSaved();
    } catch {
      // ignore
    }
  };

  const handleLoadSaved = (item: SavedCareerAnalysis) => {
    setCareer(item.career);
    setCountryCode(item.country_code);
    setExperienceLevel(item.experience_level);
    setUserSkills(item.user_skills);
  };

  const handleExportCsv = () => {
    if (!analysis) return;
    downloadCsvFile(
      `career-skill-gap-${analysis.career.toLowerCase().replace(/\s+/g, '-')}.csv`,
      ['Career', 'Skill', 'Category', 'Status', 'Observed Mentions', 'Demand %', 'Basis'],
      analysis.requiredSkills.map((s) => [
        analysis.career,
        s.name,
        s.category,
        s.matched ? 'Matched' : 'Missing',
        s.mentions,
        s.demandPct ?? 'Baseline',
        s.sourceBasis,
      ])
    );
  };

  const handleExportExcel = () => {
    if (!analysis) return;
    downloadExcelFile(
      `career-skill-gap-${analysis.career.toLowerCase().replace(/\s+/g, '-')}.xls`,
      'Skill Gap Report',
      ['Career', 'Skill', 'Category', 'Status', 'Observed Mentions', 'Demand %', 'Basis'],
      analysis.requiredSkills.map((s) => [
        analysis.career,
        s.name,
        s.category,
        s.matched ? 'Matched' : 'Missing',
        s.mentions,
        s.demandPct ?? 'Baseline',
        s.sourceBasis,
      ])
    );
  };

  const taxonomySkills = filterOptions?.skills || [];

  return (
    <div className="space-y-6">
      <PageHeader
        meta="Transparent Skill-Coverage Calculator · Live European Commission ESCO API"
        title="Career Skills Analyzer"
        description="Compare your current skills against the most frequently requested competencies for a selected career path, country, and seniority level, supplemented by live European Commission ESCO occupational profiles."
        actions={
          <>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving || !analysis}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Comparison'}</span>
            </button>
            <ExportButton label="Export CSV" onClick={handleExportCsv} disabled={!analysis} />
            <ExportExcelButton label="Export Excel" onClick={handleExportExcel} disabled={!analysis} />
          </>
        }
      />

      {saveMessage && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 px-4 py-2.5 text-xs text-emerald-800 dark:text-emerald-300">
          {saveMessage}
        </div>
      )}

      {/* Configuration & Skills Input */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <FilterSelect
            label="Target Career"
            value={career}
            onChange={setCareer}
            options={CAREER_OPTIONS.map((c) => ({ value: c, label: c }))}
          />
          <FilterSelect
            label="Target Country"
            value={countryCode}
            onChange={setCountryCode}
            options={[
              { value: 'ALL', label: 'Global / All Countries' },
              { value: 'BGD_REMOTE', label: 'Bangladesh + Worldwide Remote' },
              ...(filterOptions?.countries || []).map((c) => ({ value: c.country_code, label: `${c.country_name} (${c.job_count})` })),
            ]}
          />
          <FilterSelect
            label="Experience Level"
            value={experienceLevel}
            onChange={setExperienceLevel}
            options={[
              { value: 'ALL', label: 'All Experience Levels' },
              { value: 'Entry / Junior', label: 'Entry / Junior' },
              { value: 'Mid-Level', label: 'Mid-Level' },
              { value: 'Senior', label: 'Senior' },
              { value: 'Lead / Executive', label: 'Lead / Executive' },
            ]}
          />
        </div>

        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Your Existing Skills ({userSkills.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Toggle taxonomy skills below or add your own to recalculate coverage immediately.
              </p>
            </div>
            <form onSubmit={addCustomSkill} className="flex items-center gap-2">
              <input
                type="text"
                value={customSkill}
                onChange={(e) => setCustomSkill(e.target.value)}
                placeholder="Add custom skill..."
                className="h-9 px-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="submit"
                className="h-9 px-3 inline-flex items-center gap-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </form>
          </div>

          {/* Active User Skills */}
          {userSkills.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {userSkills.map((skill) => (
                <button
                  key={skill}
                  type="button"
                  onClick={() => toggleSkill(skill)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md bg-blue-700 text-white hover:bg-blue-800 transition-colors cursor-pointer"
                >
                  <span>{skill}</span>
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              ))}
            </div>
          )}

          {/* Quick-Select Taxonomy Skills */}
          <div className="flex flex-wrap gap-1.5 pt-1">
            {taxonomySkills.slice(0, 26).map((s) => {
              const active = userSkills.some((u) => u.toLowerCase() === s.name.toLowerCase());
              if (active) return null;
              return (
                <button
                  key={s.name}
                  type="button"
                  onClick={() => toggleSkill(s.name)}
                  className="px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  + {s.name}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void runAnalysis()} />}

      {loading && !analysis ? (
        <LoadingSkeleton />
      ) : analysis ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard
              label="Skill Coverage Indicator"
              value={`${analysis.coveragePct}%`}
              subtext={`${analysis.matchedSkills.length} of ${analysis.requiredSkills.length} required skills matched`}
            />
            <KpiCard
              label="Matched Skills"
              value={analysis.matchedSkills.length}
              subtext="Present in your selected profile"
            />
            <KpiCard
              label="Skills to Prioritize"
              value={analysis.missingSkills.length}
              subtext="Highest-demand missing competencies"
            />
            <KpiCard
              label="Related Market Demand"
              value={analysis.matchingGlobalJobs.toLocaleString()}
              subtext={`${analysis.matchingLocalJobs.toLocaleString()} in selected country/level slice`}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Required Skills Comparison Table */}
            <section className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Required Skills Breakdown for {analysis.career}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{analysis.basisLabel}</p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-5 font-medium">Skill</th>
                      <th className="py-3 px-4 font-medium">Category</th>
                      <th className="py-3 px-4 font-medium text-right">Demand Rate</th>
                      <th className="py-3 px-4 font-medium">Match Status</th>
                      <th className="py-3 px-5 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {analysis.requiredSkills.map((sk) => (
                      <tr key={sk.name} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                        <td className="py-2.5 px-5 font-medium text-slate-900 dark:text-slate-100">{sk.name}</td>
                        <td className="py-2.5 px-4 text-xs text-slate-500 dark:text-slate-400">{sk.category}</td>
                        <td className="py-2.5 px-4 text-right text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {sk.demandPct !== null ? `${sk.demandPct}% (${sk.mentions} ads)` : 'O*NET baseline'}
                        </td>
                        <td className="py-2.5 px-4 text-xs">
                          {sk.matched ? (
                            <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                              Matched
                            </span>
                          ) : (
                            <span className="font-medium text-amber-700 dark:text-amber-400">Missing</span>
                          )}
                        </td>
                        <td className="py-2.5 px-5 text-right">
                          <button
                            type="button"
                            onClick={() => toggleSkill(sk.name)}
                            className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer whitespace-nowrap"
                          >
                            {sk.matched ? 'Remove' : 'Mark as Known'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 space-y-1">
                <p className="font-mono text-slate-700 dark:text-slate-300">Formula: {analysis.formula}</p>
                <p>{analysis.disclaimer}</p>
              </div>
            </section>

            {/* Country Demand + Priority Learning List */}
            <div className="space-y-6">
              <ChartPanel
                title={`Country Demand: ${analysis.career}`}
                subtitle="Where collected advertisements for this career appear"
                footnote="Counts reflect stored job records in the database."
              >
                <div className="h-52 w-full">
                  {analysis.demandByCountry.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={analysis.demandByCountry} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 4 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} horizontal={false} />
                        <XAxis type="number" tick={{ fontSize: 11, fill: '#64748b' }} />
                        <YAxis type="category" dataKey="country_name" width={115} tick={{ fontSize: 11, fill: '#64748b' }} />
                        <Tooltip
                          contentStyle={{ backgroundColor: '#0f172a', border: 'none', borderRadius: '8px', color: '#f8fafc', fontSize: '12px' }}
                        />
                        <Bar dataKey="count" name="Listings" fill={CHART_COLORS[0]} radius={[0, 4, 4, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <p className="text-xs text-slate-500 dark:text-slate-400 pt-8 text-center">
                      No country-tagged advertisements stored for this exact career yet.
                    </p>
                  )}
                </div>
              </ChartPanel>

              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Saved Career Comparisons ({savedList.length})
                </h2>
                {savedList.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    Click &ldquo;Save Comparison&rdquo; above to store snapshots of your skill gap progress in SQLite.
                  </p>
                ) : (
                  <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {savedList.map((item) => (
                      <li key={item.id} className="py-2.5 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => handleLoadSaved(item)}
                          className="text-left min-w-0 hover:text-blue-700 dark:hover:text-blue-400 cursor-pointer"
                        >
                          <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                            {item.career} · {item.country_code}
                          </p>
                          <p className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            {item.coverage_pct}% ({item.matched_count}/{item.required_count}) · {formatShortDate(item.created_at)}
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteSaved(item.id)}
                          aria-label={`Delete saved comparison for ${item.career}`}
                          className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </div>

          {/* Personalized 8-Week Learning & Application Roadmap */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div>
                <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
                  Grounded Skill-Gap Action Plan
                </p>
                <h2 className="mt-0.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                  Personalized 8-Week Career Roadmap
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Builds a phased study plan, portfolio deliverables, and interview prep strictly from your missing skills and live market benchmarks.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleGenerateRoadmap()}
                disabled={roadmapLoading}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {roadmapLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                <span>{roadmapLoading ? 'Building Roadmap...' : roadmap ? 'Regenerate Roadmap' : 'Generate Roadmap'}</span>
              </button>
            </div>

            {roadmapError && (
              <p className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 rounded-lg px-3 py-2">
                {roadmapError}
              </p>
            )}

            {roadmap ? (
              <div className="space-y-4">
                <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                  {roadmap.readinessAssessment}
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {roadmap.priorityMilestones.map((m, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 p-4 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">{m.phase}</h3>
                        <span className="text-xs font-mono text-blue-700 dark:text-blue-400">
                          {m.focusSkills.join(', ')}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{m.actionPlan}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 pt-1.5 border-t border-slate-200/70 dark:border-slate-800">
                        <span className="font-medium text-slate-700 dark:text-slate-300">Portfolio artifact:</span>{' '}
                        {m.portfolioDeliverable}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <div>
                    <p className="font-semibold text-slate-800 dark:text-slate-200 mb-1">Market &amp; Compensation Strategy</p>
                    <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{roadmap.marketStrategy}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-800 dark:text-slate-200 mb-1">Key Interview Focus Areas</p>
                    <ul className="space-y-1 text-slate-600 dark:text-slate-300 list-disc pl-4">
                      {roadmap.interviewTopics.map((topic, idx) => (
                        <li key={idx}>{topic}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Click &ldquo;Generate Roadmap&rdquo; to turn your {analysis.missingSkills.length} identified skill gaps for{' '}
                <strong className="text-slate-700 dark:text-slate-200">{analysis.career}</strong> ({analysis.countryCode}) into a structured 8-week learning and portfolio plan.
              </p>
            )}
          </section>

          {/* Live European Commission ESCO Official Competency Reference */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div>
                <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
                  Live Official European Commission ESCO REST API
                </p>
                <h2 className="mt-0.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                  Official ESCO Occupational Standard &amp; Essential Competencies
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Query any occupation title live against the European Skills, Competences, Qualifications and Occupations taxonomy.
                </p>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void fetchEsco(escoQuery);
                }}
                className="flex items-center gap-2 shrink-0"
              >
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={escoQuery}
                    onChange={(e) => setEscoQuery(e.target.value)}
                    placeholder="Lookup any ESCO role..."
                    className="h-9 pl-8 pr-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 w-52"
                  />
                </div>
                <button
                  type="submit"
                  disabled={escoLoading || escoQuery.trim().length < 2}
                  className="h-9 px-3.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  {escoLoading ? 'Searching...' : 'Lookup ESCO'}
                </button>
              </form>
            </div>

            {escoError ? (
              <p className="text-xs text-rose-600 dark:text-rose-400">{escoError}</p>
            ) : escoLoading && !escoData ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">Querying live European Commission ESCO taxonomy...</p>
            ) : escoData && escoData.occupationTitle ? (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {escoData.occupationTitle}
                      {escoData.iscoGroup ? (
                        <span className="ml-2 text-xs font-mono text-slate-500 dark:text-slate-400">
                          ISCO-08: {escoData.iscoGroup}
                        </span>
                      ) : null}
                    </h3>
                    {escoData.description && (
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed max-w-4xl">
                        {escoData.description}
                      </p>
                    )}
                  </div>
                  {escoData.escoUri && (
                    <a
                      href={escoData.escoUri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                    >
                      <span>ESCO Record</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>

                {escoData.essentialSkills.length > 0 && (
                  <div>
                    <p className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
                      ESCO Essential Skills ({escoData.essentialSkills.length}) — click to add to your profile
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {escoData.essentialSkills.map((sk) => {
                        const already = userSkills.some((u) => u.toLowerCase() === sk.toLowerCase());
                        return (
                          <button
                            key={sk}
                            type="button"
                            onClick={() => toggleSkill(sk)}
                            className={`px-2.5 py-1 text-xs rounded-md border transition-colors cursor-pointer ${
                              already
                                ? 'bg-emerald-700 text-white border-emerald-700'
                                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            {already ? '✓ ' : '+ '}
                            {sk}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {escoData.optionalSkills.length > 0 && (
                  <div>
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">
                      ESCO Optional Skills ({escoData.optionalSkills.length})
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {escoData.optionalSkills.join(' · ')}
                    </p>
                  </div>
                )}

                <p className="text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
                  Source: {escoData.source} (CC BY 4.0). Live taxonomy data retrieved directly from ec.europa.eu/esco/api.
                </p>
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No exact ESCO occupation profile returned for &ldquo;{escoQuery}&rdquo;. Try a standard title such as &ldquo;Data Analyst&rdquo; or &ldquo;Software Developer&rdquo;.
              </p>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
