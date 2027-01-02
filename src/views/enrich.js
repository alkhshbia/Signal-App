// "Enrichment" tab: search recognised surveillance sources and summarise with AI; results stored on the signal.
import { h, toast, fmtDateTime, emptyState, badge } from '../ui.js';
import { t } from '../i18n.js';
import { can } from '../store.js';
import { section } from '../components.js';
import { sources, sharedFacts, enrichBlockedReason, runEnrichment } from '../enrich.js';
import { aiAvailable, hostedProvider } from '../ai.js';
import { addEvents } from '../workflow.js';

export function enrichTab(sig, root, refresh) {
  const evs = (sig.events || []).filter(e => e.stage === 'enrichment').reverse();
  const box = h('div');
  const prog = h('div', { class: 'enrich-progress' });
  const srcs = sources().filter(s => s.enabled);
  const blocked = enrichBlockedReason(sig);
  const facts = sharedFacts(sig);
  const run = async (useAi, btn) => {
    btn.disabled = true; prog.innerHTML = '';
    const chips = {};
    for (const s of srcs) { chips[s.id] = h('span', { class: 'chip running' }, '⟳ ' + s.name); prog.appendChild(chips[s.id]); }
    if (useAi) { chips.ai = h('span', { class: 'chip' }, '✨ AI'); prog.appendChild(chips.ai); }
    try {
      await runEnrichment(sig, { useAi, onProgress: (id, st) => { const c = chips[id]; if (!c) return; c.className = 'chip ' + st.status; const name = id === 'ai' ? '✨ AI' : (srcs.find(s => s.id === id) || {}).name; c.textContent = (st.status === 'ok' ? '✓ ' : st.status === 'error' ? '✕ ' : '⟳ ') + name + (st.n !== undefined ? ` (${st.n})` : ''); if (st.error) c.title = st.error; } });
      toast(t('enrichDone')); refresh();
    } catch (e) { toast(t(e.message) !== e.message ? t(e.message) : e.message, 'error'); btn.disabled = false; }
  };
  const bAi = h('button', { class: 'btn btn-primary', disabled: !!blocked || !can('triage') && !can('assess') }, '✨ ' + t('enrichRun'));
  const bSearch = h('button', { class: 'btn', disabled: !!blocked }, '🔎 ' + t('enrichSearchOnly'));
  bAi.onclick = () => run(true, bAi); bSearch.onclick = () => run(false, bSearch);
  aiAvailable().then(ok => { if (!ok) { bAi.disabled = true; bAi.title = t('aiNotConfigured'); box.prepend(h('div', { class: 'notice info' }, t('aiNotConfigured'), can('configure') ? [' ', h('a', { href: '#/admin/ai' }, t('configureAi') + ' →')] : null)); } });
  box.append(
    section(t('enrichment'), h('p', { class: 'sub' }, t('enrichIntro')),
      blocked ? h('div', { class: 'notice warn' }, t(blocked)) : null,
      hostedProvider() ? h('div', { class: 'notice' }, t('aiHosted', { p: hostedProvider() })) : null,
      h('details', { class: 'shared' }, h('summary', null, '🔒 ' + t('enrichShared')), h('pre', { class: 'report small' }, JSON.stringify(facts, null, 1)), h('p', { class: 'sub' }, t('enrichNeverShared'))),
      h('div', { class: 'sub' }, t('enrichSources') + ': ', srcs.map(s => badge(s.name, 'b-muted'))),
      h('div', { class: 'btn-row' }, bAi, bSearch), prog));
  if (!evs.length) box.append(emptyState(t('enrichNone')));
  evs.forEach((e, i) => box.append(enrichmentCard(sig, e, i === 0, refresh)));
  return box;
}

