import { useCallback, useEffect, useState } from 'react';
import { AppShell } from './components/layout/AppShell';
import { apiFetch } from './lib/api';
import { AboutPage } from './pages/AboutPage';
import { CareerAnalyzerPage } from './pages/CareerAnalyzerPage';
import { CountryComparisonPage } from './pages/CountryComparisonPage';
import { DataSourcesPage } from './pages/DataSourcesPage';
import { EmploymentTrendsPage } from './pages/EmploymentTrendsPage';
import { GlobalMarketPage } from './pages/GlobalMarketPage';
import { InsightsPage } from './pages/InsightsPage';
import { JobExplorerPage } from './pages/JobExplorerPage';
import { OverviewPage } from './pages/OverviewPage';
import { SalaryAnalyticsPage } from './pages/SalaryAnalyticsPage';
import { SkillsAnalyticsPage } from './pages/SkillsAnalyticsPage';
import type { FilterOptionsResponse, PageId } from './types/analytics';

export default function App() {
  const [activePage, setActivePage] = useState<PageId>('overview');
  const [explorerSearch, setExplorerSearch] = useState('');
  const [filterOptions, setFilterOptions] = useState<FilterOptionsResponse | null>(null);
  // Admin session token kept strictly in React memory (never persisted to localStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('jmi_theme') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('jmi_theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);

  const loadFilterOptions = useCallback(async () => {
    try {
      const opts = await apiFetch<FilterOptionsResponse>('/api/filters');
      setFilterOptions(opts);
    } catch {
      // Pages surface their own specific error banners
    }
  }, []);

  useEffect(() => {
    void loadFilterOptions();
    // Refresh filter metadata after initial background sync finishes
    const timer = window.setTimeout(() => void loadFilterOptions(), 6000);
    return () => window.clearTimeout(timer);
  }, [loadFilterOptions]);

  const handleGlobalSearch = (query: string) => {
    setExplorerSearch(query);
    setActivePage('job-explorer');
  };

  const renderPage = () => {
    switch (activePage) {
      case 'overview':
        return (
          <OverviewPage
            filterOptions={filterOptions}
            onNavigate={setActivePage}
            onDataUpdated={() => void loadFilterOptions()}
          />
        );
      case 'global-market':
        return <GlobalMarketPage filterOptions={filterOptions} />;
      case 'country-comparison':
        return <CountryComparisonPage />;
      case 'salary-analytics':
        return <SalaryAnalyticsPage filterOptions={filterOptions} />;
      case 'skills-analytics':
        return <SkillsAnalyticsPage filterOptions={filterOptions} />;
      case 'job-explorer':
        return <JobExplorerPage filterOptions={filterOptions} initialSearch={explorerSearch} />;
      case 'career-analyzer':
        return <CareerAnalyzerPage filterOptions={filterOptions} />;
      case 'employment-trends':
        return <EmploymentTrendsPage />;
      case 'insights':
        return <InsightsPage filterOptions={filterOptions} />;
      case 'data-sources':
        return (
          <DataSourcesPage
            adminToken={adminToken}
            onSetAdminToken={setAdminToken}
            onDataUpdated={() => void loadFilterOptions()}
          />
        );
      case 'about':
        return <AboutPage onNavigate={setActivePage} />;
    }
  };

  return (
    <AppShell
      activePage={activePage}
      onNavigate={setActivePage}
      onGlobalSearch={handleGlobalSearch}
      darkMode={darkMode}
      onToggleDarkMode={() => setDarkMode((d) => !d)}
    >
      {renderPage()}
    </AppShell>
  );
}
