import { useState, type ReactNode } from 'react';
import {
  BarChart3,
  Briefcase,
  ChevronLeft,
  ChevronRight,
  Compass,
  Database,
  DollarSign,
  Globe,
  Info,
  Layers,
  LayoutDashboard,
  Lightbulb,
  Menu,
  Moon,
  Scale,
  Search,
  Sun,
  TrendingUp,
  X,
} from 'lucide-react';
import type { PageId } from '../../types/analytics';

interface NavGroup {
  label: string;
  items: Array<{ id: PageId; label: string; icon: typeof LayoutDashboard }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Overview',
    items: [
      { id: 'overview', label: 'Overview', icon: LayoutDashboard },
      { id: 'global-market', label: 'Global Market', icon: Globe },
      { id: 'country-comparison', label: 'Country Comparison', icon: Scale },
    ],
  },
  {
    label: 'Deep Analytics',
    items: [
      { id: 'salary-analytics', label: 'Salary Analytics', icon: DollarSign },
      { id: 'skills-analytics', label: 'Skills Analytics', icon: Layers },
      { id: 'employment-trends', label: 'Employment Trends', icon: TrendingUp },
      { id: 'insights', label: 'Data Insights', icon: Lightbulb },
    ],
  },
  {
    label: 'Tools & Explorer',
    items: [
      { id: 'job-explorer', label: 'Job Explorer', icon: Briefcase },
      { id: 'career-analyzer', label: 'Career Analyzer', icon: Compass },
    ],
  },
  {
    label: 'Transparency',
    items: [
      { id: 'data-sources', label: 'Data Sources', icon: Database },
      { id: 'about', label: 'About Platform', icon: Info },
    ],
  },
];

const PAGE_LABELS: Record<PageId, string> = {
  overview: 'Overview',
  'global-market': 'Global Job Market',
  'country-comparison': 'Country Comparison',
  'salary-analytics': 'Salary Analytics',
  'skills-analytics': 'Skills Analytics',
  'job-explorer': 'Job Explorer',
  'career-analyzer': 'Career Skills Analyzer',
  'employment-trends': 'Employment Trends',
  insights: 'Data Insights',
  'data-sources': 'Data Sources & Methodology',
  about: 'About & Architecture',
};

export function AppShell({
  activePage,
  onNavigate,
  onGlobalSearch,
  darkMode,
  onToggleDarkMode,
  children,
}: {
  activePage: PageId;
  onNavigate: (page: PageId) => void;
  onGlobalSearch: (query: string) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  children: ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [quickQuery, setQuickQuery] = useState('');

  const handleQuickSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onGlobalSearch(quickQuery.trim());
    setMobileOpen(false);
  };

  const handleSelectPage = (page: PageId) => {
    onNavigate(page);
    setMobileOpen(false);
  };

  const sidebarContent = (isMobile: boolean) => (
    <div className="flex flex-col h-full">
      <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
        <button
          type="button"
          onClick={() => handleSelectPage('overview')}
          className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
        >
          <span className="w-8 h-8 rounded-lg bg-blue-700 text-white flex items-center justify-center shrink-0">
            <BarChart3 className="w-4 h-4" aria-hidden="true" />
          </span>
          {(!collapsed || isMobile) && (
            <span className="font-display font-bold text-sm tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap truncate">
              Job Market Intel
            </span>
          )}
        </button>
        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Main navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            {(!collapsed || isMobile) && (
              <p className="px-2.5 mb-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                {group.label}
              </p>
            )}
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => handleSelectPage(item.id)}
                      title={collapsed && !isMobile ? item.label : undefined}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/70 font-medium'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                      {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {(!collapsed || isMobile) && (
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 space-y-1">
          <p className="font-medium text-slate-700 dark:text-slate-300">Bangladesh &amp; Global Scope</p>
          <p>World Bank WDI · Public Job APIs</p>
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 sticky top-0 h-screen transition-[width] duration-150 ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        {sidebarContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 h-full">
            {sidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 overflow-x-hidden">
        {/* Top Bar Contract: Breadcrumb Left — Search & Theme & Primary Action Right */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-500 dark:text-slate-400 whitespace-nowrap">
                Analytics
              </span>
              <span className="hidden sm:inline text-slate-300 dark:text-slate-700" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {PAGE_LABELS[activePage]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <form onSubmit={handleQuickSearchSubmit} className="hidden md:flex items-center relative">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={quickQuery}
                onChange={(e) => setQuickQuery(e.target.value)}
                placeholder="Search jobs, skills, companies..."
                aria-label="Quick search jobs, skills, or companies"
                className="w-56 lg:w-64 h-9 pl-9 pr-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </form>

            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => handleSelectPage('data-sources')}
              className="h-9 px-3.5 text-xs font-medium rounded-lg bg-blue-700 text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sync &amp; Sources
            </button>
          </div>
        </header>

        {/* Main Content Area */}
        <main className="flex-1 w-full max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {children}
        </main>

        {/* Quiet Footer with Methodology & Data Source Links */}
        <footer className="border-t border-slate-200 dark:border-slate-800 px-4 sm:px-6 lg:px-8 py-5 text-xs text-slate-500 dark:text-slate-400">
          <div className="max-w-[1400px] mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <p>
              Job Market Intelligence · Global &amp; Bangladesh Career Analytics Platform
            </p>
            <div className="flex items-center gap-4 flex-wrap">
              <button
                type="button"
                onClick={() => handleSelectPage('data-sources')}
                className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer"
              >
                Data Sources &amp; Methodology
              </button>
              <button
                type="button"
                onClick={() => handleSelectPage('insights')}
                className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer"
              >
                Analytical Findings
              </button>
              <button
                type="button"
                onClick={() => handleSelectPage('about')}
                className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer"
              >
                About Project
              </button>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
