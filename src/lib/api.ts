import { handleStaticApiRequest } from './staticEngine';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
const FORCE_STATIC = import.meta.env.VITE_STATIC_MODE === 'true' && !API_BASE;

export async function apiFetch<T>(url: string, options?: RequestInit): Promise<T> {
  if (FORCE_STATIC && url.startsWith('/api/')) {
    return handleStaticApiRequest<T>(url, options);
  }

  const targetUrl = API_BASE && url.startsWith('/api/') ? `${API_BASE}${url}` : url;

  try {
    const res = await fetch(targetUrl, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options?.headers || {}),
      },
    });
    const contentType = res.headers.get('content-type') || '';
    // On static hosts (e.g., GitHub Pages without VITE_STATIC_MODE), /api/* returns 404 HTML
    if (!res.ok && res.status === 404 && !contentType.includes('application/json') && url.startsWith('/api/')) {
      return handleStaticApiRequest<T>(url, options);
    }
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error((data && typeof data.error === 'string' && data.error) || `Request failed (${res.status})`);
    }
    return data as T;
  } catch (err) {
    if (url.startsWith('/api/') && !API_BASE && err instanceof TypeError) {
      return handleStaticApiRequest<T>(url, options);
    }
    throw err;
  }
}

export function buildQueryString(params: Record<string, string | number | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && String(v).trim() !== '' && v !== 'ALL') {
      sp.set(k, String(v));
    }
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

export function formatCurrency(amount: number | null | undefined, currency = 'USD'): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return '—';
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${currency} ${Math.round(amount).toLocaleString()}`;
  }
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return 'Not yet synced';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function escapeCsvCell(val: unknown): string {
  const raw = val === null || val === undefined ? '' : String(val);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) return `"${safe.replace(/"/g, '""')}"`;
  return safe;
}

export function downloadCsvFile(filename: string, headers: string[], rows: Array<Array<unknown>>): void {
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const r of rows) {
    lines.push(r.map(escapeCsvCell).join(','));
  }
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function escapeXmlCell(val: unknown): string {
  const raw = val === null || val === undefined ? '' : String(val);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return safe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function downloadExcelFile(
  filename: string,
  sheetName: string,
  headers: string[],
  rows: Array<Array<unknown>>
): void {
  const safeSheet = sheetName.replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Sheet1';
  const headerXml = headers
    .map((h) => `<Cell><Data ss:Type="String">${escapeXmlCell(h)}</Data></Cell>`)
    .join('');
  const rowsXml = rows
    .map((r) => {
      const cells = r
        .map((val) => {
          const isNum = typeof val === 'number' && Number.isFinite(val);
          return `<Cell><Data ss:Type="${isNum ? 'Number' : 'String'}">${escapeXmlCell(val)}</Data></Cell>`;
        })
        .join('');
      return `<Row>${cells}</Row>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Worksheet ss:Name="${escapeXmlCell(safeSheet)}">
    <Table>
      <Row>${headerXml}</Row>
      ${rowsXml}
    </Table>
  </Worksheet>
</Workbook>`;

  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.xls') ? filename : `${filename}.xls`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const CHART_COLORS = [
  '#1D4ED8', // Cobalt Blue (Primary)
  '#0D9488', // Deep Teal
  '#4F46E5', // Slate Indigo
  '#D97706', // Warm Amber
  '#0284C7', // Cerulean
  '#64748B', // Cool Slate
  '#BE123C', // Crimson
];

export const COUNTRY_COLORS: Record<string, string> = {
  BGD: '#0D9488',
  USA: '#1D4ED8',
  GBR: '#4F46E5',
  DEU: '#D97706',
  CAN: '#0284C7',
  AUS: '#7C3AED',
  IND: '#EA580C',
};
