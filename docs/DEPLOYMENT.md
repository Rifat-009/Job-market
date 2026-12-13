# Deployment Guide — GitHub Pages & Full-Stack Hosting

This guide explains how to deploy **Job Market Intelligence** as a live, automatically updated web application on **GitHub Pages** (free, zero servers required) as well as how to optionally host the full-stack Node.js backend.

---

## Option 1: Live Deployment on GitHub Pages (Recommended & Free)

Because GitHub Pages serves static assets, this repository includes:
1. **`scripts/export-static-snapshot.ts`** — Syncs all 17 live free public APIs (including BDJobs.com Bangladesh, SmartRecruiters BD, World Bank 16 indicators, U.S. BLS, Eurostat, and ECB FX rates) and writes a verified real-data snapshot to `public/data/static-snapshot.json`.
2. **`src/lib/staticEngine.ts`** — Runs the full interactive analytics engine directly in the browser over the synced snapshot whenever hosted statically, preserving all 11 views, Bangladesh & Global filters, BDT/USD salary conversions, Job Explorer search & pagination, live ESCO API lookups, saved career comparisons (`localStorage`), and CSV/Excel exports.
3. **`.github/workflows/deploy-pages.yml`** — Automatically runs unit tests, TypeScript checks, live data synchronization, production build, and GitHub Pages publishing on every push to `main` **plus every day at 06:00 UTC**.

### Step-by-Step Activation

1. **Push the repository to the `main` branch**:
   ```bash
   git add .
   git commit -m "fix: configure resilient GitHub Pages deployment workflow"
   git push origin main
   ```

2. **Enable GitHub Pages via GitHub Actions**:
   - Open your repository on GitHub (`https://github.com/Rifat-009/job-market-intelligence`).
   - Navigate to **Settings → Pages**.
   - Under **Build and deployment → Source**, select **GitHub Actions** (do **not** use "Deploy from a branch").

3. **Monitor the deployment workflow**:
   - Open the **Actions** tab and select **Deploy Live App to GitHub Pages**.
   - The workflow builds with relative asset paths (`./`) so your site works cleanly under any repository name or custom domain, runs unit tests and TypeScript checks, refreshes live data from all 17 free APIs (with verified snapshot protection), and publishes to:
     ```text
     https://rifat-009.github.io/job-market-intelligence/
     ```
   - You can also trigger a fresh live data sync anytime using the **Run workflow** button in GitHub Actions.

---

## Option 2: Connecting a Full-Stack Backend (Optional)

If you also deploy the Node.js + Express + SQLite backend (e.g., on Google Cloud Run, Render, Railway, or a VPS) to enable real-time 6-hour background syncing, CSV research imports, and server-side Gemini synthesis (`/api/ai/*`):

1. Deploy the backend with the following environment variables:
   ```env
   PORT=3000
   NODE_ENV=production
   DATABASE_PATH=./data/job_market.db
   ENABLE_AUTO_SYNC=true
   SYNC_ON_STARTUP=true
   AUTO_SYNC_INTERVAL_MINUTES=360
   GEMINI_API_KEY=<your-server-side-key>
   GEMINI_MODEL=gemini-4-hydrogen
   ```
2. Build and start the full-stack server:
   ```bash
   npm ci
   npm run build
   npm start
   ```
3. *(Optional)* To point your GitHub Pages frontend directly at your hosted backend API, add a repository variable in GitHub under **Settings → Secrets and variables → Actions → Variables**:
   - Name: `VITE_API_BASE_URL`
   - Value: `https://your-backend-domain.example.com`

---

## Local Verification of the GitHub Pages Build

You can test the exact GitHub Pages production bundle locally before pushing:

```bash
npm run snapshot
VITE_STATIC_MODE=true VITE_BASE_PATH="./" npm run build
npx vite preview --port 4173
```
