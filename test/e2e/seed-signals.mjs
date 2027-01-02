// After Setup has installed the program: group memberships and one synthetic signal at early action.
import { IDS } from '../../src/ids.js';
const BASE = 'http://localhost:8080', auth = 'Basic ' + Buffer.from('admin:district').toString('base64');
export const api = async (method, path, body, type = 'application/json') => { const r = await fetch(BASE + '/api' + path, { method, headers: { Authorization: auth, 'Content-Type': type }, body: body && JSON.stringify(body) }); const x = await r.text(); if (!r.ok) throw new Error(`${method} ${path} ${r.status} ${x.slice(0, 700)}`); return x ? JSON.parse(x) : null; };
export const day = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
export async function members() {
  const { users } = await api('GET', '/users?fields=id,username&paging=false'); const id = Object.fromEntries(users.map(u => [u.username, u.id]));
  for (const [u, g] of [['lead', 'managers'], ['triage', 'triage'], ['outsider', 'triage'], ['viewer', 'viewers']]) await api('POST', `/userGroups/${IDS.userGroups[g]}/users/${id[u]}`);
}
export async function addSignal(id, key, notifiedDaysAgo = 3) {
  const n = notifiedDaysAgo; const at = (x) => day(x) + 'T08:00:00.000';
  const { trackedEntityType } = await api('GET', `/programs/${IDS.program}?fields=trackedEntityType`);
  const attrs = { key, title: 'Confidential synthetic title', stage: 'EARLY_ACTION', hazard: 'BIO_AWD', hazardGroup: 'BIOLOGICAL', owner: 'lead', decision: 'EARLY_ACTION', risk: 'HIGH', onset: day(n + 3), detectedAt: at(n + 1), notifiedAt: at(n), verifiedAt: at(n) };
  await api('POST', '/tracker?async=false', { trackedEntities: [{ trackedEntity: id, trackedEntityType: trackedEntityType.id, orgUnit: 'OuRegionAA1', enrollments: [{ program: IDS.program, orgUnit: 'OuRegionAA1', status: 'ACTIVE', enrolledAt: at(n), occurredAt: at(n), attributes: Object.entries(attrs).map(([k, value]) => ({ attribute: IDS.attributes[k], value })), events: [{ program: IDS.program, programStage: IDS.stages.intake, orgUnit: 'OuRegionAA1', occurredAt: at(n), status: 'COMPLETED', dataValues: [{ dataElement: IDS.des.report, value: 'Synthetic report' }] }] }] }] });
}
