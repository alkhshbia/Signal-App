// Configuration > EIOS: settings read by the HISP-server connector, live status, "Sync now", run history and setup help.
import { h, field, select, input, checkbox, toast, fmtDateTime } from '../ui.js';
import { t, optLabel } from '../i18n.js';
import { S } from '../store.js';
import { OPTION_CODES } from '../ids.js';
import { dsGet, dsSet } from '../api.js';
import { DEFAULT_EIOS, nextDue } from '../eios-core.js';

const APP_BASE = new URL('.', location.href).href.replace(/#.*$/, '');
const INTERVALS = [0, 5, 10, 15, 30, 60, 120, 360];

export async function eiosState() { return (await dsGet('eios-state', {})) || {}; }
export async function requestSync() {
  const st = await eiosState();
  await dsSet('eios-state', { ...st, requestedAt: new Date().toISOString(), requestedBy: S.me.username });
}

export function eiosAdmin(root, draft, bind) {
  const e = draft.eios = { ...DEFAULT_EIOS, ...(draft.eios || {}) };
  const ous = [...S.ous.values()].filter(o => o.level <= 2).sort((a, b) => a.level - b.level || a.displayName.localeCompare(b.displayName));
  const statusBox = h('div', { class: 'eios-status' }, h('p', { class: 'loading' }, t('loading')));

  const draw = async () => {
    let st;
    try { st = await eiosState(); } catch (x) { statusBox.replaceChildren(h('p', { class: 'error' }, x.message)); return; }
    const runs = st.runs || [];
    const seen = st.connector && st.connector.lastSeenAt ? new Date(st.connector.lastSeenAt) : null;
    const alive = seen && Date.now() - seen < Math.max(3, (Number(e.intervalMin) || 10) * 2.5) * 60e3;
    const nd = nextDue(e, st);
    const pill = (ok, txt) => h('span', { class: 'pill ' + (ok ? 'ok' : 'warn') }, txt);
    statusBox.replaceChildren(...[
      h('div', { class: 'stat-row' },
        stat(t('eiosConnector'), seen ? pill(alive, alive ? t('eiosOnline') : t('eiosNotSeen')) : pill(false, t('eiosNeverSeen')), seen ? `${t('eiosLastSeen')}: ${fmtDateTime(seen.toISOString())}${st.connector.version ? ' · v' + st.connector.version : ''}` : t('eiosInstallHint')),
        stat(t('eiosLastRun'), st.lastRunAt ? fmtDateTime(st.lastRunAt) : '—', st.lastSuccessAt ? `${t('eiosLastOk')}: ${fmtDateTime(st.lastSuccessAt)}` : ''),
        stat(t('eiosNextRun'), !e.enabled ? t('eiosDisabled') : e.paused ? t('eiosPaused') : Number(e.intervalMin) === 0 ? t('eiosManualOnly') : nd ? fmtDateTime(nd.toISOString()) : '—', st.requestedAt ? `⏳ ${t('eiosSyncRequested')} (${st.requestedBy || ''})` : ''),
        stat(t('eiosImportedTotal'), String((st.totals && st.totals.created) || 0), `${(st.totals && st.totals.runs) || 0} ${t('eiosRuns')}`)),
      st.lastError ? h('p', { class: 'alert error' }, '⚠ ', st.lastError) : null,
      st.lock && Date.parse(st.lock.until) > Date.now() ? h('p', { class: 'sub' }, `🔒 ${t('eiosRunning')} (${st.lock.by})`) : null,
      runs.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'table compact' },
        h('thead', null, h('tr', null, [t('eiosRunAt'), t('eiosTrigger'), t('eiosEnv'), t('eiosFetched'), t('eiosCreated'), t('eiosExisting'), t('eiosOtherCommunity'), t('eiosDupEios'), t('eiosFailed'), 's', ''].map(x => h('th', null, x)))),
        h('tbody', null, runs.slice(0, 20).map(r => h('tr', { class: r.fatal ? 'row-error' : '' },
          h('td', null, fmtDateTime(r.at)), h('td', null, t('eiosWhy_' + r.why) || r.why), h('td', null, r.env),
          h('td', { class: 'num' }, r.fetched), h('td', { class: 'num' }, h('strong', null, r.created)), h('td', { class: 'num' }, r.existing), h('td', { class: 'num' }, r.otherCommunity), h('td', { class: 'num' }, r.eiosDuplicates),
          h('td', { class: 'num' }, r.failed || (r.fatal ? '✕' : 0)), h('td', { class: 'num' }, r.ms ? (r.ms / 1000).toFixed(1) : ''),
          h('td', { class: 'sub' }, (r.errors || []).slice(0, 2).join(' · ')))))))
        : h('p', { class: 'muted' }, t('eiosNoRuns'))].filter(Boolean));
  };
  draw();

  const syncBtn = h('button', { class: 'btn btn-primary', onclick: async (ev) => {
    ev.target.disabled = true;
    try { await requestSync(); toast(t('eiosSyncQueued')); await draw(); } catch (x) { toast(x.message, 'error'); } finally { ev.target.disabled = false; }
  } }, '⟳ ' + t('eiosSyncNow'));

  return h('div', null,
    h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h3', null, t('eiosStatus')), h('div', { class: 'btn-row' }, syncBtn,
      h('button', { class: 'btn', onclick: draw }, '↻ ' + t('refresh')),
      h('a', { class: 'btn', href: '#/queues?origin=EIOS' }, t('eiosViewImported')))),
      h('p', { class: 'sub' }, t('eiosStatusHelp')), statusBox),
    h('div', { class: 'card form-grid' },
      h('div', { class: 'span2' }, h('h3', null, t('eiosSettings')), h('p', { class: 'sub' }, t('eiosSettingsHelp'))),
      h('label', { class: 'check' }, bind(root, checkbox('een', e.enabled), 'eios.enabled'), t('eiosEnable')),
      h('label', { class: 'check' }, bind(root, checkbox('eps', e.paused), 'eios.paused'), t('eiosPause')),
      field(t('eiosEnv'), bind(root, select('eenv', [{ value: 'sandbox', label: t('eiosSandbox') }, { value: 'production', label: t('eiosProduction') }], e.env, { empty: false }), 'eios.env')),
      field(t('eiosInterval'), bind(root, select('eint', INTERVALS.map(m => ({ value: String(m), label: m === 0 ? t('eiosManualOnly') : m < 60 ? `${m} min` : `${m / 60} h` })), String(e.intervalMin), { empty: false }), 'eios.intervalMin', Number), { hint: t('eiosIntervalHint') }),
      field(t('eiosCommunity'), bind(root, input('ecom', e.community, 'text', { placeholder: 'egypt_16' }), 'eios.community'), { hint: t('eiosCommunityHint') }),
      field(t('eiosBoards'), bind(root, input('ebd', e.boardIds, 'text', { placeholder: t('eiosAllBoards') }), 'eios.boardIds'), { hint: t('eiosBoardsHint') }),
      field(t('eiosOrgUnit'), bind(root, select('eou', ous.map(o => ({ value: o.id, label: `${'— '.repeat(o.level - 1)}${o.displayName}` })), e.orgUnit, { empty: true }), 'eios.orgUnit'), { hint: t('eiosOrgUnitHint') }),
      field(t('eiosDefaultHazard'), bind(root, select('ehz', OPTION_CODES.hazard.map(c => ({ value: c, label: optLabel('hazard', c) })), e.defaultHazard, { empty: false }), 'eios.defaultHazard'), { hint: t('eiosHazardHint') }),
      field(t('eiosLookback'), bind(root, input('elb', e.lookbackDays, 'number', { min: 1, max: 90 }), 'eios.lookbackDays', Number), { hint: t('eiosLookbackHint') }),
      field(t('eiosOverlap'), bind(root, input('eov', e.overlapHours, 'number', { min: 1, max: 168 }), 'eios.overlapHours', Number), { hint: t('eiosOverlapHint') }),
      field(t('eiosMaxPerRun'), bind(root, input('emx', e.maxPerRun, 'number', { min: 10, max: 2000 }), 'eios.maxPerRun', Number)),
      h('label', { class: 'check' }, bind(root, checkbox('edu', e.skipEiosDuplicates), 'eios.skipEiosDuplicates'), t('eiosSkipDup')),
      h('div', { class: 'span2' }, h('p', { class: 'sub' }, '🛡 ', t('eiosDedupNote')))),
    h('div', { class: 'card' },
      h('h3', null, t('eiosSetup')),
      h('ol', { class: 'steps' },
        h('li', null, t('eiosStep1')),
        h('li', null, t('eiosStep2'), ' ', h('a', { href: APP_BASE + 'connector/eios-connector.zip', download: 'eios-connector.zip' }, '⬇ eios-connector.zip')),
        h('li', null, t('eiosStep3')),
        h('li', null, t('eiosStep4'), h('pre', { class: 'report small' }, 'node eios-connector.mjs --check\nnode eios-connector.mjs --dry-run --force')),
        h('li', null, t('eiosStep5'), h('pre', { class: 'report small' }, '* * * * * cd /opt/eios-connector && /usr/bin/node eios-connector.mjs >> /var/log/eios-connector.log 2>&1'))),
      h('p', { class: 'sub' }, '🔑 ', t('eiosSecretNote'))));
}

function stat(label, value, sub) {
  return h('div', { class: 'stat' }, h('div', { class: 'stat-label' }, label), h('div', { class: 'stat-value' }, value), sub ? h('div', { class: 'sub' }, sub) : null);
}
