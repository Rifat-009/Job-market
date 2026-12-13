import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  analyzeCareerSkills,
  getCalculatedInsights,
  getEmploymentTrends,
  getOverviewAnalytics,
  getSalaryAnalytics,
  getSkillsAnalytics,
  type JobFilterParams,
} from './analytics.ts';

const ALLOWED_FREE_MODELS = new Set(['gemini-4-hydrogen', 'gemini-3.5-flash-lite']);

function getGeminiModel(): string {
  const configured = (process.env.GEMINI_MODEL || '').trim();
  if (configured && ALLOWED_FREE_MODELS.has(configured)) {
    return configured;
  }
  return 'gemini-4-hydrogen';
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new GeminiServiceError(
      503,
      'Gemini API key is not configured on the server. Please verify GEMINI_API_KEY in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export class GeminiServiceError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.name = 'GeminiServiceError';
  }
}

export function getGeminiStatus(): { configured: boolean; model: string } {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  return {
    configured: Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY'),
    model: getGeminiModel(),
  };
}

function classifyGeminiError(err: unknown): GeminiServiceError {
  if (err instanceof GeminiServiceError) return err;
  const msg = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|INVALID_ARGUMENT|400/i.test(msg) && /key/i.test(msg)) {
    return new GeminiServiceError(
      400,
      'The configured Gemini API key appears invalid. Please verify GEMINI_API_KEY in Settings > Secrets.'
    );
  }
  if (/PERMISSION_DENIED|403/i.test(msg)) {
    return new GeminiServiceError(
      403,
      'Gemini API access was denied. Please check your GEMINI_API_KEY in Settings > Secrets.'
    );
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(msg)) {
    return new GeminiServiceError(
      429,
      'Gemini API rate limit reached. Please retry in a few moments.'
    );
  }
  return new GeminiServiceError(502, `Gemini request failed: ${msg}`);
}

async function callWithRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = /503|500|502|504|ECONNRESET|ETIMEDOUT|fetch failed|UNAVAILABLE/i.test(msg);
      if (!isTransient || attempt === maxRetries) {
        throw classifyGeminiError(err);
      }
      await new Promise((r) => setTimeout(r, 500 * Math.pow(2, attempt)));
    }
  }
  throw classifyGeminiError(lastErr);
}

function buildMarketContextSnapshot(filters: JobFilterParams) {
  const isBangladeshScope = filters.country === 'BGD' || filters.country === 'BGD_REMOTE';
  const currency = isBangladeshScope ? 'BDT' : 'USD';
  const overview = getOverviewAnalytics(filters);
  const salaries = getSalaryAnalytics({ ...filters, displayCurrency: currency });
  const skills = getSkillsAnalytics(filters);
  const calculated = getCalculatedInsights(filters);

  const officialUnemployment = getEmploymentTrends({
    countries: isBangladeshScope ? ['BGD'] : ['BGD', 'USA', 'GBR', 'DEU', 'IND'],
    indicatorCode: 'SL.UEM.TOTL.ZS',
    yearFrom: 2020,
    yearTo: 2025,
  }).latestObservations;

  return {
    scope: {
      country: filters.country || 'ALL',
      industry: filters.industry || 'ALL',
      displayCurrency: salaries.displayCurrency,
    },
    kpis: overview.kpis,
    topCountries: overview.jobsByCountry.slice(0, 6),
    topIndustries: overview.jobsByIndustry.slice(0, 6),
    topSkills: skills.ranking.slice(0, 10).map((s) => ({
      name: s.name,
      category: s.category,
      mentions: s.count,
      sharePct: s.sharePct,
    })),
    salarySummary: {
      currency: salaries.displayCurrency,
      validatedSampleSize: salaries.validSalarySampleSize,
      totalJobsInScope: salaries.totalJobsInScope,
      disclosureRatePct: salaries.disclosureRatePct,
      annualMin: salaries.summary.min,
      annualP25: salaries.summary.p25,
      annualMedian: salaries.summary.median,
      annualP75: salaries.summary.p75,
      annualMax: salaries.summary.max,
      monthlyMedianApprox: salaries.summary.median ? Math.round(salaries.summary.median / 12) : null,
      byExperience: salaries.byExperience,
      topOccupations: salaries.byOccupation.slice(0, 5),
    },
    officialLaborStats: officialUnemployment,
    calculatedFindings: calculated.insights.map((i) => ({
      category: i.category,
      headline: i.headline,
      observation: i.observation,
      sampleSize: i.sampleSize,
    })),
  };
}

export interface MarketBriefResult {
  generatedAt: string;
  model: string;
  scopeLabel: string;
  sampleSize: number;
  executiveSummary: string;
  keyOpportunities: string[];
  compensationTakeaway: string;
  skillPriorities: string[];
  risksAndCaveats: string;
}

