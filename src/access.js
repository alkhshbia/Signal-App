// Server-side access rules. Everything the app restricts is also restricted by DHIS2 sharing, so a user
// calling the DHIS2 API directly gets no more than the app shows them.
//  - Data store entries (signal-app namespace): each key has its own sharing.
//  - Routes (AI and open sources): only the groups that run enrichment can use them; only configuration
//    admins can change them.
//  - Personal and confidential content: kept in the "Restricted details" stage (see restricted.js).
import { get, post, dsGet, NS } from './api.js';
import { IDS } from './ids.js';

const G = IDS.userGroups;
const acc = (map) => Object.entries(map).map(([k, access]) => ({ id: G[k], access }));

// key -> { public, groups } (metadata access positions: r = read, w = write)
export const DATASTORE_RULES = {
  'config':         { public: 'r-------', groups: { admins: 'rw------' } },
  'config-history': { public: '--------', groups: { admins: 'rw------' } },
  'contacts':       { public: '--------', groups: { triage: 'rw------', assessors: 'rw------', managers: 'rw------', admins: 'rw------' } },
  'notify-state':   { public: '--------', groups: { triage: 'rw------', assessors: 'rw------', managers: 'rw------', admins: 'rw------' } },
  'ibs-state':      { public: 'r-------', groups: { managers: 'rw------', admins: 'rw------' } },
  'eios-state':     { public: 'r-------', groups: { admins: 'rw------', managers: 'rw------' }, connectorUser: true }
};

// Sharing object for routes (used when a route is created or updated).
export function routeSharing() {
  const userGroups = {};
  for (const [k, access] of Object.entries({ triage: 'r-------', assessors: 'r-------', managers: 'r-------', admins: 'rw------' })) userGroups[G[k]] = { id: G[k], access };
  return { public: '--------', external: false, users: {}, userGroups };
}

async function setSharing(type, id, publicAccess, userGroupAccesses, userAccesses = []) {
  await post(`/sharing?type=${type}&id=${id}`, { object: { publicAccess, externalAccess: false, userGroupAccesses, userAccesses } });
}

async function keyMeta(key) {
  try { return await get(`/dataStore/${NS}/${key}/metaData`); } catch (e) { if (e.status === 404) return null; throw e; }
}

// Closes one key before anything private is written to it: created empty if needed, then shared by its rule.
export async function protectKey(key) {
  let meta = await keyMeta(key);
  if (!meta) { await post(`/dataStore/${NS}/${key}`, {}); meta = await keyMeta(key); }
  await setSharing('dataStore', meta.id, DATASTORE_RULES[key].public, acc(DATASTORE_RULES[key].groups));
}

// Applies the data store and route sharing. Creates missing keys first so that they never start public.
export async function applyAccessRules(log = () => {}) {
  for (const [key, rule] of Object.entries(DATASTORE_RULES)) {
    let meta = await keyMeta(key);
    if (!meta) { await post(`/dataStore/${NS}/${key}`, {}); meta = await keyMeta(key); }
    const users = [];
    if (rule.connectorUser) {
      const st = await dsGet(key, {}).catch(() => ({}));
      const uname = st && st.connector && st.connector.user;
      if (uname) {
        const u = await get(`/users?filter=username:eq:${encodeURIComponent(uname)}&fields=id&paging=false`).catch(() => ({ users: [] }));
        if (u.users && u.users[0]) users.push({ id: u.users[0].id, access: 'rw------' });
      }
    }
    await setSharing('dataStore', meta.id, rule.public, acc(rule.groups), users);
    log(`Data store ${key}: public ${rule.public}, ${Object.keys(rule.groups).join(', ')}${users.length ? ', connector user' : ''}`);
  }
  const routes = (await get('/routes?fields=id,code&paging=false').catch(() => ({ routes: [] }))).routes || [];
  const sh = routeSharing();
  for (const r of routes.filter(r => /^sga-/.test(r.code || ''))) {
    await setSharing('route', r.id, sh.public, Object.values(sh.userGroups));
    log(`Route ${r.code}: enrichment groups can run it, admins can change it`);
  }
}

// What is (not yet) enforced on this server, for the readiness check.
export async function accessStatus() {
  const out = { datastore: true, restrictedStage: true };
  try {
    for (const [key, rule] of Object.entries(DATASTORE_RULES)) {
      const meta = await keyMeta(key);
      if (!meta) { if (key === 'config') out.datastore = false; continue; }
      const pub = (meta.sharing && meta.sharing.public) || '';
      if (pub[1] === 'w' || (rule.public === '--------' && pub[0] === 'r')) out.datastore = false;
    }
  } catch { out.datastore = null; }
  try { await get(`/programStages/${IDS.stages.restricted}?fields=id`); } catch { out.restrictedStage = false; }
  return out;
}
