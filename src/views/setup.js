import { h, mount, input, toast, emptyState } from '../ui.js';
import { t } from '../i18n.js';
import { S, loadSession, can } from '../store.js';
import { cfg, saveConfig } from '../config.js';
import { IDS } from '../ids.js';
import { get, post, API } from '../api.js';
import { smtpConfigured, sendEmail } from '../notify.js';
import { seedRules } from '../ibs.js';
import { applyAccessRules, accessStatus, transitionalMetadata, needsMigration, migrateRestricted } from '../access.js';

// The program must be assigned to org units before signals can be enrolled there.
// Re-importing metadata clears the assignment, so this runs after every install and is also offered as a button.
async function assignAllOus() {
  const ous = (await get('/organisationUnits?paging=false&fields=id')).organisationUnits || [];
  const r = await fetch(`${API}/programs/${IDS.program}`, { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json-patch+json' }, body: JSON.stringify([{ op: 'add', path: '/organisationUnits', value: ous.map(o => ({ id: o.id })) }]) });
  if (!r.ok) throw new Error('Assigning org units failed: HTTP ' + r.status);
  return ous.length;
}

export async function renderSetup(root) {
  if (!(S.superuser || can('configure') || !S.programInstalled)) return mount(root, emptyState(t('noAccess')));
  mount(root, h('p', { class: 'loading' }, t('loading')));
  const smtp = await smtpConfigured();
  let ouAssigned = false, ouTotal = 0; try { const p = await get(`/programs/${IDS.program}?fields=organisationUnits~size`); ouAssigned = p.organisationUnits; ouTotal = (await get('/organisationUnits?fields=id&pageSize=1')).pager.total; } catch {}
  let dataOk = false; try { const ds = await get(`/dataSets/${cfg().ibsDataSet}?fields=id`); dataOk = !!ds.id; } catch {}
  const acc = S.programInstalled ? await accessStatus() : { datastore: false, restrictedStage: false, intakeClean: false };
  const inGroup = S.roles.size > 0 && !S.superuser ? true : (S.me.userGroups || []).some(g => Object.values(IDS.userGroups).includes(g.id));
  const checks = [
    [t('checkProgram'), S.programInstalled, null],
    [t('checkConfig'), !!cfg()._saved, '#/admin/general'],
    [t('checkOus') + (S.programInstalled ? ` (${ouAssigned || 0}/${ouTotal})` : ''), S.programInstalled ? ouAssigned > 0 && ouAssigned >= ouTotal : false, null],
    [t('checkGroups'), inGroup, null],
    [t('checkSmtp'), smtp, null],
    [t('checkData') + ` (${cfg().ibsDataSet})`, dataOk, '#/admin/ibs'],
    ['IBS rules', (cfg().ibsRules || []).length > 0, '#/admin/ibs'],
    [t('checkAccessDs'), acc.datastore, null],
    [t('checkRestricted'), acc.restrictedStage && acc.intakeClean, null]
  ];
  const log = h('pre', { class: 'report small', hidden: true });
  const testTo = input('to', S.me.email || '', 'email', { placeholder: 'name@example.org' });
  mount(root,
    h('div', { class: 'page-head' }, h('h1', null, t('setupTitle'))),
    h('div', { class: 'card' }, h('h3', null, t('readiness')),
      h('table', { class: 'table compact' }, h('tbody', null, checks.map(([label, ok, href]) => h('tr', null, h('td', null, label), h('td', null, ok === null ? h('span', { class: 'badge b-muted' }, '?') : ok ? h('span', { class: 'badge m-met' }, '✓ ' + t('ok')) : h('span', { class: 'badge m-missed' }, '✕ ' + t('problem'))), h('td', null, !ok && href ? h('a', { href }, t('fix')) : ''))))),
      smtp === false ? h('div', { class: 'notice warn' }, t('smtpMissing'), ' ', h('a', { href: S.me && location.href.split('/api/apps/')[0] + '/dhis-web-settings/index.html#/email', target: '_blank', rel: 'noopener' }, 'System Settings › Email ↗')) : null),
    h('div', { class: 'card' }, h('h3', null, t('installMeta')),
      h('p', { class: 'sub' }, 'Signal tracked entity type, program attributes, stages, option sets, relationship types, user groups and program indicators. Safe to run again (updates in place, keeps data).'),
      h('button', { class: 'btn btn-primary', disabled: !(S.superuser || can('configure')), onclick: async (e) => {
        e.target.disabled = true; log.hidden = false; log.textContent = t('loading');
        try {
          const md = await fetch('./src/metadata.json', { cache: 'no-store' }).then(r => r.json());
          const importMd = (m) => post('/metadata?importStrategy=CREATE_AND_UPDATE&atomicMode=ALL&identifier=UID', m).catch(err => err.body || { status: 'ERROR', message: err.message });
          const say = (x) => { log.textContent += '\n' + x; };
          // Signals recorded before 1.3.0 keep reporter details in shared stages: move them to "Restricted details" first.
          if (S.programInstalled && await needsMigration()) {
            say('Moving reporter details and restricted content to the "Restricted details" stage…');
            const tr = await importMd(transitionalMetadata(md)); const trr = tr.response || tr;
            if (trr.status !== 'OK' && trr.status !== 'WARNING') throw new Error('Transitional metadata import failed: ' + (trr.message || trr.status));
            await assignAllOus();
            await migrateRestricted(say);
          }
          const res = await importMd(md);
          const rep = res.response || res;
          const errs = (rep.typeReports || []).flatMap(tr => (tr.objectReports || []).flatMap(o => (o.errorReports || []).map(x => `${tr.klass.split('.').pop()}: ${x.message}`)));
          const stats = rep.stats;
          log.textContent += `\n${rep.status}\n${JSON.stringify(stats)}\n${errs.slice(0, 30).join('\n')}`;
          if ((rep.status === 'OK' || rep.status === 'WARNING') && !errs.length) {
            const n = await assignAllOus(); log.textContent += `\nProgram assigned to ${n} org units`;
            for (const k of ['managers', 'admins']) await post(`/userGroups/${IDS.userGroups[k]}/users/${S.me.id}`).catch(() => {});
            await loadSession();
            if (!cfg()._saved) { const c = { ...cfg() }; try { c.ibsRules = await seedRules(c.ibsDataSet); c.ibsSeeded = true; } catch {} await saveConfig(c, S.me.username); }
            await applyAccessRules(say);
            toast(t('metaInstalled', { s: JSON.stringify(stats) }));
            setTimeout(() => location.reload(), 800);
          } else toast((errs[0] || res.message || 'Import failed'), 'error');
        } catch (ex) { log.textContent = ex.message; } finally { e.target.disabled = false; }
      } }, '⬇ ' + t('installMeta')),
      h('button', { class: 'btn', disabled: !S.programInstalled, onclick: async () => { try { const n = await assignAllOus(); toast(t('ousAssigned', { n })); } catch (e) { toast(e.message, 'error'); } } }, t('assignOus')),
      h('button', { class: 'btn', disabled: !S.programInstalled || !(S.superuser || can('configure')), onclick: async () => { log.hidden = false; log.textContent = ''; try { await applyAccessRules(x => { log.textContent += x + '\n'; }); toast(t('accessApplied')); } catch (e) { toast(e.message, 'error'); } } }, '🔒 ' + t('applyAccess')),
      h('button', { class: 'btn', onclick: async () => { for (const k of ['managers', 'admins']) await post(`/userGroups/${IDS.userGroups[k]}/users/${S.me.id}`).catch(() => {}); toast(t('saved')); } }, t('addMeToGroups')), log),
    h('div', { class: 'card' }, h('h3', null, t('emailTest')), h('div', { class: 'filter-row' }, h('label', { class: 'inline' }, t('emailTo'), testTo),
      h('button', { class: 'btn', onclick: async () => { try { await sendEmail([testTo.value], '[Signal management] Test', `Test email from the Signal management app (${location.host}) at ${new Date().toISOString()}.`); toast(t('notifySent', { n: 1 })); } catch (e) { toast(t('notifyFailed', { e: e.message }), 'error'); } } }, '✉ ' + t('test')))));
}
