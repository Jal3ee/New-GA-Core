const PG_API_URL = import.meta.env.VITE_PG_API_URL || '/api';

export const PERSONAL_OWNER_NIK = '0262210037';

export function isExclusiveOwnerUser(user) {
  if (!user || !user.nik) return false;
  const clean = String(user.nik).trim();
  const stripped = clean.replace(/^0+/, '');
  return clean === PERSONAL_OWNER_NIK || stripped === '262210037';
}

function getAuthToken() {
  if (typeof window === 'undefined') return null;
  return (
    sessionStorage.getItem('garda_jwt_token') ||
    localStorage.getItem('garda_jwt_token') ||
    null
  );
}

async function pwRequest(path, { method = 'GET', body = null } = {}) {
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
    const err = new Error(json?.message || json?.error || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return json;
}

export const personalWorkspaceApi = {
  getBootstrap() {
    return pwRequest('/personal-workspace/bootstrap', { method: 'GET' });
  },
  saveTask(payload) {
    return pwRequest('/personal-workspace/tasks', { method: 'POST', body: payload });
  },
  completeTask(id, payload = {}) {
    return pwRequest(`/personal-workspace/tasks/${id}/complete`, { method: 'POST', body: payload });
  },
  quickPatchTask(id, payload = {}) {
    return pwRequest(`/personal-workspace/tasks/${id}/quick`, { method: 'PATCH', body: payload });
  },
  deleteTask(id) {
    return pwRequest(`/personal-workspace/tasks/${id}`, { method: 'DELETE' });
  },
  saveJournal(payload) {
    return pwRequest('/personal-workspace/journals', { method: 'POST', body: payload });
  },
  deleteJournal(id) {
    return pwRequest(`/personal-workspace/journals/${id}`, { method: 'DELETE' });
  },
  getExportRange(startDate, endDate) {
    const qs = new URLSearchParams({ startDate, endDate });
    return pwRequest(`/personal-workspace/export-range?${qs.toString()}`, { method: 'GET' });
  },
  saveNotes(payload) {
    return pwRequest('/personal-workspace/notes', { method: 'PUT', body: payload });
  },
};

export function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(file);
  });
}