function enrichmentCard(sig, e, latest, refresh) {
  let src = { results: [], status: {}, query: {} }, sum = null;
  try { src = JSON.parse(e.v.enrSources || '{}'); } catch {}
  try { sum = e.v.enrSummary ? JSON.parse(e.v.enrSummary) : null; } catch { sum = { summary: e.v.enrSummary }; }
  const rel = new Set((sum && sum.relevant_sources) || []);
  const res = (src.results || []).map(r => ({ ...r, url: /^https?:\/\//i.test(r.url || '') ? r.url : '#' }));
  const cite = (txt) => { const span = h('span'); String(txt || '').split(/(\[\d+\])/).forEach(p => { const m = p.match(/^\[(\d+)\]$/); if (m && res[+m[1] - 1]) span.appendChild(h('a', { href: res[+m[1] - 1].url, target: '_blank', rel: 'noopener noreferrer', class: 'cite', title: res[+m[1] - 1].title }, p)); else span.appendChild(document.createTextNode(p)); }); return span; };
  const body = h('div', null,
    h('div', { class: 'sub' }, `${fmtDateTime(e.createdAt)} · ${(e.createdBy || {}).username || ''} · ${e.v.enrModel || t('noAi')} · ${t('query')}: ${e.v.enrQuery || ''}`),
    e.v.enrStatus && e.v.enrStatus.startsWith('AI_ERROR') ? h('div', { class: 'notice warn' }, e.v.enrStatus) : null,
    sum ? h('div', { class: 'ai-box' }, h('div', { class: 'ai-label' }, '✨ ' + t('aiGenerated')),
      sum.summary ? h('p', null, cite(sum.summary)) : null,
      sum.context && sum.context.length ? [h('h4', null, t('context')), h('ul', null, sum.context.map(x => h('li', null, cite(x))))] : null,
      sum.qira_considerations ? [h('h4', null, t('qiraConsiderations')), h('div', { class: 'kv-grid' }, Object.entries(sum.qira_considerations).filter(([, v]) => v).map(([k, v]) => h('div', { class: 'kv' }, h('div', { class: 'k' }, t('qira_' + k)), h('div', { class: 'v' }, cite(v)))))] : null,
      sum.suggested_actions && sum.suggested_actions.length ? [h('h4', null, t('suggestedActions')), h('ul', null, sum.suggested_actions.map(x => h('li', null, cite(x))))] : null,
      sum.cross_border ? [h('h4', null, t('crossBorder')), h('p', null, cite(sum.cross_border))] : null,
      h('div', { class: 'sub' }, `${t('confidence')}: ${sum.confidence || '—'}`, sum.caveats && sum.caveats.length ? ' · ' + sum.caveats.join(' · ') : '')) : null,
    h('h4', null, `${t('enrichResults')} (${res.length})`),
    res.length ? h('table', { class: 'table compact' }, h('thead', null, h('tr', null, ['#', t('source'), t('date'), t('title'), t('matched'), ''].map(x => h('th', null, x)))),
      h('tbody', null, res.map((r, i) => h('tr', { class: rel.has(i + 1) ? 'row-relevant' : '' }, h('td', null, String(i + 1)), h('td', { class: 'small' }, r.source), h('td', { class: 'small' }, r.date), h('td', null, h('a', { href: r.url, target: '_blank', rel: 'noopener noreferrer' }, r.title || r.url), r.snippet ? h('div', { class: 'sub' }, r.snippet) : null),
        h('td', { class: 'small' }, (r.matched || []).join(', ')), h('td', null, rel.has(i + 1) ? badge('AI ✓', 'b-ok') : null,
          can('triage') ? h('button', { class: 'link', title: t('addAsSourceHelp'), onclick: async () => { await addEvents(sig, [{ stage: 'sourceReport', values: { srcChannel: 'MEDIA', srcText: `${r.source ? r.source + ': ' : ''}${r.title}\n${r.url}\n${r.snippet || ''}` } }], { sourceCount: (Number(sig.a.sourceCount) || 1) + 1 }, 'SOURCE_ADDED', r.source); toast(t('saved')); refresh(); } }, '+ ' + t('addAsSource')) : null))))) : h('p', { class: 'muted' }, t('enrichNoResults')),
    h('div', { class: 'sub' }, Object.entries(src.status || {}).map(([id, st]) => `${id}: ${st.status === 'ok' ? '✓ ' + st.n : '✕ ' + (st.error || '')}`).join(' · ')));
  return latest ? section(t('latestEnrichment'), body) : h('details', { class: 'card' }, h('summary', null, `${fmtDateTime(e.createdAt)} · ${res.length} ${t('results')}`), body);
}
