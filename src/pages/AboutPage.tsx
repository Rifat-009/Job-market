import { PageHeader } from '../components/ui/DataPrimitives';
import type { PageId } from '../types/analytics';

export function AboutPage({ onNavigate }: { onNavigate: (page: PageId) => void }) {
  return (
    <div className="space-y-8">
      <PageHeader
        meta="Portfolio & Technical Architecture Overview"
        title="About Job Market Intelligence"
        description="A full-stack Global & Bangladesh Career Analytics Platform built with strict data integrity, real public API pipelines, relational SQL storage, and transparent statistical reporting."
        actions={
          <button
            type="button"
            onClick={() => onNavigate('data-sources')}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-700 text-white hover:bg-blue-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            Inspect Live Data Sources
          </button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">01. Project Purpose &amp; Problem Statement</h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Students, job seekers, career analysts, and researchers—especially in Bangladesh and South Asia—often lack a unified, transparent view of how local labor indicators compare against international hiring markets, which technical and soft skills employers explicitly request, and how disclosed salaries compare across currencies and work arrangements.
            </p>
            <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Job Market Intelligence solves this by combining real public job-board APIs, official World Bank / ILO macroeconomic labor series, European Central Bank reference exchange rates, and a validated historical CSV research importer into a single relational analytics database with zero fabricated metrics.
            </p>
          </div>

          <div className="pt-5 border-t border-slate-100 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">02. Core Analytical Capabilities</h2>
            <ul className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-slate-600 dark:text-slate-300">
              <li>Multi-country benchmarking (Bangladesh, USA, UK, Germany, Canada, Australia, India)</li>
              <li>Currency-normalized salary analytics with original currency &amp; period audit trail</li>
              <li>O*NET &amp; live European Commission ESCO occupational competency lookup</li>
              <li>Interactive Career Skills Analyzer with transparent coverage formula and saved runs</li>
              <li>Official World Bank, U.S. BLS &amp; Eurostat historical employment and sector trends</li>
              <li>Full-text server-side paginated Job Explorer with CSV &amp; Excel exports across all modules</li>
            </ul>
          </div>

          <div className="pt-5 border-t border-slate-100 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">03. Honest Limitations &amp; Data Ethics</h2>
            <ul className="mt-2.5 space-y-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              <li>
                <strong className="text-slate-800 dark:text-slate-200">Sampling bias in free public job APIs:</strong> Public APIs (BDJobs.com, SmartRecruiters, Jobicy, Remotive, Arbeitnow, Himalayas, RemoteOK, Working Nomads, We Work Remotely, Greenhouse, Lever, Ashby) emphasize formal-sector employers and remote-capable roles rather than an exhaustive census of every informal SME.
              </li>
              <li>
                <strong className="text-slate-800 dark:text-slate-200">Bangladesh local vacancy, salary &amp; labor coverage:</strong> Official Bangladesh macroeconomic labor indicators (16 World Bank WDI/ILO series, including graduate unemployment, total labor force, sectoral shares, GDP per capita, tertiary enrollment, and internet access) sync live from the World Bank API; active domestic Bangladesh job openings with real disclosed monthly BDT salary ranges sync live via BDJobs.com Public Job Search API alongside Dhaka corporate openings from SmartRecruiters (foodpanda / Delivery Hero BD, Avery Dennison BD, H&amp;M Group BD, ShopUp BD, Primark BD); and historical Bangladesh Career Bridge CSV archives (DOI 10.17632/2ff8wp7jm6.1) can be imported legally as historical records.
              </li>
              <li>
                <strong className="text-slate-800 dark:text-slate-200">Salary disclosure sparsity:</strong> Many public job boards omit compensation or mark it Negotiable. Missing or invalid salaries are strictly excluded rather than imputed, and sample size (<code className="font-mono">n</code>) is displayed on every chart.
              </li>
              <li>
                <strong className="text-slate-800 dark:text-slate-200">Zero-key autonomous refresh:</strong> All 17 free public APIs run out-of-the-box with zero API keys and automatically refresh on a configurable schedule (<code className="font-mono">AUTO_SYNC_INTERVAL_MINUTES=360</code>). Optional Adzuna and USAJOBS connectors are available if you choose to add server secrets later.
              </li>
            </ul>
          </div>
        </section>

        <aside className="space-y-6">
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Technology Stack</h2>
            <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              <div className="py-2 flex justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Frontend</dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100 text-right">React 19 · TypeScript · Tailwind CSS</dd>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Visualizations</dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100 text-right">Recharts · Lucide Icons</dd>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Backend API</dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100 text-right">Node.js · Express · Zod</dd>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Relational DB</dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100 text-right">SQLite (WAL, Foreign Keys, Indexes)</dd>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Live Free APIs (17)</dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100 text-right">
                  BDJobs.com (Bangladesh) · World Bank (16 indicators) · U.S. BLS · Eurostat · ESCO · Frankfurter · SmartRecruiters (BD) · Jobicy · Remotive · Arbeitnow · Himalayas · RemoteOK · Working Nomads · We Work Remotely · Greenhouse · Lever · Ashby
                </dd>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Grounded Synthesis</dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100 text-right">Server-Side Gemini API (Market Briefs, Q&amp;A &amp; Career Roadmaps)</dd>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Security</dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100 text-right">Parameterized SQL · Scrypt Admin Auth · CSV Sanitization</dd>
              </div>
            </dl>
          </section>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Author &amp; Project Credits</h2>
            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              Designed, engineered, and maintained by <strong className="text-slate-900 dark:text-slate-100">Arafatullah Rifat</strong> (B.Sc. in CSE, AIUB) —{' '}
              <a href="https://github.com/Rifat-009" target="_blank" rel="noopener noreferrer" className="text-blue-700 dark:text-blue-400 hover:underline">
                @Rifat-009
              </a>{' '}
              ·{' '}
              <a href="mailto:arafatullahrifat09@gmail.com" className="text-blue-700 dark:text-blue-400 hover:underline">
                arafatullahrifat09@gmail.com
              </a>
              .
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Full engineering documentation is included under <code className="font-mono">/docs</code> (<code className="font-mono">ARCHITECTURE.md</code>, <code className="font-mono">DATA_METHODOLOGY.md</code>, <code className="font-mono">DEPLOYMENT.md</code>) and <code className="font-mono">README.md</code>, with automated daily GitHub Pages deployment via GitHub Actions.
            </p>
            <div className="pt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onNavigate('insights')}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                View Data Insights
              </button>
              <button
                type="button"
                onClick={() => onNavigate('career-analyzer')}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Open Career Analyzer
              </button>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
