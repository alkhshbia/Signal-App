// Prepares an EMPTY, THROWAWAY DHIS2 on localhost for run.mjs: org units, the earlier (1.3.0) program with one synthetic
// signal, this app, a mailbox and three users. Never point it at a real server.
// Usage: node test/e2e/seed.mjs <app.zip> <metadata-of-1.3.0.json> <mail host as the DHIS2 container sees it>
import fs from 'node:fs';
import { OLD } from '../../src/old-ids.js';
const [zip, oldMd, mailHost] = process.argv.slice(2);
export const BASE = 'http://localhost:8080';
const auth = 'Basic ' + Buffer.from('admin:district').toString('base64');
const api = async (method, path, body, type = 'application/json') => { const r = await fetch(BASE + '/api' + path, { method, headers: { Authorization: auth, ...(type && body ? { 'Content-Type': type } : {}) }, body: body && type === 'application/json' ? JSON.stringify(body) : body }); const text = await r.text(); if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${text.slice(0, 600)}`); try { return JSON.parse(text); } catch { return text; } };

const ous = [{ id: 'OuCountry01', name: 'Testland', level: 1 }, { id: 'OuRegionAA1', name: 'Region A', parent: 'OuCountry01' }, { id: 'OuRegionBB1', name: 'Region B', parent: 'OuCountry01' }];
await api('POST', '/metadata', { organisationUnits: ous.map(o => ({ id: o.id, name: o.name, shortName: o.name, openingDate: '2020-01-01', ...(o.parent ? { parent: { id: o.parent } } : {}) })) });
const admin = await api('GET', '/me?fields=id'); await api('PATCH', `/users/${admin.id}`, [{ op: 'add', path: '/organisationUnits', value: [{ id: 'OuCountry01' }] }, { op: 'add', path: '/teiSearchOrganisationUnits', value: [{ id: 'OuCountry01' }] }], 'application/json-patch+json').catch(async () => api('PATCH', `/users/${admin.id}`, JSON.stringify([{ op: 'add', path: '/organisationUnits', value: [{ id: 'OuCountry01' }] }]), 'application/json-patch+json'));
await api('POST', '/metadata?importStrategy=CREATE_AND_UPDATE', JSON.parse(fs.readFileSync(oldMd)));
await api('PATCH', `/programs/${OLD.program}`, JSON.stringify([{ op: 'add', path: '/organisationUnits', value: ous.map(o => ({ id: o.id })) }]), 'application/json-patch+json');
const day = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10); const t = (n) => day(n) + 'T08:00:00.000';
const A = (o) => Object.entries(o).map(([k, value]) => ({ attribute: OLD.attributes[k], value }));
const E = (stage, n, v) => ({ program: OLD.program, programStage: OLD.stages[stage], orgUnit: 'OuRegionAA1', occurredAt: t(n), status: 'COMPLETED', dataValues: Object.entries(v).map(([k, value]) => ({ dataElement: OLD.des[k], value })) });
const old = (await api('GET', `/programs/${OLD.program}?fields=trackedEntityType`)).trackedEntityType.id;
const te = (id, key, events) => ({ trackedEntity: id, trackedEntityType: old, orgUnit: 'OuRegionAA1', enrollments: [{ program: OLD.program, orgUnit: 'OuRegionAA1', status: 'ACTIVE', enrolledAt: t(20), occurredAt: t(20), attributes: A({ key, title: 'Synthetic earlier signal', stage: 'EARLY_ACTION', hazard: 'BIO_AWD', hazardGroup: 'BIOLOGICAL', owner: 'lead', decision: 'EARLY_ACTION', risk: 'HIGH', onset: day(21), detectedAt: t(20), notifiedAt: t(19), verifiedAt: t(19), cases: '9' }), events }] });
await api('POST', '/tracker?async=false', { trackedEntities: [te('OldSignal01', 'SIG-TE-OLD-1', [E('intake', 20, { report: 'Synthetic report', cases: '4' }), E('risk', 18, { raTool: 'QIRA', raDecided: 'HIGH', raDecision: 'EARLY_ACTION' }), E('action', 17, { actType: 'IPC', actDescription: 'Synthetic IPC visit', actStatus: 'COMPLETED', actCompleted: day(16), actMandatory: 'true' }), E('action', 17, { actType: 'OTHER', actDescription: 'Synthetic other', actStatus: 'PLANNED', actMandatory: 'true' }), E('s717', 16, { era4Status: 'DONE', era4Date: day(16) }), E('log', 16, { logAction: 'ERA_AUTO', logReason: `ERA4 Case management & IPC = ${day(16)} (Infection prevention and control)`, logUser: 'lead' })]), te('OldSignal02', 'SIG-TE-OLD-2', [E('intake', 20, { report: 'Second synthetic report' })])],
  relationships: [{ relationshipType: OLD.relationshipTypes.relatedTo, from: { trackedEntity: { trackedEntity: 'OldSignal01' } }, to: { trackedEntity: { trackedEntity: 'OldSignal02' } } }] });
const form = new FormData(); form.append('file', new Blob([fs.readFileSync(zip)]), 'Signal-management.zip'); await api('POST', '/apps', form, null);
for (const [k, v] of Object.entries({ keyEmailHostName: mailHost, keyEmailPort: '2525', keyEmailTls: 'false', keyEmailUsername: 'e2e', keyEmailSender: 'dhis2@example.org' })) await api('POST', `/systemSettings/${k}?value=${encodeURIComponent(v)}`);
const role = (id, name, more) => ({ id, name, authorities: ['M_Signal-management', 'M_Signalmanagement', 'M_signal-management', ...more] });
await api('POST', '/metadata', { userRoles: [role('RoleBasic01', 'E2E basic', []), role('RoleLead001', 'E2E lead', ['F_SEND_EMAIL', 'F_USER_VIEW'])] });
for (const [username, r, ou] of [['lead', 'RoleLead001', 'OuCountry01'], ['triage', 'RoleBasic01', 'OuRegionAA1'], ['viewer', 'RoleBasic01', 'OuRegionAA1'], ['outsider', 'RoleBasic01', 'OuRegionBB1']])
  await api('POST', '/users', { username, password: 'Synthetic-123', firstName: username, surname: 'E2E', email: `${username}@example.org`, userRoles: [{ id: r }], organisationUnits: [{ id: ou }], dataViewOrganisationUnits: [{ id: ou }], teiSearchOrganisationUnits: [{ id: ou }] });
console.log('seeded', (await api('GET', '/apps')).map?.(a => `${a.name} ${a.version} ${a.authorities || ''}`).filter(x => /ignal/.test(x)));
