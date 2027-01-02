// A small in-memory DHIS2 for the rules: tracker import and read, the data store, users, email and messages.
// Synthetic data only.
globalThis.window = { location: { href: 'https://dhis2.test/api/apps/Signal-management/index.html', origin: 'https://dhis2.test' } };
globalThis.location = { host: 'dhis2.test', href: window.location.href };
globalThis.document = { documentElement: {} };

const { IDS } = await import('../src/ids.js');
const { S, loadSignal, loadSession } = await import('../src/store.js');
const { loadConfig, cfg } = await import('../src/config.js');

export const server = { store: new Map(), te: new Map(), events: new Map(), users: [], mails: [], messages: [], failMail: false, denyUsers: false, deny: '', shared: [], imports: 0, attrs: {} };
const reply = (status, body) => ({ ok: status < 400, status, statusText: '', text: async () => JSON.stringify(body ?? null), json: async () => body });

globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
  const u = new URL(url); const path = u.pathname.replace('/api', ''); const q = u.searchParams;
  if (path.startsWith('/dataStore/')) {
    if (path.endsWith('/metaData')) return server.store.has(path.split('/').slice(2, 4).join('/')) ? reply(200, { id: path.split('/')[3] }) : reply(404, {});
    const key = path.split('/').slice(2).join('/'); if (server.deny && key.endsWith(server.deny)) return reply(403, {}); const has = server.store.has(key);
    if (method === 'GET') return has ? reply(200, JSON.parse(server.store.get(key))) : reply(404, {});
    if (method === 'POST') { if (has) return reply(409, {}); server.store.set(key, body); return reply(201, {}); }
    if (method === 'PUT') { if (!has) return reply(404, {}); server.store.set(key, body); return reply(200, {}); }
    server.store.delete(key); return reply(200, {});
  }
  if (path === '/sharing') { server.shared.push(q.get('id')); return reply(200, {}); }
  if (path === '/me') return reply(200, server.me);
  if (path.startsWith('/programs/')) return reply(200, {});
  if (path === '/users') {
    if (server.denyUsers) return reply(403, { message: 'denied' });
    const name = /username:eq:(.*)/.exec(q.get('filter') || ''); return reply(200, { users: server.users.filter(x => !name || x.username === name[1]) });
  }
  if (path.startsWith('/userLookup/')) { const x = server.users.find(y => y.username === path.split('/')[2]); return x ? reply(200, { id: x.id, username: x.username }) : reply(404, {}); }
  if (path.startsWith('/userGroups/')) return reply(200, { users: server.users.filter(x => x.username === 'manager') });
  if (path === '/email/notification') { if (server.failMail) return reply(500, { message: 'smtp down' }); server.mails.push({ to: body.getAll('recipients'), subject: body.get('subject'), message: body.get('message') }); return reply(200, {}); }
  if (path === '/messageConversations') { const m = JSON.parse(body); server.messages.push({ to: m.users.map(x => x.id), subject: m.subject, text: m.text }); return reply(201, {}); }
  if (path === '/tracker' && method === 'POST') {
    const p = JSON.parse(body); server.imports++;
    for (const en of p.enrollments || []) for (const a of en.attributes) server.attrs[a.attribute] = a.value;
    for (const e of p.events || []) {
      const old = server.events.get(e.event) || { ...e, dataValues: [], createdAt: new Date().toISOString().slice(0, 23), updatedAt: new Date().toISOString().slice(0, 23) };
      const v = new Map(old.dataValues.map(d => [d.dataElement, d.value]));
      for (const d of e.dataValues) { if (d.value === '') v.delete(d.dataElement); else v.set(d.dataElement, d.value); }
      server.events.set(e.event, { ...old, dataValues: [...v].map(([dataElement, value]) => ({ dataElement, value })) });
    }
    return reply(200, { status: 'OK' });
  }
  if (path.startsWith('/tracker/trackedEntities/')) return reply(200, { trackedEntity: 'SignalAAAA1', orgUnit: 'OrgUnitAAA1', attributes: Object.entries(server.attrs).map(([attribute, value]) => ({ attribute, value })), enrollments: [{ enrollment: 'EnrolAAAAA1', program: IDS.program, orgUnit: 'OrgUnitAAA1', status: 'ACTIVE', enrolledAt: '2027-01-01T00:00:00.000', events: [...server.events.values()] }] });
  if (path === '/tracker/events') { const [de, op, val] = (q.get('filter') || '').split(':'); return reply(200, { events: [...server.events.values()].filter(e => e.programStage === q.get('programStage') && (!de || e.dataValues.some(d => d.dataElement === de && (op === 'in' ? val.split(';').includes(d.value) : d.value === val)))) }); }
  throw new Error('not faked: ' + method + ' ' + path);
};

export async function as(username, ...groups) {
  server.me = { id: 'id-' + username, username, displayName: username, authorities: ['F_SEND_EMAIL'], userGroups: groups.map(g => ({ id: IDS.userGroups[g], name: g })), organisationUnits: [] };
  await loadSession();
}
export async function reset(attrs = {}) {
  Object.assign(server, { mails: [], messages: [], failMail: false, denyUsers: false, deny: '', shared: [], imports: 0, attrs: {} }); server.store.clear(); server.events.clear(); S.signals = [];
  server.users = ['manager', 'assessor', 'triage', 'nomail'].map(x => ({ id: 'id-' + x, username: x, displayName: x, email: x === 'nomail' ? '' : x + '@example.org' }));
  for (const [k, v] of Object.entries({ key: 'SIG-XX-1', title: 'Secret title', stage: 'EARLY_ACTION', owner: 'manager', ...attrs })) server.attrs[IDS.attributes[k]] = v;
  await loadConfig(); cfg().defaultLang = 'en'; await as('manager', 'managers');
  return loadSignal('SignalAAAA1');
}
export const fresh = () => loadSignal('SignalAAAA1');
export { IDS, S, cfg };
