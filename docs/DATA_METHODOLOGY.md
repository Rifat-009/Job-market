# Data Methodology & Statistical Integrity

This document specifies the data-collection rules, normalization algorithms, validation thresholds, and statistical formulas implemented in **Job Market Intelligence**.

---

## 1. Strict Separation of Official Statistics vs. Job Advertisements

National labor-market surveys and live employer job postings measure fundamentally different phenomena and are **never blended into a single metric**:

- **Official Labor-Market Statistics (`labor_indicators` table)**: Annual macroeconomic indicators retrieved directly from the **World Bank Open Data API v2** (16 WDI/ILO modeled series), **U.S. Bureau of Labor Statistics (BLS Public API v1)**, and **European Commission Eurostat**.
- **Collected Job Advertisements (`jobs` table)**: Active postings collected from 12 public job APIs (including **BDJobs.com** and **SmartRecruiters** for domestic Bangladesh coverage) plus optional administrator-uploaded historical archives (`listing_status = 'historical'`).

---

## 2. Deduplication & Provenance

Every ingested job record preserves:
- `source_id` & `external_job_id`
- `original_job_url` (validated to allow only `http://` or `https://` protocols)
- `source_posted_at`, `collected_at`, and `last_verified_at`
- Deterministic SHA-256 `dedup_hash` computed over `(source_key, external_job_id, url, normalized_title, normalized_company)`

Upserts match by `(source_id, external_job_id)` first so repeated syncs update existing records cleanly without duplicating rows or shortening previously fetched full descriptions.

---

## 3. Salary Parsing, Validation & Multi-Currency Normalization

1. **Zero Imputation**: Job postings that omit numeric compensation or state `"Negotiable"` / `"--"` are stored with `salary_min = NULL` and **strictly excluded** from all salary charts, percentiles, and medians. Every chart discloses the validated sample size (`n`) and disclosure rate (`%`).
2. **Bangladesh Taka (`BDT` / `Tk.`) Support**: Parses BDJobs.com formats such as `Tk. 70000 - 100000 (Monthly)`, `Tk. 36750 (Monthly)`, and internship ranges (`Tk. 6000 - 7000 (Monthly)`).
3. **Plausibility Bounds**: Rejects malformed or outlier strings (e.g., `401k` or `2 years`):
   - High-denomination currencies (`BDT`, `INR`): Monthly `4,000 – 5,000,000`; Annual `48,000 – 60,000,000`
   - Standard currencies (`USD`, `EUR`, `GBP`, `CAD`, `AUD`): Hourly `5 – 500`; Weekly `150 – 20,000`; Monthly `500 – 80,000`; Annual `8,000 – 1,200,000`
4. **Exact Same-Currency Annualization**: When a user views salaries in the same currency as the original posting (e.g., Bangladesh `BDT` listings viewed in `BDT`), annualization computes `midpoint × periodMultiplier` directly (`×12` for monthly, `×52` for weekly, `×2080` for hourly) with **zero USD round-trip FX drift**. Cross-currency conversions use live **Frankfurter (ECB) & ExchangeRate-API** reference rates with the FX rate date disclosed in every panel.

---

## 4. Skills Extraction & Career Coverage Formula

- **Taxonomy**: 38 structured Technical and Soft competencies aligned with **O*NET** and **ESCO** standards, matched using word-boundary regular expressions so short tokens (such as `R` or `Go`) never falsely match substrings.
- **Career Coverage Score**:
  ```text
  Coverage (%) = (Matched Required Skills / Total Required Skills) × 100
  ```
- **Live ESCO Integration**: Queries `https://ec.europa.eu/esco/api` directly to surface official ISCO-08 occupation definitions, essential skills, and optional competencies.

---

## 5. Security & Export Safety

- All database queries use parameterized SQL statements.
- All CSV and Excel spreadsheet exports neutralize leading formula characters (`=`, `+`, `-`, `@`, tab, CR) to prevent spreadsheet formula injection.
- Server-side Gemini synthesis runs exclusively on the backend using `process.env.GEMINI_API_KEY`, receives only verified SQL query summaries, and never exposes credentials to browser bundles.
