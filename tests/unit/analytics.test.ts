import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateMedian,
  calculateSkillCoverage,
  classifyOccupation,
  computeDedupHash,
  convertToAnnualUSD,
  extractExperienceLevel,
  extractSkillsFromText,
  normalizeCountry,
  normalizeRemoteType,
  parseSalaryString,
  sanitizeCsvCell,
  sanitizeExternalUrl,
  stripHtml,
  validateSalaryValues,
} from '../../server/lib/normalization.ts';

test('stripHtml removes HTML tags and scripts safely', () => {
  const dirty = '<p>Senior <strong>Data Analyst</strong><script>alert(1)</script> &amp; BI</p>';
  assert.equal(stripHtml(dirty), 'Senior Data Analyst & BI');
});

test('sanitizeExternalUrl allows http/https and blocks javascript/data URLs', () => {
  assert.equal(sanitizeExternalUrl('https://remotive.com/remote-jobs/123'), 'https://remotive.com/remote-jobs/123');
  assert.equal(sanitizeExternalUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeExternalUrl('data:text/html,<script>alert(1)</script>'), null);
});

test('normalizeCountry maps Bangladesh, focus countries, and worldwide accurately', () => {
  assert.equal(normalizeCountry('Dhaka, Bangladesh').country_code, 'BGD');
  assert.equal(normalizeCountry('Berlin, Germany').country_code, 'DEU');
  assert.equal(normalizeCountry('London, UK').country_code, 'GBR');
  assert.equal(normalizeCountry('San Francisco, CA').country_code, 'USA');
  assert.equal(normalizeCountry('Worldwide').country_code, 'WLD');
});

test('parseSalaryString and validateSalaryValues handle periods, BDJobs BDT Tk. ranges, and reject implausible outliers', () => {
  const annual = parseSalaryString('$90k - $120k / year');
  assert.equal(annual.salary_currency, 'USD');
  assert.equal(annual.salary_period, 'annual');
  assert.equal(annual.salary_min, 90000);
  assert.equal(annual.salary_max, 120000);

  const hourly = parseSalaryString('$45/hr');
  assert.equal(hourly.salary_period, 'hourly');
  assert.equal(hourly.salary_min, 45);

  const bdMonthly = parseSalaryString('Tk. 70000 - 100000 (Monthly)');
  assert.equal(bdMonthly.salary_currency, 'BDT');
  assert.equal(bdMonthly.salary_period, 'monthly');
  assert.equal(bdMonthly.salary_min, 70000);
  assert.equal(bdMonthly.salary_max, 100000);

  const bdIntern = parseSalaryString('Tk. 6000 - 7000 (Monthly)');
  assert.equal(bdIntern.salary_currency, 'BDT');
  assert.equal(bdIntern.salary_period, 'monthly');
  assert.equal(bdIntern.salary_min, 6000);
  assert.equal(bdIntern.salary_max, 7000);

  // Experience & onsite checks for Bangladesh listings
  assert.equal(extractExperienceLevel('Data Engineer', '5 to 10 years'), 'Senior');
  assert.equal(extractExperienceLevel('Software Developer', '1 to 3 years'), 'Entry / Junior');
  assert.equal(extractExperienceLevel('IT Manager', 'At least 12 years'), 'Lead / Executive');
  assert.equal(normalizeRemoteType(false, 'Anywhere in Bangladesh', 'Field Officer'), 'Onsite');

  // Implausible annual USD value (e.g., 50 USD/year) should be rejected
  assert.equal(validateSalaryValues(50, 60, 'USD', 'annual'), null);
});

test('convertToAnnualUSD accurately converts currency and pay periods', () => {
  const rates = { USD: 1, EUR: 0.9, BDT: 120 };
  assert.equal(convertToAnnualUSD(90000, 'EUR', 'annual', rates), 100000);
  assert.equal(convertToAnnualUSD(120000, 'BDT', 'monthly', rates), 12000);
  assert.equal(convertToAnnualUSD(50, 'USD', 'hourly', rates), 104000);
  assert.equal(convertToAnnualUSD(50000, 'XYZ', 'annual', rates), null);
});

test('extractSkillsFromText matches taxonomy terms with word boundaries', () => {
  const skills = extractSkillsFromText('Looking for a Data Analyst skilled in Python, PostgreSQL, Power BI, and Communication.');
  assert.ok(skills.includes('Python'));
  assert.ok(skills.includes('SQL'));
  assert.ok(skills.includes('Power BI'));
  assert.ok(skills.includes('Communication'));
  // Ensure "R" does not falsely trigger on "Power" or "for"
  assert.ok(!skills.includes('R'));
});

test('classifyOccupation classifies core analytical and engineering titles', () => {
  assert.equal(classifyOccupation('Senior Data Analyst'), 'Data Analyst');
  assert.equal(classifyOccupation('Staff Machine Learning Engineer'), 'Machine Learning Engineer');
  assert.equal(classifyOccupation('React Frontend Web Developer'), 'Web Developer');
});

test('computeDedupHash is deterministic and differentiates employers', () => {
  const h1 = computeDedupHash('remotive', '101', 'https://a.com/1', 'Data Analyst', 'Acme');
  const h2 = computeDedupHash('remotive', '101', 'https://a.com/1', 'Data Analyst', 'Acme');
  const h3 = computeDedupHash('remotive', '101', 'https://a.com/1', 'Data Analyst', 'Beta Corp');
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
});

test('calculateMedian and calculateSkillCoverage produce exact values', () => {
  assert.equal(calculateMedian([50000, 80000, 120000]), 80000);
  assert.equal(calculateMedian([50000, 70000, 90000, 110000]), 80000);
  assert.equal(calculateSkillCoverage(['SQL', 'Python', 'Excel'], ['SQL', 'Python', 'Excel', 'Tableau', 'Power BI']), 60);
});

test('sanitizeCsvCell neutralizes spreadsheet formula injection', () => {
  assert.equal(sanitizeCsvCell('=CMD()'), "'=CMD()");
  assert.equal(sanitizeCsvCell('+SUM(A1:A2)'), "'+SUM(A1:A2)");
  assert.equal(sanitizeCsvCell('Data, Analyst'), '"Data, Analyst"');
});
