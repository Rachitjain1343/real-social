// Small wrapper around fetch that adds the login token and refreshes it when it expires.

const BASE = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '') + '/api';
const KEY = 'rs-tokens';

function store() {
  try { return localStorage.getItem(KEY) ? localStorage : sessionStorage; } catch { return null; }
}
export function getTokens() {
  try { return JSON.parse(store()?.getItem(KEY) || 'null'); } catch { return null; }
}
export function setTokens(tokens, keep = true) {
  try {
    localStorage.removeItem(KEY); sessionStorage.removeItem(KEY);
    if (tokens) (keep ? localStorage : sessionStorage).setItem(KEY, JSON.stringify(tokens));
  } catch { /* private mode: stay logged in for this tab only */ }
}

export class ApiError extends Error {
  constructor(status, data) {
    super(firstError(data) || `Request failed (${status})`);
    this.status = status;
    this.data = data;
  }
}

// Turns DRF's {"field": ["message"]} into one readable sentence.
export function firstError(data) {
  if (!data) return '';
  if (typeof data === 'string') return data;
  if (data.detail) return String(data.detail);
  for (const v of Object.values(data)) {
    if (Array.isArray(v) && v.length) return String(v[0]);
    if (typeof v === 'string') return v;
  }
  return '';
}

let refreshing = null;
async function refreshAccess() {
  const t = getTokens();
  if (!t?.refresh) return false;
  refreshing ||= fetch(`${BASE}/auth/refresh/`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh: t.refresh }),
  }).then(async r => {
    if (!r.ok) return false;
    const d = await r.json();
    setTokens({ access: d.access, refresh: d.refresh || t.refresh }, store() === localStorage);
    return true;
  }).catch(() => false).finally(() => { refreshing = null; });
  return refreshing;
}

export let onLoggedOut = () => {};
export const setOnLoggedOut = fn => { onLoggedOut = fn; };

export async function api(path, { method = 'GET', body, form, auth = true, retry = true } = {}) {
  const headers = {};
  const t = getTokens();
  if (auth && t?.access) headers.Authorization = `Bearer ${t.access}`;
  let payload;
  if (form) payload = form; // FormData: the browser sets the multipart header itself
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }

  let res;
  try {
    res = await fetch(`${BASE}${path}`, { method, headers, body: payload });
  } catch {
    throw new ApiError(0, { detail: 'Cannot reach the server. Check your connection, or that the API is running.' });
  }
  if (res.status === 401 && auth && retry && t?.refresh) {
    if (await refreshAccess()) return api(path, { method, body, form, auth, retry: false });
    setTokens(null);
    onLoggedOut();
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 429) throw new ApiError(429, { detail: 'Too many tries. Wait a minute and try again.' });
    throw new ApiError(res.status, data);
  }
  return data;
}