export async function generateMarketBrief(filters: JobFilterParams): Promise<MarketBriefResult> {
  const ai = getGeminiClient();
  const model = getGeminiModel();
  const snapshot = buildMarketContextSnapshot(filters);

  const scopeLabel =
    filters.country === 'BGD'
      ? 'Bangladesh Domestic'
      : filters.country === 'BGD_REMOTE'
        ? 'Bangladesh + Worldwide Remote'
        : filters.country && filters.country !== 'ALL'
          ? filters.country
          : 'Global';

  const systemInstruction =
    'You are a senior labor-market research analyst writing an executive brief grounded EXCLUSIVELY in the verified SQL database metrics provided in JSON. ' +
    'Never invent numbers, employers, or percentages that are not present in the JSON. Always distinguish official World Bank labor indicators from collected public job-advertisement counts. ' +
    'Cite exact sample sizes (n) and currencies (BDT with monthly equivalents for Bangladesh, USD for global). Keep every field concise, factual, and clear.';

  const prompt = `Generate a grounded labor-market executive brief for scope "${scopeLabel}" (industry: ${filters.industry || 'ALL'}) using ONLY these verified SQLite database metrics:\n\n${JSON.stringify(snapshot, null, 2)}`;

  const response = await callWithRetry(() =>
    ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            executiveSummary: {
              type: Type.STRING,
              description: '2-3 sentence data-grounded synthesis of current hiring demand and labor context.',
            },
            keyOpportunities: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '3 concise bullet points highlighting strongest hiring sectors, roles, or geographic dynamics.',
            },
            compensationTakeaway: {
              type: Type.STRING,
              description: '2 sentences summarizing disclosed salary benchmarks, monthly/annual medians, and disclosure rate.',
            },
            skillPriorities: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '3 concise bullet points on highest-leverage technical and soft skills backed by observed mention counts.',
            },
            risksAndCaveats: {
              type: Type.STRING,
              description: '1-2 sentences transparently noting sample size, salary disclosure sparsity, or official-vs-vacancy differences.',
            },
          },
          required: [
            'executiveSummary',
            'keyOpportunities',
            'compensationTakeaway',
            'skillPriorities',
            'risksAndCaveats',
          ],
        },
      },
    })
  );

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new GeminiServiceError(502, 'Gemini returned an empty response.');
  }

  let parsed: Omit<MarketBriefResult, 'generatedAt' | 'model' | 'scopeLabel' | 'sampleSize'>;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new GeminiServiceError(502, 'Gemini returned malformed JSON for the market brief.');
  }

  return {
    generatedAt: new Date().toISOString(),
    model,
    scopeLabel: filters.industry && filters.industry !== 'ALL' ? `${scopeLabel} · ${filters.industry}` : scopeLabel,
    sampleSize: snapshot.kpis.totalJobs,
    executiveSummary: parsed.executiveSummary,
    keyOpportunities: Array.isArray(parsed.keyOpportunities) ? parsed.keyOpportunities.slice(0, 4) : [],
    compensationTakeaway: parsed.compensationTakeaway,
    skillPriorities: Array.isArray(parsed.skillPriorities) ? parsed.skillPriorities.slice(0, 4) : [],
    risksAndCaveats: parsed.risksAndCaveats,
  };
}

export interface CareerRoadmapResult {
  generatedAt: string;
  model: string;
  career: string;
  countryCode: string;
  coveragePct: number;
  readinessAssessment: string;
  priorityMilestones: Array<{
    phase: string;
    focusSkills: string[];
    actionPlan: string;
    portfolioDeliverable: string;
  }>;
  marketStrategy: string;
  interviewTopics: string[];
}

