const PG_API_URL = import.meta.env.VITE_PG_API_URL || '/api';

const PWA_TOKEN_KEY = 'driver_bus_pwa_jwt';
const PWA_USER_KEY = 'driver_bus_pwa_user';

export function getBusAuthToken(preferPwa = false) {
  if (typeof window === 'undefined') return null;
  if (preferPwa) {
    return (
      localStorage.getItem(PWA_TOKEN_KEY) ||
      sessionStorage.getItem(PWA_TOKEN_KEY) ||
      sessionStorage.getItem('garda_jwt_token') ||
      localStorage.getItem('garda_jwt_token')
    );
  }
  return (
    sessionStorage.getItem('garda_jwt_token') ||
    localStorage.getItem('garda_jwt_token') ||
    localStorage.getItem(PWA_TOKEN_KEY) ||
    sessionStorage.getItem(PWA_TOKEN_KEY)
  );
}

export function savePwaSession(token, user) {
  localStorage.setItem(PWA_TOKEN_KEY, token);
  sessionStorage.setItem(PWA_TOKEN_KEY, token);
  localStorage.setItem(PWA_USER_KEY, JSON.stringify(user));
  sessionStorage.setItem(PWA_USER_KEY, JSON.stringify(user));
}

export function clearPwaSession() {
  localStorage.removeItem(PWA_TOKEN_KEY);
  sessionStorage.removeItem(PWA_TOKEN_KEY);
  localStorage.removeItem(PWA_USER_KEY);
  sessionStorage.removeItem(PWA_USER_KEY);
}

export function getPwaUser() {
  try {
    const raw = localStorage.getItem(PWA_USER_KEY) || sessionStorage.getItem(PWA_USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

async function busRequest(path, { method = 'GET', body = null, preferPwa = false } = {}) {
  const token = getBusAuthToken(preferPwa);
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${PG_API_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const json = await res.json().catch(() => null);
  if (!res.ok || !json || json.ok === false) {
    const err = new Error(json?.error || json?.message || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return json;
}

export const busApi = {
  loginDriverPwa(nik, password) {
    return busRequest('/bus/auth/login', { method: 'POST', body: { nik, password }, preferPwa: true });
  },
  getBootstrap({ vendor = 'ALL', includeArchived = false, preferPwa = false } = {}) {
    const qs = new URLSearchParams();
    if (vendor && vendor !== 'ALL') qs.set('vendor', vendor);
    if (includeArchived) qs.set('includeArchived', 'true');
    const queryStr = qs.toString() ? `?${qs.toString()}` : '';
    return busRequest(`/bus/bootstrap${queryStr}`, { method: 'GET', preferPwa });
  },
  saveVendor(payload) {
    return busRequest('/bus/vendors', { method: 'POST', body: payload });
  },
  saveAccount(payload) {
    return busRequest('/bus/accounts', { method: 'POST', body: payload });
  },
  deleteAccount(id) {
    return busRequest(`/bus/accounts/${id}`, { method: 'DELETE' });
  },
  saveLocation(payload) {
    return busRequest('/bus/locations', { method: 'POST', body: payload });
  },
  deleteLocation(id) {
    return busRequest(`/bus/locations/${id}`, { method: 'DELETE' });
  },
  saveUnit(payload) {
    return busRequest('/bus/units', { method: 'POST', body: payload });
  },
  deleteUnit(id) {
    return busRequest(`/bus/units/${id}`, { method: 'DELETE' });
  },
  assignDriverUnit(payload) {
    return busRequest('/bus/assignments', { method: 'POST', body: payload });
  },
  removeDriverUnit(id) {
    return busRequest(`/bus/assignments/${id}`, { method: 'DELETE' });
  },
  saveSession(payload) {
    return busRequest('/bus/sessions', { method: 'POST', body: payload });
  },
  deleteSession(id) {
    return busRequest(`/bus/sessions/${id}`, { method: 'DELETE' });
  },
  clockIn(payload, preferPwa = true) {
    return busRequest('/bus/trips/clock-in', { method: 'POST', body: payload, preferPwa });
  },
  clockOut(tripId, payload, preferPwa = true) {
    return busRequest(`/bus/trips/${tripId}/clock-out`, { method: 'POST', body: payload, preferPwa });
  },
  submitFuel(payload, preferPwa = true) {
    return busRequest('/bus/fuel', { method: 'POST', body: payload, preferPwa });
  },
  reviseTrip(tripId, payload, preferPwa = true) {
    return busRequest(`/bus/trips/${tripId}/revise`, { method: 'PUT', body: payload, preferPwa });
  },
  reviseFuel(fuelId, payload, preferPwa = true) {
    return busRequest(`/bus/fuel/${fuelId}/revise`, { method: 'PUT', body: payload, preferPwa });
  },
  approveItem(payload) {
    return busRequest('/bus/approvals/item', { method: 'POST', body: payload });
  },
  approveDailyUnit(payload) {
    return busRequest('/bus/approvals/daily', { method: 'POST', body: payload });
  },
  resolveSuspicious(payload) {
    return busRequest('/bus/suspicious/resolve', { method: 'POST', body: payload });
  },
  updateRetention(payload) {
    return busRequest('/bus/retention', { method: 'PUT', body: payload });
  },
  executeRetention(payload) {
    return busRequest('/bus/retention/execute', { method: 'POST', body: payload });
  }
};

/**
 * Hitung jarak Haversine di sisi Client (dalam meter)
 */
export function haversineDistanceMeters(lat1, lng1, lat2, lng2) {
  const nLat1 = Number(lat1);
  const nLng1 = Number(lng1);
  const nLat2 = Number(lat2);
  const nLng2 = Number(lng2);
  if (![nLat1, nLng1, nLat2, nLng2].every(Number.isFinite)) return null;

  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(nLat2 - nLat1);
  const dLng = toRad(nLng2 - nLng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(nLat1)) * Math.cos(toRad(nLat2)) *
    Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

/**
 * Kompres foto kamera menjadi JPEG base64 ringan (< 400KB) agar hemat kuota & bisa disimpan di draft offline
 */
export function compressImageFileToBase64(file, maxWidth = 1280, quality = 0.78) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error('File tidak ditemukan'));
    if (file.type === 'application/pdf') {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = (err) => reject(err);
      reader.readAsDataURL(file);
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;
        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        const compressedDataUrl = canvas.toDataURL('image/jpeg', quality);
        resolve(compressedDataUrl);
      };
      img.onerror = (err) => reject(err);
      img.src = event.target.result;
    };
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(file);
  });
}
