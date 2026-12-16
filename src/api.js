// DHIS2 API helpers. The app is served from <context>/api/apps/<name>/, so the context path is derived from the URL.
export const CONTEXT = (() => {
  const href = window.location.href;
  const i = href.indexOf('/api/apps/');
  if (i > -1) return href.slice(0, i);
  const j = href.indexOf('/apps/');
  return j > -1 ? href.slice(0, j) : window.location.origin;
})();
export const API = CONTEXT + '/api';
export const APP_URL = window.location.href.split('#')[0]; // links to signals: <APP_URL>#/signal/<id>

export class ApiError extends Error {
  constructor(message, status, body) { super(message); this.status = status; this.body = body; }
}

async function request(method, path, body, opts = {}) {
  const url = path.startsWith('http') ? path : API + path;
  const headers = { Accept: 'application/json' };
  let payload = body;
  if (body !== undefined && !(body instanceof FormData) && typeof body !== 'string') { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  if (typeof body === 'string' && opts.contentType) headers['Content-Type'] = opts.contentType;
  let res;
  try {
    res = await fetch(url, { method, headers, body: payload, credentials: 'include' });
  } catch (e) {
    throw new ApiError('Network error: the server could not be reached. Your input is kept; try again.', 0);
  }
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const msg = (data && (data.message || data.description)) || res.statusText || 'Request failed';
    throw new ApiError(msg, res.status, data);
  }
  return data;
}

export const get = (p) => request('GET', p);
export const post = (p, b, o) => request('POST', p, b, o);
export const put = (p, b, o) => request('PUT', p, b, o);
export const del = (p) => request('DELETE', p);

// ---- DataStore ----
export const NS = 'signal-mgmt';
export async function dsGet(key, fallback = null) {
  try { return await get(`/dataStore/${NS}/${key}`); } catch (e) { if (e.status === 404) return fallback; throw e; }
}
export async function dsSet(key, value) {
  try { return await put(`/dataStore/${NS}/${key}`, value); } catch (e) { if (e.status === 404) return post(`/dataStore/${NS}/${key}`, value); throw e; }
}

// ---- Tracker ----
export async function trackerImport(payload, { strategy = 'CREATE_AND_UPDATE' } = {}) {
  const res = await post(`/tracker?async=false&importStrategy=${strategy}&atomicMode=ALL`, payload).catch(e => { if (e.body && e.body.validationReport) return e.body; throw e; });
  if (res && res.status === 'ERROR') {
    const errs = (res.validationReport && res.validationReport.errorReports) || [];
    throw new ApiError(errs.map(e => e.message).join(' | ') || 'Import failed', 409, res);
  }
  return res;
}

export function newUid() {
  const L = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ', A = L + '0123456789';
  const r = crypto.getRandomValues(new Uint8Array(11));
  let s = L[r[0] % 52];
  for (let i = 1; i < 11; i++) s += A[r[i] % 62];
  return s;
}

export function isoNow() { return new Date().toISOString().slice(0, 19); }