export async function generateCareerRoadmap(input: {
  career: string;
  countryCode: string;
  experienceLevel: string;
  userSkills: string[];
}): Promise<CareerRoadmapResult> {
  const ai = getGeminiClient();
  const model = getGeminiModel();

  const analysis = analyzeCareerSkills(input);
  const currency = input.countryCode === 'BGD' || input.countryCode === 'BGD_REMOTE' ? 'BDT' : 'USD';
  const salaries = getSalaryAnalytics({
    country: input.countryCode === 'ALL' ? undefined : input.countryCode,
    occupation: input.career,
    displayCurrency: currency,
  });

  const payload = {
    career: analysis.career,
    countryScope: analysis.countryCode,
    experienceLevel: analysis.experienceLevel,
    matchingLocalJobs: analysis.matchingLocalJobs,
    matchingGlobalJobs: analysis.matchingGlobalJobs,
    coveragePct: analysis.coveragePct,
    userSkills: input.userSkills,
    matchedSkills: analysis.requiredSkills
      .filter((s) => s.matched)
      .map((s) => ({ name: s.name, category: s.category, demandPct: s.demandPct })),
    missingSkills: analysis.requiredSkills
      .filter((s) => !s.matched)
      .map((s) => ({ name: s.name, category: s.category, demandPct: s.demandPct })),
    salaryBenchmark: {
      currency: salaries.displayCurrency,
      sampleSize: salaries.validSalarySampleSize,
      annualMedian: salaries.summary.median,
      monthlyMedianApprox: salaries.summary.median ? Math.round(salaries.summary.median / 12) : null,
    },
  };

  const systemInstruction =
    'You are an experienced technical career advisor creating a practical 8-week learning and job-search roadmap grounded strictly in the user\'s verified skill-gap metrics and database salary benchmarks. ' +
    'Prioritize the exact missing skills with the highest demand percentage. Never invent statistics not present in the input JSON. Keep every action concrete, realistic, and concise.';

  const prompt = `Create a structured 4-phase (8-week) career roadmap for this verified skill-gap profile:\n\n${JSON.stringify(payload, null, 2)}`;

  const response = await callWithRetry(() =>
    ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            readinessAssessment: {
              type: Type.STRING,
              description: '2-3 sentences evaluating current skill coverage and biggest immediate gaps.',
            },
            priorityMilestones: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  phase: { type: Type.STRING, description: 'e.g., Weeks 1–2: Core Foundations' },
                  focusSkills: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: '1-3 skills targeted in this phase',
                  },
                  actionPlan: { type: Type.STRING, description: 'Concrete study and hands-on practice steps.' },
                  portfolioDeliverable: { type: Type.STRING, description: 'Specific GitHub/portfolio project artifact to build.' },
                },
                required: ['phase', 'focusSkills', 'actionPlan', 'portfolioDeliverable'],
              },
              description: '3 to 4 structured phases spanning 8 weeks.',
            },
            marketStrategy: {
              type: Type.STRING,
              description: '2-3 sentences tailored to the selected market (e.g., Bangladesh domestic vs. worldwide remote hiring and realistic salary expectations).',
            },
            interviewTopics: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '4 specific technical or behavioral interview topics to prepare.',
            },
          },
          required: ['readinessAssessment', 'priorityMilestones', 'marketStrategy', 'interviewTopics'],
        },
      },
    })
  );

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new GeminiServiceError(502, 'Gemini returned an empty roadmap response.');
  }

  let parsed: Omit<CareerRoadmapResult, 'generatedAt' | 'model' | 'career' | 'countryCode' | 'coveragePct'>;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new GeminiServiceError(502, 'Gemini returned malformed JSON for the career roadmap.');
  }

  return {
    generatedAt: new Date().toISOString(),
    model,
    career: analysis.career,
    countryCode: analysis.countryCode,
    coveragePct: analysis.coveragePct,
    readinessAssessment: parsed.readinessAssessment,
    priorityMilestones: Array.isArray(parsed.priorityMilestones) ? parsed.priorityMilestones.slice(0, 4) : [],
    marketStrategy: parsed.marketStrategy,
    interviewTopics: Array.isArray(parsed.interviewTopics) ? parsed.interviewTopics.slice(0, 5) : [],
  };
}

export interface MarketQuestionResult {
  generatedAt: string;
  model: string;
  question: string;
  answer: string;
  citedMetrics: string[];
  scopeSampleSize: number;
}

export async function askMarketQuestion(input: {
  question: string;
  country?: string;
  industry?: string;
}): Promise<MarketQuestionResult> {
  const ai = getGeminiClient();
  const model = getGeminiModel();
  const snapshot = buildMarketContextSnapshot({
    country: input.country && input.country !== 'ALL' ? input.country : undefined,
    industry: input.industry && input.industry !== 'ALL' ? input.industry : undefined,
  });

  const systemInstruction =
    'You are a strict data analyst answering questions about the Job Market Intelligence database (Bangladesh & Global). ' +
    'Answer ONLY using the verified SQL metrics in the provided JSON snapshot. If the snapshot lacks data to answer part of a question, say so explicitly instead of guessing. ' +
    'Quote exact figures, currencies (BDT and approximate monthly BDT for Bangladesh, USD for global), and sample sizes (n). Keep the answer clear and under 180 words.';

  const prompt = `User question: ${input.question}\n\nVerified live SQL database metrics:\n${JSON.stringify(snapshot, null, 2)}`;

  const response = await callWithRetry(() =>
    ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            answer: {
              type: Type.STRING,
              description: 'Concise, accurate, data-grounded answer to the user question.',
            },
            citedMetrics: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '2 to 4 short strings citing the exact database figures used (e.g., "Bangladesh median salary: 300,000 BDT/yr (~25,000 BDT/mo), n=131").',
            },
          },
          required: ['answer', 'citedMetrics'],
        },
      },
    })
  );

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new GeminiServiceError(502, 'Gemini returned an empty answer.');
  }

  let parsed: { answer: string; citedMetrics: string[] };
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new GeminiServiceError(502, 'Gemini returned malformed JSON for the Q&A response.');
  }

  return {
    generatedAt: new Date().toISOString(),
    model,
    question: input.question,
    answer: parsed.answer,
    citedMetrics: Array.isArray(parsed.citedMetrics) ? parsed.citedMetrics.slice(0, 5) : [],
    scopeSampleSize: snapshot.kpis.totalJobs,
  };
}
