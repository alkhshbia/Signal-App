#!/usr/bin/env node
// EIOS -> DHIS2 Signal Management connector.
// Run it every minute from cron or a systemd timer on the HISP server. It reads its settings (interval, community,
// environment, org unit…) from the DHIS2 dataStore, so changes made in the app (Configuration > EIOS) apply at
// the next tick: it only imports when the configured interval has passed or someone pressed "Sync now".
//
// Duplicates: every imported signal stores "EIOS-<articleId>" in the External ID attribute, which is UNIQUE in
// DHIS2. The connector skips articles already present, and DHIS2 itself rejects a second copy even if two runs overlap.
//
// Requires Node.js 18+ (built-in fetch). No npm packages.
// Usage: node eios-connector.mjs            (normal tick: runs only if due)
//        node eios-connector.mjs --force    (run now, ignoring the interval)
//        node eios-connector.mjs --dry-run  (fetch and plan, write nothing to DHIS2 tracker)
//        node eios-connector.mjs --check    (test DHIS2 + EIOS credentials only)
import { readFileSync, existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EIOS_ENV, ENTRA_TOKEN_URL, DEFAULT_EIOS, extIdOf, fetchPinned, planImport, buildSignalPayload, existingQuery, isDue } from './lib/eios-core.js';
import { IDS } from './lib/ids.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ARGS = new Set(process.argv.slice(2));
const NS = 'signal-mgmt';
const VERSION = '1.2.0';

// ---- env (.env next to the script, then process env wins) ----
function loadEnv() {
  const f = process.env.EIOS_ENV_FILE || join(HERE, '.env');
  if (existsSync(f)) {
    for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/); if (!m || line.trim().startsWith('#')) continue;
      let v = m[2]; if (/^(['"]).*\1$/.test(v)) v = v.slice(1, -1);
      if (process.env[m[1]] === undefined) process.env[m[1]] = v;
    }
  }
  const e = process.env;
  const need = ['DHIS2_URL', 'DHIS2_PAT', 'EIOS_CLIENT_ID', 'EIOS_CLIENT_SECRET'];
  const missing = need.filter(k => !e[k]);
  if ((e.EIOS_AUTH || 'entra') === 'entra') for (const k of ['EIOS_TENANT_ID', 'EIOS_SCOPE']) if (!e[k]) missing.push(k);
  if (missing.length) { log('error', `Missing settings: ${missing.join(', ')} (see .env.example)`); process.exit(2); }
  return { dhis2: e.DHIS2_URL.replace(/\/+$/, ''), pat: e.DHIS2_PAT, auth: e.EIOS_AUTH || 'entra', tenant: e.EIOS_TENANT_ID, clientId: e.EIOS_CLIENT_ID,
    secret: e.EIOS_CLIENT_SECRET, scope: e.EIOS_SCOPE || '', envOverride: e.EIOS_ENVIRONMENT || '', baseOverride: e.EIOS_BASE_URL || '', tokenUrlOverride: e.EIOS_TOKEN_URL || '', timeoutMs: Number(e.HTTP_TIMEOUT_MS) || 30000 };
}
function log(level, msg) { const line = `${new Date().toISOString()} [${level}] ${msg}`; (level === 'error' ? console.error : console.log)(line); }
const rand = (n) => new Uint8Array(randomBytes(n));

async function http(url, opts = {}, timeoutMs = 30000) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { ...opts, signal: ctl.signal });
    const text = await r.text(); let body = null; try { body = text ? JSON.parse(text) : null; } catch { body = text; }
    if (!r.ok) { const err = new Error(`${opts.method || 'GET'} ${url.replace(/\?.*/, '')} → HTTP ${r.status}${body && (body.message || body.error_description || body.title) ? ': ' + (body.message || body.error_description || body.title) : ''}`); err.status = r.status; err.body = body; throw err; }
    return body;
  } finally { clearTimeout(t); }
}

