// The merged 7-1-7 tab against a throwaway DHIS2, with real sign-ins and a real mailbox. Run seed.mjs and Setup first.
import assert from 'node:assert/strict';
import { mailSink } from './mail-sink.mjs';
import { signIn, close, errors, BASE } from './lib.mjs';
import { addSignal, api, day } from './seed-signals.mjs';
import { IDS } from '../../src/ids.js';

const uid = (p) => (p + Math.random().toString(36).replace(/[^a-z0-9]/g, '') + 'AAAAAAAAAAA').slice(0, 11);
const sink = mailSink(); await sink.listen(2525);
setTimeout(() => { console.log('FAIL the run took over 60 seconds', errors); process.exit(1); }, 60000);
const mails = () => sink.mails.filter(m => /A task is assigned to you|Une tâche vous est attribuée/.test(m.body) && m.body.includes("SIG-" + A)); // DHIS2 also emails its inbox messages, such as the overdue reminder
const A = uid('SigA'), B = uid('SigB'); await Promise.all([addSignal(A, 'SIG-' + A), addSignal(B, 'SIG-' + B, 9)]);
const wait = async (f, what) => { for (let i = 0; i < 60; i++) { if (await f()) return; await new Promise(r => setTimeout(r, 200)); } throw new Error('timeout: ' + what); };
const ok = (x) => console.log('PASS ' + x);
const events = async (id, stage) => (await api('GET', `/tracker/trackedEntities/${id}?program=${IDS.program}&fields=enrollments[attributes,events[event,programStage,dataValues]]`)).enrollments[0].events.filter(e => e.programStage === IDS.stages[stage]).map(e => ({ event: e.event, ...Object.fromEntries(e.dataValues.map(d => [Object.keys(IDS.des).find(k => IDS.des[k] === d.dataElement), d.value])) }));
const dialog = (p) => p.locator('[role=dialog]');
const save = async (p) => { await dialog(p).getByRole('button', { name: 'Save' }).click(); await dialog(p).waitFor({ state: 'detached' }).catch(async () => { throw new Error('not saved: ' + await dialog(p).locator('.form-error').innerText()); }); };
const row = (p, n) => p.locator('.era-row').nth(n - 1);
const open717 = async (u, id) => { await u.go(`#/signal/${id}?tab=s717`); await u.page.locator('.era-table').waitFor(); };

