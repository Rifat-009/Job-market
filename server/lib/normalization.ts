import crypto from 'node:crypto';

export interface SkillDefinition {
  name: string;
  category: 'Technical' | 'Soft';
  taxonomySource: string;
  patterns: RegExp[];
}

export const SKILL_TAXONOMY: SkillDefinition[] = [
  { name: 'Python', category: 'Technical', taxonomySource: 'O*NET / ESCO', patterns: [/\bpython\b/i] },
  { name: 'SQL', category: 'Technical', taxonomySource: 'O*NET / ESCO', patterns: [/\bsql\b/i, /\bpostgresql\b/i, /\bmysql\b/i, /\bsqlite\b/i, /\btsql\b/i, /\bbigquery\b/i, /\bsnowflake\b/i] },
  { name: 'Excel', category: 'Technical', taxonomySource: 'O*NET / ESCO', patterns: [/\bexcel\b/i, /\bspreadsheets?\b/i, /\bgoogle sheets\b/i] },
  { name: 'Power BI', category: 'Technical', taxonomySource: 'O*NET / ESCO', patterns: [/\bpower\s*bi\b/i, /\bdax\b/i] },
  { name: 'Tableau', category: 'Technical', taxonomySource: 'O*NET / ESCO', patterns: [/\btableau\b/i] },
  { name: 'R', category: 'Technical', taxonomySource: 'O*NET / ESCO', patterns: [/\br\s+programming\b/i, /\brstudio\b/i, /\bcran\b/i, /(?:^|[\s,/(])R(?:[\s,/)]|$)/] },
  { name: 'JavaScript', category: 'Technical', taxonomySource: 'O*NET / ESCO', patterns: [/\bjavascript\b/i, /\bjs\b/i, /\becmascript\b/i] },
  { name: 'TypeScript', category: 'Technical', taxonomySource: 'O*NET / ESCO', patterns: [/\btypescript\b/i] },
  { name: 'React', category: 'Technical', taxonomySource: 'O*NET / ESCO', patterns: [/\breact(?:\.?js)?\b/i, /\bnext\.?js\b/i] },
  { name: 'Node.js', category: 'Technical', taxonomySource: 'O*NET / ESCO', patterns: [/\bnode\.?js\b/i, /\bexpress\.?js\b/i] },
  { name: 'Machine Learning', category: 'Technical', taxonomySource: 'O*NET / ESCO', patterns: [/\bmachine learning\b/i, /\bdeep learning\b/i, /\bpytorch\b/i, /\btensorflow\b/i, /\bscikit-learn\b/i, /\bmlops\b/i] },
  { name: 'Data Visualization', category: 'Technical', taxonomySource: 'O*NET / ESCO', patterns: [/\bdata visualization\b/i, /\bdata viz\b/i, /\blooker\b/i, /\bmetabase\b/i, /\bd3\.?js\b/i] },
  { name: 'Statistics', category: 'Technical', taxonomySource: 'O*NET / ESCO', patterns: [/\bstatistics\b/i, /\bstatistical\b/i, /\bhypothesis testing\b/i, /\ba\/b testing\b/i, /\bregression\b/i] },
  { name: 'AWS', category: 'Technical', taxonomySource: 'O*NET / ESCO', patterns: [/\baws\b/i, /\bamazon web services\b/i] },
  { name: 'Google Cloud (GCP)', category: 'Technical', taxonomySource: 'O*NET / ESCO', patterns: [/\bgcp\b/i, /\bgoogle cloud\b/i] },
  { name: 'Microsoft Azure', category: 'Technical', taxonomySource: 'O*NET / ESCO', patterns: [/\bazure\b/i] },
  { name: 'Docker & Kubernetes', category: 'Technical', taxonomySource: 'O*NET / ESCO', patterns: [/\bdocker\b/i, /\bkubernetes\b/i, /\bk8s\b/i] },
  { name: 'Git', category: 'Technical', taxonomySource: 'O*NET / ESCO', patterns: [/\bgit\b/i, /\bgithub\b/i, /\bgitlab\b/i] },
  { name: 'Java', category: 'Technical', taxonomySource: 'O*NET / ESCO', patterns: [/\bjava\b(?!script)/i, /\bspring boot\b/i] },
  { name: 'Go', category: 'Technical', taxonomySource: 'O*NET / ESCO', patterns: [/\bgolang\b/i, /\bgo\s+developer\b/i, /\bgo\s+engineer\b/i] },
  { name: 'C++ / C#', category: 'Technical', taxonomySource: 'O*NET / ESCO', patterns: [/\bc\+\+\b/i, /\bc#\b/i, /\b\.net\b/i] },
  { name: 'ETL & Data Pipelines', category: 'Technical', taxonomySource: 'O*NET / ESCO', patterns: [/\betl\b/i, /\bairflow\b/i, /\bdbt\b/i, /\bspark\b/i, /\bkafka\b/i, /\bdata pipeline/i] },
  { name: 'Cybersecurity', category: 'Technical', taxonomySource: 'O*NET / ESCO', patterns: [/\bcybersecurity\b/i, /\binformation security\b/i, /\binfosec\b/i, /\bsiem\b/i, /\bzero trust\b/i] },
  { name: 'CI/CD & DevOps', category: 'Technical', taxonomySource: 'O*NET / ESCO', patterns: [/\bci\/cd\b/i, /\bdevops\b/i, /\bterraform\b/i, /\bansible\b/i] },
  { name: 'REST & GraphQL APIs', category: 'Technical', taxonomySource: 'O*NET / ESCO', patterns: [/\brest\s*api/i, /\bgraphql\b/i, /\bmicroservices\b/i] },
  { name: 'UI/UX Design', category: 'Technical', taxonomySource: 'O*NET / ESCO', patterns: [/\bfigma\b/i, /\bui\/ux\b/i, /\buser experience\b/i, /\bproduct design\b/i] },
  { name: 'CRM & Marketing Analytics', category: 'Technical', taxonomySource: 'O*NET / ESCO', patterns: [/\bsalesforce\b/i, /\bhubspot\b/i, /\bcrm\b/i, /\bseo\b/i, /\bgoogle analytics\b/i] },
  { name: 'Linux', category: 'Technical', taxonomySource: 'O*NET / ESCO', patterns: [/\blinux\b/i, /\bunix\b/i, /\bbash\b/i] },
  { name: 'AI & LLMs', category: 'Technical', taxonomySource: 'O*NET / ESCO', patterns: [/\bllm\b/i, /\bgenerative ai\b/i, /\bnlp\b/i, /\bnatural language processing\b/i, /\bopenai\b/i, /\blangchain\b/i] },
  { name: 'Financial Modeling', category: 'Technical', taxonomySource: 'O*NET / ESCO', patterns: [/\bfinancial modeling\b/i, /\baccounting\b/i, /\bfp&a\b/i, /\bgaap\b/i] },
  { name: 'Communication', category: 'Soft', taxonomySource: 'O*NET / ESCO', patterns: [/\bcommunication\b/i, /\bwritten and verbal\b/i, /\bpresentation skills\b/i] },
  { name: 'Project Management', category: 'Soft', taxonomySource: 'O*NET / ESCO', patterns: [/\bproject management\b/i, /\bpmp\b/i, /\bjira\b/i, /\broadmap/i] },
  { name: 'Agile & Scrum', category: 'Soft', taxonomySource: 'O*NET / ESCO', patterns: [/\bagile\b/i, /\bscrum\b/i, /\bkanban\b/i] },
  { name: 'Stakeholder Management', category: 'Soft', taxonomySource: 'O*NET / ESCO', patterns: [/\bstakeholder/i, /\bcross-functional\b/i] },
  { name: 'Problem Solving', category: 'Soft', taxonomySource: 'O*NET / ESCO', patterns: [/\bproblem[\s-]solving\b/i, /\banalytical thinking\b/i, /\bcritical thinking\b/i] },
  { name: 'Leadership & Mentoring', category: 'Soft', taxonomySource: 'O*NET / ESCO', patterns: [/\bleadership\b/i, /\bmentoring\b/i, /\bteam lead\b/i, /\bpeople management\b/i] },
  { name: 'Collaboration', category: 'Soft', taxonomySource: 'O*NET / ESCO', patterns: [/\bcollaboration\b/i, /\bcollaborative\b/i, /\bteamwork\b/i] },
  { name: 'Customer Success', category: 'Soft', taxonomySource: 'O*NET / ESCO', patterns: [/\bcustomer success\b/i, /\bclient relationship\b/i, /\baccount management\b/i] },
];

export const CAREER_ONET_BASELINES: Record<string, string[]> = {
  'Data Analyst': ['SQL', 'Python', 'Excel', 'Power BI', 'Tableau', 'Data Visualization', 'Statistics', 'Communication', 'Problem Solving', 'Stakeholder Management'],
  'Business Analyst': ['SQL', 'Excel', 'Power BI', 'Tableau', 'Stakeholder Management', 'Communication', 'Project Management', 'Agile & Scrum', 'Problem Solving', 'Data Visualization'],
  'Data Scientist': ['Python', 'SQL', 'Machine Learning', 'Statistics', 'Data Visualization', 'AI & LLMs', 'ETL & Data Pipelines', 'R', 'Communication', 'Problem Solving'],
  'Software Engineer': ['JavaScript', 'TypeScript', 'Python', 'Git', 'REST & GraphQL APIs', 'SQL', 'AWS', 'Docker & Kubernetes', 'CI/CD & DevOps', 'Problem Solving'],
  'Web Developer': ['JavaScript', 'TypeScript', 'React', 'Node.js', 'REST & GraphQL APIs', 'Git', 'UI/UX Design', 'SQL', 'Agile & Scrum', 'Communication'],
  'Business Intelligence Analyst': ['SQL', 'Power BI', 'Tableau', 'Excel', 'Data Visualization', 'ETL & Data Pipelines', 'Statistics', 'Stakeholder Management', 'Communication', 'Problem Solving'],
  'Machine Learning Engineer': ['Python', 'Machine Learning', 'AI & LLMs', 'Docker & Kubernetes', 'AWS', 'SQL', 'ETL & Data Pipelines', 'CI/CD & DevOps', 'Statistics', 'Git'],
  'Database Administrator': ['SQL', 'Linux', 'AWS', 'ETL & Data Pipelines', 'Cybersecurity', 'Python', 'CI/CD & DevOps', 'Problem Solving', 'Communication', 'Project Management'],
};

export function stripHtml(input: string | null | undefined): string {
  if (!input) return '';
  return input
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function sanitizeExternalUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function normalizeCountry(rawLocation: string | null | undefined): {
  country_code: string;
  country_name: string;
  city: string | null;
} {
  const loc = (rawLocation || '').trim();
  const lower = loc.toLowerCase();

  if (!loc || /\b(worldwide|anywhere|global|remote\s*-\s*global|international|emea|americas|apac|latam)\b/i.test(lower)) {
    return { country_code: 'WLD', country_name: 'Worldwide / Remote', city: null };
  }

  const cityPart = loc.split(/[,;-]/)[0]?.trim() || null;

  if (/\b(bangladesh|dhaka|chattogram|chittagong|sylhet|rajshahi|khulna|bgd)\b/i.test(lower)) {
    return { country_code: 'BGD', country_name: 'Bangladesh', city: cityPart };
  }
  if (/\b(united states|usa|u\.s\.a\.|u\.s\.|us only|remote\s*-\s*us|san francisco|new york|austin|seattle|boston|chicago|los angeles|denver|atlanta|washington,?\s*d\.?c\.?|california|texas|florida|virginia|massachusetts|illinois|north america)\b/i.test(lower)) {
    return { country_code: 'USA', country_name: 'United States', city: cityPart };
  }
  if (/\b(united kingdom|uk|u\.k\.|england|scotland|wales|london|manchester|edinburgh|birmingham|bristol|glasgow|cambridge, uk)\b/i.test(lower)) {
    return { country_code: 'GBR', country_name: 'United Kingdom', city: cityPart };
  }
  if (/\b(germany|deutschland|berlin|munich|münchen|hamburg|frankfurt|cologne|köln|stuttgart|düsseldorf|leipzig|bonn|hannover|nuremberg|nürnberg|karlsruhe|dortmund|essen|bremen|dresden)\b/i.test(lower)) {
    return { country_code: 'DEU', country_name: 'Germany', city: cityPart };
  }
  if (/\b(canada|toronto|vancouver|montreal|montréal|ottawa|calgary|waterloo|edmonton|winnipeg)\b/i.test(lower)) {
    return { country_code: 'CAN', country_name: 'Canada', city: cityPart };
  }
  if (/\b(australia|sydney|melbourne|brisbane|perth|adelaide|canberra)\b/i.test(lower)) {
    return { country_code: 'AUS', country_name: 'Australia', city: cityPart };
  }
  if (/\b(india|bengaluru|bangalore|hyderabad|mumbai|pune|chennai|delhi|gurugram|gurgaon|noida|kolkata)\b/i.test(lower)) {
    return { country_code: 'IND', country_name: 'India', city: cityPart };
  }
  if (/\b(netherlands|amsterdam|rotterdam|utrecht|eindhoven)\b/i.test(lower)) {
    return { country_code: 'NLD', country_name: 'Netherlands', city: cityPart };
  }
  if (/\b(france|paris|lyon|toulouse|marseille)\b/i.test(lower)) {
    return { country_code: 'FRA', country_name: 'France', city: cityPart };
  }
  if (/\b(ireland|dublin|cork|galway)\b/i.test(lower)) {
    return { country_code: 'IRL', country_name: 'Ireland', city: cityPart };
  }
  if (/\b(singapore)\b/i.test(lower)) {
    return { country_code: 'SGP', country_name: 'Singapore', city: 'Singapore' };
  }
  if (/\b(poland|warsaw|krakow|kraków|wroclaw|gdansk)\b/i.test(lower)) {
    return { country_code: 'POL', country_name: 'Poland', city: cityPart };
  }
  if (/\b(spain|madrid|barcelona|valencia|malaga)\b/i.test(lower)) {
    return { country_code: 'ESP', country_name: 'Spain', city: cityPart };
  }
  if (/\b(remote|europe|eu)\b/i.test(lower)) {
    return { country_code: 'WLD', country_name: 'Worldwide / Remote', city: null };
  }

  return { country_code: 'OTHER', country_name: 'Other Countries', city: cityPart };
}

export function classifyOccupation(title: string, category?: string | null): string {
  const text = `${title} ${category || ''}`.toLowerCase();
  if (/\bmachine learning\b|\bml engineer\b|\bai engineer\b|\bdeep learning\b|\bnlp engineer\b/.test(text)) {
    return 'Machine Learning Engineer';
  }
  if (/\bdata scientist\b|\bresearch scientist\b|\bapplied scientist\b/.test(text)) {
    return 'Data Scientist';
  }
  if (/\bbusiness intelligence\b|\bbi analyst\b|\bbi developer\b|\bpower bi\b|\btableau\b/.test(text)) {
    return 'Business Intelligence Analyst';
  }
  if (/\bdata analyst\b|\banalytics engineer\b|\bproduct analyst\b|\bmarketing analyst\b|\bdata analytics\b/.test(text)) {
    return 'Data Analyst';
  }
  if (/\bbusiness analyst\b|\bfinancial analyst\b|\boperations analyst\b|\bsystems analyst\b/.test(text)) {
    return 'Business Analyst';
  }
  if (/\bdata engineer\b|\betl\b|\bdatabase administrator\b|\bdba\b|\bdata platform\b/.test(text)) {
    return 'Database Administrator';
  }
  if (/\bfrontend\b|\bfront-end\b|\bweb developer\b|\bui engineer\b|\breact developer\b|\bfull[\s-]?stack\b/.test(text)) {
    return 'Web Developer';
  }
  if (/\bsoftware engineer\b|\bbackend\b|\bback-end\b|\bdeveloper\b|\bprogrammer\b|\bsre\b|\bdevops\b|\bcloud engineer\b|\bplatform engineer\b|\bsecurity engineer\b|\bqa engineer\b/.test(text)) {
    return 'Software Engineer';
  }
  if (/\bproduct manager\b|\bproject manager\b|\bprogram manager\b|\bscrum master\b/.test(text)) {
    return 'Product & Project Manager';
  }
  if (/\bdesigner\b|\bux\b|\bui\b|\bcreative\b/.test(text)) {
    return 'Product & UX Designer';
  }
  if (/\bsales\b|\baccount executive\b|\bbusiness development\b|\bcustomer success\b|\bmarketing\b|\bgrowth\b/.test(text)) {
    return 'Sales, Marketing & Growth';
  }
  if (/\bfinance\b|\baccounting\b|\blegal\b|\bhr\b|\brecruiter\b|\bpeople\b|\boperations\b/.test(text)) {
    return 'Finance, HR & Operations';
  }
  return 'Other Professional Roles';
}

export function normalizeIndustry(rawIndustry: string | null | undefined, title: string): string {
  const combined = `${rawIndustry || ''} ${title}`.toLowerCase();
  if (/\bdata\b|\banalytics\b|\bai\b|\bmachine learning\b|\bscience\b/.test(combined)) {
    return 'Data & Analytics';
  }
  if (/\bsoftware\b|\bengineering\b|\bdev\b|\bcloud\b|\bcyber\b|\bsecurity\b|\bit\b|\btech\b|\bdevops\b|\bqa\b/.test(combined)) {
    return 'Software & Technology';
  }
  if (/\bfinance\b|\bfintech\b|\baccounting\b|\bbanking\b|\bpayments\b|\binsurance\b/.test(combined)) {
    return 'Finance & FinTech';
  }
  if (/\bmarketing\b|\bseo\b|\bcontent\b|\bmedia\b|\bcopywriting\b|\badvertising\b/.test(combined)) {
    return 'Marketing & Media';
  }
  if (/\bsales\b|\bcustomer\b|\bsupport\b|\bbusiness development\b/.test(combined)) {
    return 'Sales & Customer Operations';
  }
  if (/\bdesign\b|\bux\b|\bui\b|\bproduct\b/.test(combined)) {
    return 'Product & Design';
  }
  if (/\bhealth\b|\bmedical\b|\bbiotech\b|\bpharma\b/.test(combined)) {
    return 'Healthcare & Life Sciences';
  }
  if (/\bhr\b|\brecruiting\b|\bhuman resources\b|\blegal\b|\boperations\b|\bmanagement\b/.test(combined)) {
    return 'HR, Legal & Operations';
  }
  if (/\beducation\b|\bteaching\b|\bresearch\b/.test(combined)) {
    return 'Education & Research';
  }
  if (/\bmanufacturing\b|\bsupply chain\b|\blogistics\b|\benergy\b|\bautomotive\b/.test(combined)) {
    return 'Industrial & Supply Chain';
  }
  return 'General Business & Services';
}

export function normalizeEmploymentType(rawType: string | null | undefined): string {
  const t = (rawType || '').toLowerCase();
  if (/part[\s_-]?time|teilzeit/.test(t)) return 'Part-Time';
  if (/contract|freelance|consultant|temp/.test(t)) return 'Contract';
  if (/intern|working student|werkstudent|trainee/.test(t)) return 'Internship';
  if (/full[\s_-]?time|vollzeit|permanent/.test(t)) return 'Full-Time';
  return 'Full-Time';
}

export function extractExperienceLevel(title: string, hint?: string | null): string {
  const combined = `${hint || ''} ${title}`.toLowerCase();
  if (/\b(intern|internship|trainee|graduate|fresher|entry[\s-]?level|junior|jr\.?|associate)\b/.test(combined)) {
    return 'Entry / Junior';
  }
  const yearMatch = hint ? hint.toLowerCase().match(/(?:at least\s+)?(\d+)\s*(?:to|-|–|\+)?\s*(?:\d+\s*)?years?/i) : null;
  const minYears = yearMatch ? Number(yearMatch[1]) : null;
  if (
    /\b(vp|vice president|director|head of|chief|cto|cfo|ceo|principal|staff|distinguished)\b/.test(combined) ||
    (minYears !== null && Number.isFinite(minYears) && minYears >= 10)
  ) {
    return 'Lead / Executive';
  }
  if (/\b(senior|sr\.?|lead|manager|architect)\b/.test(combined)) {
    return 'Senior';
  }
  if (minYears !== null && Number.isFinite(minYears)) {
    if (minYears >= 5) return 'Senior';
    if (minYears <= 1) return 'Entry / Junior';
    return 'Mid-Level';
  }
  return 'Mid-Level';
}

export function normalizeRemoteType(isRemoteFlag: boolean | null | undefined, location: string | null | undefined, title: string): string {
  const text = `${location || ''} ${title}`.toLowerCase();
  if (/\bhybrid\b/.test(text)) return 'Hybrid';
  if (isRemoteFlag === true) return 'Remote';
  if (isRemoteFlag === false) {
    if (/\b(remote|homeoffice|work from home)\b/.test(text)) return 'Remote';
    return 'Onsite';
  }
  if (/\b(remote|worldwide|homeoffice|work from home)\b/.test(text) || (/\banywhere\b/.test(text) && !/\banywhere in\b/.test(text))) {
    return 'Remote';
  }
  return 'Onsite';
}

export interface ParsedSalary {
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string | null;
  salary_period: 'annual' | 'monthly' | 'weekly' | 'hourly' | null;
  original_salary_text: string | null;
}

export function parseSalaryString(raw: string | null | undefined): ParsedSalary {
  if (!raw || !raw.trim()) {
    return { salary_min: null, salary_max: null, salary_currency: null, salary_period: null, original_salary_text: null };
  }
  const text = raw.trim();
  let currency: string | null = null;
  if (/\$|\busd\b/i.test(text)) currency = 'USD';
  else if (/€|\beur\b/i.test(text)) currency = 'EUR';
  else if (/£|\bgbp\b/i.test(text)) currency = 'GBP';
  else if (/\bcad\b|c\$/i.test(text)) currency = 'CAD';
  else if (/\baud\b|a\$/i.test(text)) currency = 'AUD';
  else if (/\binr\b|₹/i.test(text)) currency = 'INR';
  else if (/\bbdt\b|\btk\.?\b|৳|taka/i.test(text)) currency = 'BDT';

  if (!currency) {
    return { salary_min: null, salary_max: null, salary_currency: null, salary_period: null, original_salary_text: text };
  }

  let period: 'annual' | 'monthly' | 'weekly' | 'hourly' = 'annual';
  let explicitPeriod = false;
  if (/\/hr|\bhour(ly)?\b|\bp\.?h\.?\b/i.test(text)) {
    period = 'hourly';
    explicitPeriod = true;
  } else if (/\/wk|\bweek(ly)?\b/i.test(text)) {
    period = 'weekly';
    explicitPeriod = true;
  } else if (/\/mo|\bmonth(ly)?\b|\bp\.?m\.?\b/i.test(text)) {
    period = 'monthly';
    explicitPeriod = true;
  } else if (/\/yr|\byear(ly)?\b|\bannual(ly)?\b|\bp\.?a\.?\b/i.test(text)) {
    period = 'annual';
    explicitPeriod = true;
  }

  const matches = [...text.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(k)?/gi)];
  const values: number[] = [];
  for (const m of matches) {
    const num = Number(m[1].replace(/,/g, ''));
    if (!Number.isFinite(num) || num <= 0) continue;
    const scaled = m[2] ? num * 1000 : num;
    values.push(scaled);
  }

  if (values.length === 0) {
    return { salary_min: null, salary_max: null, salary_currency: null, salary_period: null, original_salary_text: text };
  }

  const minVal = Math.min(...values.slice(0, 2));
  const maxVal = values.length > 1 ? Math.max(...values.slice(0, 2)) : minVal;

  if (!explicitPeriod && currency === 'BDT' && maxVal <= 250000) {
    period = 'monthly';
  }

  // Validate plausible ranges so garbage numbers (e.g., "401k" or "2 years") are excluded
  const validated = validateSalaryValues(minVal, maxVal, currency, period);
  if (!validated) {
    return { salary_min: null, salary_max: null, salary_currency: null, salary_period: null, original_salary_text: text };
  }

  return {
    salary_min: validated.min,
    salary_max: validated.max,
    salary_currency: currency,
    salary_period: period,
    original_salary_text: text,
  };
}

export function validateSalaryValues(
  minVal: number | null | undefined,
  maxVal: number | null | undefined,
  currency: string | null | undefined,
  period: 'annual' | 'monthly' | 'weekly' | 'hourly' | null | undefined
): { min: number; max: number } | null {
  if (!currency || !period) return null;
  const min = typeof minVal === 'number' && Number.isFinite(minVal) && minVal > 0 ? minVal : null;
  const max = typeof maxVal === 'number' && Number.isFinite(maxVal) && maxVal > 0 ? maxVal : min;
  if (min === null || max === null || max < min) return null;

  const isHighDenom = currency === 'INR' || currency === 'BDT';
  const limits: Record<string, [number, number]> = {
    hourly: isHighDenom ? [100, 50000] : [5, 500],
    weekly: isHighDenom ? [2000, 1000000] : [150, 20000],
    monthly: isHighDenom ? [4000, 5000000] : [500, 80000],
    annual: isHighDenom ? [48000, 60000000] : [8000, 1200000],
  };

  const [low, high] = limits[period];
  if (min < low || max > high) return null;
  return { min, max };
}

export function convertToAnnualUSD(
  amount: number,
  currency: string,
  period: 'annual' | 'monthly' | 'weekly' | 'hourly',
  ratesFromUsd: Record<string, number>
): number | null {
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const upperCurrency = currency.toUpperCase();
  const rate = upperCurrency === 'USD' ? 1 : ratesFromUsd[upperCurrency];
  if (!rate || !Number.isFinite(rate) || rate <= 0) return null;

  const periodMultiplier: Record<string, number> = {
    annual: 1,
    monthly: 12,
    weekly: 52,
    hourly: 2080,
  };

  const annualOriginal = amount * periodMultiplier[period];
  return Math.round(annualOriginal / rate);
}

export function extractSkillsFromText(text: string): string[] {
  if (!text) return [];
  const matched: string[] = [];
  for (const def of SKILL_TAXONOMY) {
    if (def.patterns.some((rx) => rx.test(text))) {
      matched.push(def.name);
    }
  }
  return matched;
}

export function computeDedupHash(
  sourceKey: string,
  externalId: string | null | undefined,
  url: string | null | undefined,
  title: string,
  company: string
): string {
  const key = [
    sourceKey.toLowerCase().trim(),
    (externalId || '').toLowerCase().trim(),
    (url || '').toLowerCase().trim(),
    title.toLowerCase().replace(/\s+/g, ' ').trim(),
    company.toLowerCase().replace(/\s+/g, ' ').trim(),
  ].join('|');
  return crypto.createHash('sha256').update(key).digest('hex');
}

export function calculateMedian(sortedNumbers: number[]): number | null {
  if (sortedNumbers.length === 0) return null;
  const mid = Math.floor(sortedNumbers.length / 2);
  if (sortedNumbers.length % 2 === 0) {
    return Math.round((sortedNumbers[mid - 1] + sortedNumbers[mid]) / 2);
  }
  return Math.round(sortedNumbers[mid]);
}

export function calculatePercentile(sortedNumbers: number[], p: number): number | null {
  if (sortedNumbers.length === 0) return null;
  const idx = Math.min(sortedNumbers.length - 1, Math.max(0, Math.floor((p / 100) * (sortedNumbers.length - 1))));
  return Math.round(sortedNumbers[idx]);
}

export function calculateSkillCoverage(matchedSkills: string[], requiredSkills: string[]): number {
  if (requiredSkills.length === 0) return 0;
  return Number(((matchedSkills.length / requiredSkills.length) * 100).toFixed(1));
}

export function sanitizeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  // Prevent CSV formula injection when opened in Excel
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}