// ---- DHIS2 ----
function dhis2(E) {
  const h = { Authorization: `ApiToken ${E.pat}`, Accept: 'application/json' };
  const api = (p) => `${E.dhis2}/api${p}`;
  return {
    get: (p) => http(api(p), { headers: h }, E.timeoutMs),
    post: (p, b) => http(api(p), { method: 'POST', headers: { ...h, 'Content-Type': 'application/json' }, body: JSON.stringify(b) }, E.timeoutMs),
    put: (p, b) => http(api(p), { method: 'PUT', headers: { ...h, 'Content-Type': 'application/json' }, body: JSON.stringify(b) }, E.timeoutMs),
    async dsGet(key, fb = null) { try { return await this.get(`/dataStore/${NS}/${key}`); } catch (e) { if (e.status === 404) return fb; throw e; } },
    async dsSet(key, v) { try { return await this.put(`/dataStore/${NS}/${key}`, v); } catch (e) { if (e.status === 404) return this.post(`/dataStore/${NS}/${key}`, v); throw e; } }
  };
}

// ---- EIOS token (Entra ID client credentials, or EIOS API client) ----
async function eiosToken(E, base) {
  const form = new URLSearchParams({ grant_type: 'client_credentials', client_id: E.clientId, client_secret: E.secret });
  if (E.scope) form.set('scope', E.scope);
  const url = E.tokenUrlOverride || (E.auth === 'entra' ? ENTRA_TOKEN_URL(E.tenant) : `${base}/api/oauth/token`);
  const r = await http(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: form.toString() }, E.timeoutMs);
  if (!r || !r.access_token) throw new Error('Token response had no access_token');
  return r.access_token;
}

async function existingExtIds(D, extIds) {
  const found = new Set();
  for (let i = 0; i < extIds.length; i += 50) {
    const chunk = extIds.slice(i, i + 50);
    const r = await D.get(existingQuery(IDS, chunk));
    for (const te of r.trackedEntities || r.instances || []) for (const a of te.attributes || []) if (a.attribute === IDS.attributes.extId) found.add(a.value);
  }
  return found;
}