async function tasks() {
  const lead = await signIn('lead'), p = lead.page; await open717(lead, A);
  // From a row: the ERA is preselected. From the header: suggested from the type.
  await row(p, 4).getByRole('button', { name: /Details/ }).click(); await p.getByRole('button', { name: '+ Add task' }).click(); await dialog(p).waitFor();
  assert.equal(await dialog(p).locator('[name=actEra]').inputValue(), 'ERA4'); await p.keyboard.press('Escape');
  await p.getByRole('button', { name: 'Add early action', exact: true }).click(); await dialog(p).waitFor();
  const d = dialog(p); await d.locator('[name=actType]').selectOption('SAMPLING'); assert.equal(await d.locator('[name=actEra]').inputValue(), 'ERA3');
  assert.doesNotMatch(await d.innerText(), /mandatory/i);
  assert.equal(await d.locator('[name=actOutcome]').isVisible(), false, 'outcome shown before completion');
  await d.locator('[name=actDescription]').fill('Collect stool samples'); await d.locator('[name=actDue]').fill(day(-1));
  const people = await d.locator('[name=actAssignee] option').evaluateAll(x => x.map(o => o.value)); assert.ok(people.includes('triage')); assert.ok(!people.includes('outsider'), 'outsider offered');
  await d.locator('[name=actAssignee]').selectOption('triage'); await lead.shot('task-form'); await save(p);
  await wait(() => mails().length === 1, 'assignment email'); ok('task from the header and from a row; one email');
  const m = mails()[0]; assert.match(m.to.join(), /triage@example\.org/); const text = m.head + m.body; assert.doesNotMatch(text, /Confidential/); assert.match(text, new RegExp('SIG-' + A));
  const link = /https?:\/\/[^\s"<]+/.exec(m.body)[0].replace(/&amp;/g, '&'); console.log('link', link);
  const [task] = await events(A, 'action');
  // The assignee opens the link, and reports on the task.
  const tri = await signIn('triage'), q = tri.page; await q.goto(link); const frame = async () => { for (const f of q.frames()) if (await f.locator('.era-table').count().catch(() => 0)) return f; return null; };
  await wait(frame, 'task link'); const f = await frame(); assert.ok(await f.locator('#task-' + task.event).count()); await tri.shot('link'); ok('the email link opens the task for the assignee');
  await signedOut(link);
  await tri.go('#/actions'); const mine = q.locator('tr', { hasText: 'SIG-' + A }); await mine.waitFor(); await tri.shot('my-actions');
  await mine.getByRole('button', { name: 'Update', exact: true }).click(); await dialog(q).waitFor(); assert.equal(await dialog(q).locator('[name=actDescription]').count(), 0);
  await dialog(q).locator('[name=actStatus]').selectOption('BLOCKED'); await dialog(q).locator('[name=actBlocker]').fill('No kits'); await dialog(q).locator('[name=actNextStep]').fill('Order kits'); await save(q);
  await wait(async () => (await events(A, 'action'))[0].actStatus === 'BLOCKED', 'blocked'); ok('assignee with the triage role can report a blocked task');
  const inbox = async () => (await lead.api('/messageConversations?fields=subject&paging=false')).messageConversations.map(x => x.subject); await wait(async () => (await inbox()).some(x => x.includes('SIG-' + A) && /blocked|bloqu/i.test(x)), 'lead alert'); assert.doesNotMatch((await inbox()).join(), /Confidential/); ok('the lead is told about the blocked task');
  await mine.getByRole('button', { name: 'Update', exact: true }).click(); await dialog(q).waitFor(); await dialog(q).locator('[name=actStatus]').selectOption('COMPLETED'); await dialog(q).locator('[name=actCompleted]').fill(day(1)); await dialog(q).locator('[name=actOutcome]').fill('Sent to the laboratory'); await save(q);
  await open717(lead, A); assert.match(await row(p, 3).innerText(), /Pending review/); ok('finished sampling leaves ERA3 open');
  const before = mails().length; await p.getByText('Details').nth(2).click(); await p.locator('.era-detail .task-table').getByRole('button', { name: 'Edit' }).click(); await dialog(p).waitFor();
  await dialog(p).locator('[name=actStatus]').selectOption('IN_PROGRESS'); await dialog(p).locator('[name=reopenReason]').fill('Sample leaked'); await dialog(p).locator('[name=actAssignee]').selectOption('lead'); await save(p);
  await wait(() => mails().length > before, 'reassignment email'); assert.match(mails().at(-1).to.join(), /lead@/); ok('the lead reopens with a reason and reassigns; the new person gets the email');
  for (const u of ['viewer', 'outsider']) {
    const o = await signIn(u); await o.go(`#/signal/${A}?tab=s717`); await o.page.waitForTimeout(2500); const body = await o.page.innerText('body');
    if (u === 'viewer') { assert.match(body, /Early response checklist/); assert.equal(await o.page.getByRole('button', { name: /Record achievement|Add task|Add early action/, disabled: false }).count(), 0); } else assert.doesNotMatch(body, /Confidential|Collect stool/);
    if (u === 'viewer') await o.shot('viewer'); ok(u === 'viewer' ? 'a viewer reads and cannot change' : 'someone from another area sees nothing');
  }
}
// Signed out: the server's sign-in page drops what follows #, so the link also carries the task in ?open=
async function signedOut(link) {
  const u = await signIn(null), p = u.page; await p.goto(link); await p.locator('input[name=username], #username').first().fill('triage'); await p.locator('input[type=password]').first().fill('Synthetic-123'); await p.keyboard.press('Enter');
  const shown = async () => { for (const f of p.frames()) if (await f.locator('.task-table').count().catch(() => 0)) return true; return false; };
  await wait(shown, 'task after sign-in at ' + p.url()); ok('the email link still opens the task after signing in');
}
async function eras() {
  const lead = await signIn('lead'), p = lead.page; await open717(lead, B); const resp = p.locator('.k717').nth(2), full = p.locator('.k717').nth(3);
  assert.match(await resp.innerText(), /Overdue/); await lead.shot('overdue'); ok('open past day 7 is overdue');
  const record = async (n, date, reason) => { await row(p, n).getByRole('button', { name: 'Record achievement' }).click(); await dialog(p).waitFor(); await dialog(p).locator('[name=date]').fill(date); await save(p); await wait(async () => /Achieved/.test(await row(p, n).innerText()), 'ERA' + n); };
  const detail = async (n) => { const b = row(p, n).getByRole('button', { name: /Details/ }); if (await b.getAttribute('aria-expanded') === 'false') await b.click(); return p.locator(`.era-row:nth-child(n) + .era-detail`).last(); };
  await record(1, day(8)); await record(2, day(2)); assert.match(await resp.innerText(), /2 of 2 applicable actions achieved/);
  for (const n of [3, 4, 5, 6, 7]) {
    const b = row(p, n).getByRole('button', { name: /Details/ }); await b.click(); await p.getByRole('button', { name: 'Mark not applicable' }).first().click(); await dialog(p).waitFor();
    await dialog(p).getByRole('button', { name: 'Save' }).click(); if (n === 3) { await dialog(p).locator('.form-error').filter({ hasText: /\S/ }).waitFor(); ok('not applicable needs a reason'); }
    await dialog(p).locator('[name=reason]').fill('Not relevant'); await save(p); await wait(async () => /Not applicable/.test(await row(p, n).innerText()), 'NA' + n);
  }
  await wait(async () => /7 days/.test(await resp.innerText()) && /Met/.test(await resp.innerText()), 'met on day 7'); assert.match(await full.innerText(), /Met/); await lead.shot('met'); ok('latest date on day 7 is met, and the full 7-1-7 with it');
  const s717 = (await events(B, 's717')); assert.equal(s717.length, 1); assert.equal(s717[0].era2Date, day(2));
  await row(p, 2).getByRole('button', { name: /Details/ }).click(); await p.getByRole('button', { name: 'Change the achievement' }).first().click(); await dialog(p).waitFor(); await dialog(p).locator('[name=date]').fill(day(1)); await dialog(p).locator('[name=reason]').fill('Report corrected'); await save(p);
  await wait(async () => /8 days/.test(await resp.innerText()) && /Missed/.test(await resp.innerText()), 'missed on day 8'); ok('changed to day 8 it is missed');
  assert.match(await p.innerText('body'), /Report corrected/); ok('the change and its reason are in the history');
  await p.goto('about:blank'); await lead.go('#/dashboard'); await p.waitForTimeout(2500); await lead.shot('dashboard');
  await lead.go(`#/signal/${B}/actions`); await p.locator('.era-table').waitFor(); ok('old Early Actions links lead to the checklist');
  await p.setViewportSize({ width: 400, height: 850 }); await lead.shot('phone');
}
// From intake to the checklist through the app's own forms.
async function fullFlow() {
  const lead = await signIn('lead'), p = lead.page; await lead.go('#/new'); await p.locator('[name=source]').waitFor();
  await p.locator('[name=source]').selectOption({ index: 1 }); await p.locator('[name=hazardGroup]').selectOption('BIOLOGICAL'); await p.locator('[name=hazard]').selectOption('BIO_ARI');
  const title = 'Flow ' + A; await p.locator('[name=title]').fill(title); await p.locator('[name=report]').fill('Synthetic flow'); await p.locator('[name=onset]').fill(day(2)); await p.locator('[name=sourceDetection]').fill(day(1));
  await p.locator('[name=orgUnitLabel]').fill('Region A'); await p.getByText('Region A', { exact: false }).last().click(); await p.getByRole('button', { name: 'Create signal' }).click();
  await p.waitForTimeout(1500); if (await dialog(p).count()) { await dialog(p).locator('.modal-foot .btn-primary, button[type=submit]').click(); }
  await p.waitForURL(/#\/signal\//); const id = /signal\/(\w{11})/.exec(p.url())[1];
  const step = async (button, fill, tab = '') => { if (tab) await lead.go(`#/signal/${id}${tab}`); await p.getByRole('button', { name: button }).first().click(); await dialog(p).waitFor(); await fill(dialog(p)); await dialog(p).locator('button[type=submit]').click(); await dialog(p).waitFor({ state: 'detached' }).catch(async () => { throw new Error(`${button}: ${await dialog(p).locator('.form-error').innerText()}`); }); };
  await step(/^Triage/, async d => { await d.locator('[name=outcome]').selectOption('ADVANCE'); await d.locator('[name=notes]').fill('ok'); });
  await step(/^(Record verification|Verify)/, async d => { for (const q of ['q1', 'q2']) await d.locator(`[name=${q}]`).selectOption('true'); await d.locator('[name=q3]').selectOption('true'); await d.locator('[name=outcome]').selectOption('TRUE'); await d.locator('[name=method]').selectOption({ index: 1 }); const def = d.locator('[name=definition]'); if (!await def.inputValue()) await def.selectOption({ index: 1 }); await d.locator('[name=notes]').fill('ok'); });
  const assess = (date) => async d => { await d.locator('[name=tool]').selectOption('BASIC'); await d.locator('[name=severity]').selectOption({ index: 1 }); await d.locator('[name=spread]').selectOption({ index: 1 }); await d.locator('[name=countermeasures]').selectOption({ index: 1 }); await d.locator('[name=confidence]').selectOption({ index: 1 }); await d.locator('[name=decision]').selectOption('EARLY_ACTION'); await d.locator('[name=justification]').fill('ok'); if (date) await d.locator('[name=assessedOn]').fill(date); else assert.equal(await d.locator('[name=assessedOn]').count(), 0); };
  await step(/^(Assess risk|Record risk|Risk assessment)/, assess(day(0))); await open717(lead, id); assert.match(await row(p, 2).innerText(), /Achieved/);
  const suggested = await events(id, 'action'); console.log('suggested actions', suggested.map(x => `${x.actType}:${x.actEra}`).join(' '));
  await step('Reassess risk', assess(null)); await open717(lead, id); const r = (await events(id, 's717'))[0]; assert.equal(r.era2Date, day(0)); assert.equal((await events(id, 'risk')).length, 2); ok('intake to checklist through the forms; a reassessment leaves the ERA2 date');
  await p.getByRole('button', { name: '+ Add bottleneck' }).click(); await dialog(p).waitFor(); assert.equal(await dialog(p).locator('[name=beEra]').isVisible(), false); await dialog(p).locator('[name=beInterval]').selectOption('RESPONSE'); await dialog(p).locator('[name=beEra]').selectOption('ERA3'); await dialog(p).locator('[name=beDescription]').fill('No reagents'); await save(p);
  await wait(async () => (await events(id, 'bottleneck'))[0]?.beEra === 'ERA3', 'bottleneck link'); ok('a bottleneck is linked to an ERA'); await lead.shot('flow');
}
const results = await Promise.allSettled([tasks(), eras(), fullFlow()]);
for (const r of results) if (r.status === 'rejected') { console.log('FAIL', r.reason.stack.slice(0, 900)); process.exitCode = 1; }
if (process.env.DEBUG) for (const m of sink.mails) console.log('MAIL', m.to, m.head.slice(-400), m.body.slice(0, 700));
console.log('mails', mails().length, 'page errors', errors); await close(); process.exit();
