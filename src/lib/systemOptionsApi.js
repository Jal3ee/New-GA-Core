const PG_API_URL = import.meta.env.VITE_PG_API_URL || '/api';

export const DEFAULT_CALENDAR_CATEGORIES = [
  { value: 'Meeting', label: 'Meeting', color: '#0F5C56' },
  { value: 'Maintenance', label: 'Maintenance', color: '#D97706' },
  { value: 'Audit', label: 'Audit', color: '#4F46E5' },
  { value: 'Visit', label: 'Kunjungan', color: '#0284C7' },
  { value: 'Other', label: 'Lain-lain', color: '#64748B' },
  { value: 'Birthday', label: 'Ulang Tahun', color: '#DB2777' },
];

const FALLBACK_PALETTE = [
  '#0F5C56', '#D97706', '#4F46E5', '#0284C7',
  '#DC2626', '#059669', '#7C3AED', '#EA580C',
  '#DB2777', '#0891B2', '#65A30D', '#475569'
];

export function resolveCategoryColor(category, categoryColorMap = {}) {
  const key = String(category || 'Other').trim();
  if (categoryColorMap[key]) return categoryColorMap[key];

  const found = DEFAULT_CALENDAR_CATEGORIES.find(
    (c) => c.value.toLowerCase() === key.toLowerCase() || c.label.toLowerCase() === key.toLowerCase()
  );
  if (found) return found.color;

  // Deterministic color hash for any new custom category
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_PALETTE[hash % FALLBACK_PALETTE.length];
}

function getAuthToken() {
  if (typeof window === 'undefined') return null;
  return (
    sessionStorage.getItem('garda_jwt_token') ||
    localStorage.getItem('garda_jwt_token') ||
    null
  );
}

async function sysOptRequest(path, { method = 'GET', body = null } = {}) {
  const token = getAuthToken();
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${PG_API_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const json = await res.json().catch(() => null);
  if (!res.ok || !json || json.ok === false) {
    throw new Error(json?.error || `HTTP ${res.status}`);
  }
  return json;
}

export const systemOptionsApi = {
  getOptions({ group = null, includeInactive = false } = {}) {
    const qs = new URLSearchParams();
    if (group) qs.set('group', group);
    if (includeInactive) qs.set('includeInactive', 'true');
    const q = qs.toString() ? `?${qs.toString()}` : '';
    return sysOptRequest(`/system-options${q}`, { method: 'GET' });
  },
  saveOption(payload) {
    return sysOptRequest('/system-options', { method: 'POST', body: payload });
  },
  deleteOption(id) {
    return sysOptRequest(`/system-options/${id}`, { method: 'DELETE' });
  },
};
