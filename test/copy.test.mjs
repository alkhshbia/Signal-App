import { reset, IDS } from './fake-dhis2.mjs';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { OLD } from '../src/old-ids.js';
import { convertSignal } from '../src/copy-signals.js';
import fs from 'node:fs';

before(() => reset());
const ev = (stage, v, at, id = stage) => ({ event: id, programStage: OLD.stages[stage], occurredAt: at, dataValues: Object.entries(v).map(([k, value]) => ({ dataElement: OLD.des[k], value })) });
const te = { trackedEntity: 'old', orgUnit: 'ou', attributes: Object.entries({ key: 'SIG-1', cases: '9', onset: '2026-12-01', notifiedAt: '2026-12-02', responseDoneAt: '2026-12-05T12:00:00.000' }).map(([k, value]) => ({ attribute: OLD.attributes[k], value })),
  enrollments: [{ program: OLD.program, orgUnit: 'ou', enrolledAt: '2026-12-02', events: [
    ev('intake', { report: 'r', cases: '4' }, '2026-12-02T01:00:00.000'), ev('action', { actType: 'IPC', actMandatory: 'true', actStatus: 'COMPLETED' }, '2026-12-03T01:00:00.000', 'a1'), ev('action', { actType: 'OTHER', actStatus: 'PLANNED' }, '2026-12-03T01:00:00.000', 'a2'),
    ev('log', { logAction: 'ERA_AUTO', logReason: 'ERA4 Case management & IPC = 2026-12-05 (Infection prevention)', logUser: 'u' }, '2026-12-05T01:00:00.000', 'l1'), ev('log', { logAction: 'ERA_UPDATE', logReason: 'ERA1: NOT_DONE → DONE 2026-12-03' }, '2026-12-06T01:00:00.000', 'l2'),
    ev('s717', { era1Status: 'DONE', era1Date: '2026-12-03', era4Status: 'DONE', era4Date: '2026-12-05' }, '2026-12-03T01:00:00.000'), ev('bottleneck', { beDescription: 'b' }, '2026-12-06T01:00:00.000', 'b1'), ev('corrective', { caBottleneck: 'b1' }, '2026-12-06T01:00:00.000')] }] };
const values = (x, stage) => x.payload.trackedEntities[0].enrollments[0].events.filter(e => e.programStage === IDS.stages[stage]).map(e => ({ event: e.event, occurredAt: e.occurredAt, ...Object.fromEntries(e.dataValues.map(d => [Object.keys(IDS.des).find(k => IDS.des[k] === d.dataElement), d.value])) }));

test('a copied signal keeps its dates and history, links clear tasks, and flags dates set automatically', () => {
  const x = convertSignal(te, { now: '2027-01-02T00:00:00.000', user: 'me' }); assert.deepEqual(x.counts, { links: 1, loose: 1, review: 1 });
  assert.deepEqual(values(x, 'action').map(a => a.actEra), ['ERA4', undefined]);
  const r = values(x, 's717')[0]; const meta = JSON.parse(r.eraMeta); assert.equal(r.era4Date, '2026-12-05'); assert.equal(meta[4].review, 1); assert.equal(meta[1].review, undefined); assert.equal(r.occurredAt, '2026-12-03T01:00:00.000');
  const log = values(x, 'log').find(l => l.logAction === 'COPIED'); assert.match(log.logReason, /Cases at intake: 4/); assert.match(log.logReason, /ERA4 2026-12-05/); assert.match(log.logReason, /completed before the copy: 2026-12-05/);
  assert.equal(values(x, 'corrective')[0].caBottleneck, values(x, 'bottleneck')[0].event); assert.doesNotMatch(JSON.stringify(x.payload), new RegExp(OLD.program));
});
test('the new metadata shares no identifier, code or name with the earlier program', () => {
  const md = JSON.parse(fs.readFileSync(new URL('../src/metadata.json', import.meta.url))); const text = JSON.stringify(md);
  for (const group of [OLD.attributes, OLD.des, OLD.stages, OLD.relationshipTypes, { p: OLD.program }]) for (const id of Object.values(group)) assert.ok(!text.includes(id));
  assert.doesNotMatch(text, /"(code|name)":"SIG[ _]/); assert.equal(md.trackedEntityAttributes.length + md.dataElements.length, 172);
  const used = new Set(md.programStages.flatMap(s => s.programStageDataElements.map(x => x.dataElement.id))); assert.equal(used.size, md.dataElements.length);
  for (const o of md.dataElements) assert.ok(o.shortName.length <= 50);
});