async function main() {
  const E = loadEnv(); const D = dhis2(E);
  const me = await D.get('/me?fields=username,organisationUnits[id]');
  const config = (await D.dsGet('config', {})) || {};
  const conf = { ...DEFAULT_EIOS, ...(config.eios || {}), hazardKeywords: config.hazardKeywords || {} };
  const envName = E.envOverride || conf.env || 'sandbox';
  const base = E.baseOverride || EIOS_ENV[envName]; if (!base) throw new Error(`Unknown EIOS environment "${envName}"`);

  if (ARGS.has('--check')) {
    log('info', `DHIS2 OK as ${me.username}`);
    const tok = await eiosToken(E, base); log('info', `EIOS token OK (${envName})`);
    const p = await http(`${base}/api/v1/Items/pinned-to-boards?limit=1`, { headers: { Authorization: `Bearer ${tok}`, Accept: 'application/json' } }, E.timeoutMs);
    log('info', `EIOS pinned-to-boards OK: ${p && p.count !== undefined ? p.count + ' pinned articles visible' : 'reachable'}`);
    return;
  }

  let state = (await D.dsGet('eios-state', {})) || {};
  const force = ARGS.has('--force'), dry = ARGS.has('--dry-run');
  const due = force ? { due: true, why: 'forced' } : isDue(conf, state);
  if (!due.due) { if (ARGS.has('--verbose')) log('info', `Not due (${due.why})`); return; }
  if (state.lock && Date.parse(state.lock.until) > Date.now() && !force) { log('info', `Another run holds the lock until ${state.lock.until}`); return; }

  const started = Date.now();
  state = { ...state, lock: { by: `${me.username}@connector`, until: new Date(started + 9 * 60e3).toISOString() }, connector: { version: VERSION, lastSeenAt: new Date().toISOString(), user: me.username } };
  if (!dry) await D.dsSet('eios-state', state);

  const run = { at: new Date(started).toISOString(), why: due.why, env: envName, dryRun: dry, fetched: 0, created: 0, existing: 0, otherCommunity: 0, eiosDuplicates: 0, failed: 0, errors: [], createdKeys: [] };
  try {
    const orgUnit = conf.orgUnit || (await D.get('/organisationUnits?level=1&fields=id&paging=false')).organisationUnits[0].id;
    const tok = await eiosToken(E, base);
    const eget = (url) => http(url, { headers: { Authorization: `Bearer ${tok}`, Accept: 'application/json' } }, E.timeoutMs);
    const since = state.lastSuccessAt ? Date.parse(state.lastSuccessAt) - (Number(conf.overlapHours) || 24) * 3600e3 : started - (Number(conf.lookbackDays) || 7) * 864e5;
    const items = await fetchPinned(eget, base, { boardIds: conf.boardIds, since, until: started, max: Number(conf.maxPerRun) * 3 || 900 });
    run.fetched = items.length; run.since = new Date(since).toISOString();
    const existing = await existingExtIds(D, [...new Set(items.map(i => extIdOf(i.id)))]);
    const plan = planImport(items, conf, existing);
    Object.assign(run, { existing: plan.existing, otherCommunity: plan.otherCommunity, eiosDuplicates: plan.eiosDuplicates });
    const todo = plan.create.slice(0, Number(conf.maxPerRun) || 300);
    if (dry) { run.wouldCreate = todo.length; run.preview = todo.slice(0, 20).map(d => ({ extId: d.extId, title: d.title, hazard: d.hazard, pinnedAt: d.extPinnedAt })); }
    else {
      for (const draft of todo) {
        const { payload } = buildSignalPayload(draft, { IDS, rand, orgUnit, countryCode: config.countryCode, leadSector: config.leadSector, username: me.username });
        try {
          const r = await D.post('/tracker?async=false&importStrategy=CREATE&atomicMode=ALL', payload).catch(e => { if (e.body && e.body.validationReport) return e.body; throw e; });
          if (r && r.status === 'ERROR') {
            const errs = (r.validationReport && r.validationReport.errorReports) || [];
            if (errs.some(x => x.errorCode === 'E1064')) { run.existing++; continue; } // unique External ID: already imported by a parallel run
            throw new Error(errs.map(x => `${x.errorCode} ${x.message}`).join(' | ') || 'import failed');
          }
          run.created++; run.createdKeys.push(payload.trackedEntities[0].enrollments[0].attributes.find(a => a.attribute === IDS.attributes.key).value);
        } catch (e) { run.failed++; if (run.errors.length < 10) run.errors.push(`${draft.extId}: ${e.message}`); }
      }
    }
    log('info', `EIOS ${envName}: fetched ${run.fetched}, created ${run.created}, already imported ${run.existing}, other community ${run.otherCommunity}, EIOS duplicates ${run.eiosDuplicates}, failed ${run.failed}${dry ? ' (dry run, would create ' + run.wouldCreate + ')' : ''}`);
  } catch (e) {
    run.fatal = e.message; run.errors.push(e.message); log('error', e.message);
  }
  run.ms = Date.now() - started;
  if (dry) { console.log(JSON.stringify(run, null, 2)); return; }
  const fresh = (await D.dsGet('eios-state', {})) || {};
  const totals = fresh.totals || { created: 0, runs: 0 };
  const next = { ...fresh, lock: null, lastRunAt: run.at, connector: state.connector,
    lastSuccessAt: run.fatal ? fresh.lastSuccessAt || null : run.at, lastError: run.fatal || (run.errors[0] || null),
    totals: { created: totals.created + run.created, runs: totals.runs + 1 },
    runs: [run, ...(fresh.runs || [])].slice(0, 50) };
  if (fresh.requestedAt && fresh.requestedAt <= run.at) next.requestedAt = null;
  await D.dsSet('eios-state', next);
  if (run.fatal) process.exitCode = 1;
}

main().catch(e => { log('error', e.stack || e.message); process.exit(1); });
