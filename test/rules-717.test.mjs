import './fake-dhis2.mjs';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { reset } from './fake-dhis2.mjs';
import { compute717, kpis } from '../src/s717.js';

before(() => reset());
const sig = (a = {}) => ({ a: { onset: '2026-12-10', detectedAt: '2026-12-12', notifiedAt: '2026-12-13T09:00:00.000', ...a } });
const rec = (dates, extra = {}) => Object.assign({}, ...[1, 2, 3, 4, 5, 6, 7].map(n => dates[n - 1] === 'NA' ? { [`era${n}Status`]: 'NA', [`era${n}Reason`]: 'why' } : dates[n - 1] === 'OPEN' ? { [`era${n}Status`]: 'NOT_DONE' } : dates[n - 1] ? { [`era${n}Status`]: 'DONE', [`era${n}Date`]: dates[n - 1] } : {}), extra);
const all = (d) => Array(7).fill(d);
const at = (now) => ({ now });
const res = (r, now = '2026-12-31', a) => compute717(sig(a), r, at(now)).response_;

test('day 7 is met and day 8 is missed', () => {
  assert.deepEqual([res(rec(all('2026-12-20'))).days, res(rec(all('2026-12-20'))).status], [7, 'met']);
  assert.deepEqual([res(rec(all('2026-12-21'))).days, res(rec(all('2026-12-21'))).status], [8, 'missed']);
});
test('completion is the latest date, and the same day counts as 0', () => {
  const k = compute717(sig(), rec(['2026-12-14', '2026-12-16', 'NA', '2026-12-15', 'NA', '2026-12-14', '2026-12-14']), at('2026-12-31'));
  assert.equal(k.completion, '2026-12-16'); assert.equal(k.response_.days, 3); assert.equal(k.full, 'met');
  assert.equal(res(rec(all('2026-12-13'))).days, 0);
});
test('work finished before the notification is kept and counts as 0', () => {
  const r = res(rec(all('2026-12-11'))); assert.deepEqual([r.days, r.byNotification, r.status], [0, true, 'met']);
  const k = compute717(sig(), rec(['2026-12-11', ...Array(6).fill('2026-12-15')]), at('2026-12-31')); assert.equal(k.eras[0].date, '2026-12-11'); assert.equal(k.response_.days, 2);
});
test('no notification date: no elapsed days', () => { const r = res(rec(all('2026-12-14')), '2026-12-31', { notifiedAt: '' }); assert.deepEqual([r.status, r.days, r.deadline], ['missing', null, null]); });
test('a row nobody reviewed blocks the result; in progress to day 7, overdue from day 8', () => {
  const r = rec([...Array(6).fill('2026-12-14'), null]);
  assert.deepEqual([res(r, '2026-12-20').status, res(r, '2026-12-20').pendingReview, res(r, '2026-12-20').days], ['pending', 1, null]);
  assert.equal(res(r, '2026-12-21').status, 'overdue');
  assert.equal(res(r, '2026-12-21').deadline, '2026-12-20');
});
test('an open applicable row blocks the result; a not applicable one does not', () => {
  assert.equal(compute717(sig(), rec([...Array(6).fill('2026-12-14'), 'OPEN']), at('2026-12-15')).completion, null);
  assert.equal(compute717(sig(), rec([...Array(6).fill('2026-12-14'), 'NA']), at('2026-12-15')).completion, '2026-12-14');
});
test('all seven not applicable: no result', () => { const k = compute717(sig(), rec(all('NA')), at('2026-12-31')); assert.deepEqual([k.response_.status, k.response_.days, k.full], ['notApplicable', null, 'notApplicable']); });
test('a date without a reason, without a date, in the future or set by an older version waits for review', () => {
  const k = compute717(sig(), { era1Status: 'NA', era2Status: 'DONE', era3Status: 'DONE', era3Date: '2027-02-01', era4Status: 'DONE', era4Date: '2026-12-14', eraMeta: '{"4":{"review":1}}' }, at('2026-12-31'));
  assert.deepEqual(k.eras.slice(0, 4).map(e => [e.state, e.problem]), [['PENDING', 'noReason'], ['PENDING', 'noDate'], ['PENDING', 'futureDate'], ['PENDING', 'review']]);
});
test('the full result shows known misses and missing data, and is met only when all three are', () => {
  const k = compute717(sig({ detectedAt: '2026-12-20', notifiedAt: '' }), {}, at('2026-12-31'));
  assert.equal(k.full, 'missed'); assert.deepEqual(k.misses, ['detection', 'notification']); assert.deepEqual(k.missing, ['notification', 'response']);
});
test('reports count open-overdue and completed-late apart, both as not met', () => {
  const row = (r) => ({ k: compute717(sig(), r, at('2026-12-31')) });
  const r = kpis([row(rec(all('2026-12-14'))), row(rec(all('2026-12-25'))), row({})]).response;
  assert.deepEqual([r.met, r.n, r.late, r.overdue], [1, 3, 1, 1]);
});
