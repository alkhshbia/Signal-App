// Open-source enrichment: searches recognised surveillance sources (PubMed, WHO DON, WHO regional feeds, ECDC, outbreak
// news, media) for the signal's hazard and area, then asks the configured AI model to summarise what is relevant.
// Only the hazard, place names, dates and counts are sent: never reporter details; confidential signals are blocked.
import { get, post, put, API } from './api.js';
import { HAZARD_TERMS } from './hazard-terms.js';
import { cfg } from './config.js';
import { S, ouAncestor, ouName } from './store.js';
import { optLabel, getLang } from './i18n.js';
import { aiAvailable, aiChat, aiCfg, parseJsonLoose, findRoute, clearRouteCache } from './ai.js';
import { addEvents } from './workflow.js';
import { dayOf } from './s717.js';

export const DEFAULT_SOURCES = [
  { id: 'pubmed', name: 'PubMed (NCBI)', type: 'pubmed', mode: 'direct', enabled: true, kind: 'literature' },
  { id: 'whodon', name: 'WHO Disease Outbreak News', type: 'whodon', mode: 'direct', enabled: true, kind: 'official' },
  { id: 'emro', name: 'WHO EMRO news', type: 'rss', url: 'https://www.emro.who.int/index.php?format=feed&type=rss', mode: 'route', enabled: true, kind: 'official' },
  { id: 'afro', name: 'WHO AFRO emergencies', type: 'rss', url: 'https://www.afro.who.int/rss/emergencies.xml', mode: 'route', enabled: true, kind: 'official' },
  { id: 'ecdc', name: 'ECDC Communicable disease threats', type: 'rss', url: 'https://www.ecdc.europa.eu/en/taxonomy/term/1307/feed', mode: 'route', enabled: true, kind: 'official' },
  { id: 'ont', name: 'Outbreak News Today', type: 'rss', url: 'https://outbreaknewstoday.com/feed/', mode: 'route', enabled: true, kind: 'news' },
  { id: 'bing', name: 'Bing News (media scan)', type: 'rss-query', url: 'https://www.bing.com/news/search?q={q}&format=rss', mode: 'route', enabled: true, kind: 'media' },
  { id: 'europepmc', name: 'Europe PMC', type: 'europepmc', url: 'https://www.ebi.ac.uk/europepmc/webservices/rest/search?query={q}&format=json&pageSize=10&sort=P_PDATE_D%20desc', mode: 'route', enabled: false, kind: 'literature', note: 'Timed out from this server during setup; enable to retry.' },
  { id: 'reliefweb', name: 'ReliefWeb (OCHA)', type: 'reliefweb', url: 'https://api.reliefweb.int/v2/reports?appname={appname}&query[value]={q}&limit=10&sort[]=date:desc', mode: 'route', enabled: false, kind: 'humanitarian', note: 'Needs an approved ReliefWeb appname (request at apidoc.reliefweb.int).', appname: '' },
  { id: 'gdelt', name: 'GDELT news', type: 'gdelt', url: 'https://api.gdeltproject.org/api/v2/doc/doc?query={q}&mode=artlist&format=json&maxrecords=15&timespan=1month', mode: 'route', enabled: false, kind: 'media', note: 'Not reachable from this server during setup.' },
  { id: 'promed', name: 'ProMED (ISID)', type: 'json', url: '', mode: 'route', enabled: false, kind: 'official', credentials: true, note: 'Subscription required: enter the ProMED API URL and credentials when available.' },
  { id: 'gphin', name: 'GPHIN (Public Health Agency of Canada)', type: 'json', url: '', mode: 'route', enabled: false, kind: 'official', credentials: true, note: 'Restricted to organisations with a public health mandate: enter the API URL and credentials once access is granted.' },
  { id: 'eios', name: 'WHO EIOS', type: 'json', url: '', mode: 'route', enabled: false, kind: 'official', credentials: true, note: 'Restricted: requires EIOS API access (WHO / Member State account).' }
];
export function sources() { const c = cfg(); const saved = c.enrichSources || []; const byId = new Map(saved.map(s => [s.id, s])); return [...DEFAULT_SOURCES.map(d => ({ ...d, ...(byId.get(d.id) || {}) })), ...saved.filter(s => !DEFAULT_SOURCES.some(d => d.id === s.id))]; }

// ---- Keywords ----

export function hazardTerms(code) {
  const c = cfg(); const custom = (c.hazardKeywords || {})[code];
  if (custom && custom.length) return custom;
  if (HAZARD_TERMS[code]) return HAZARD_TERMS[code];
  const lab = (optLabel('hazard', code, 'en') + ' / ' + optLabel('hazard', code, 'fr')).split(/[\/()]/).map(x => x.replace(/suspected|other|cluster|e\.g\./ig, '').trim()).filter(x => x.length > 3);
  return [...new Set(lab)].slice(0, 4);
}
// Terms that cause false matches for a hazard (e.g. "peste" in "peste des petits ruminants")
const NEG_TERMS = { BIO_PLAGUE: ['petits ruminants', 'PPR', 'peste porcine', 'swine fever', 'plague of locusts'], BIO_RABIES: ['rage against'], BIO_AWD: ['vibrio vulnificus'] };
export function negTerms(code) { return (cfg().hazardNegKeywords || {})[code] || NEG_TERMS[code] || []; }
// Neighbouring countries used for cross-border context (configurable; default for Djibouti).
const NEIGHBOURS = { DJ: ['Ethiopia', 'Somalia', 'Somaliland', 'Eritrea', 'Yemen'] };
export function neighbourTerms() { const c = cfg(); return c.enrichNeighbours && c.enrichNeighbours.length ? c.enrichNeighbours : (NEIGHBOURS[(c.countryCode || '').toUpperCase()] || []); }
export function placeTerms(sig) { const lv = [1, 2, 3].map(l => ouAncestor(sig.orgUnit, l)).filter(Boolean).map(ouName).filter(Boolean); return [...new Set(lv)]; }

// What is shared externally (shown to the user before running)
export function sharedFacts(sig) {
  const a = sig.a; const ai = aiCfg();
  return { hazard: optLabel('hazard', a.hazard, 'en'), hazardGroup: optLabel('hazardGroup', a.hazardGroup, 'en'), places: placeTerms(sig), onset: a.onset || '', detected: dayOf(a.detectedAt) || '', cases: a.cases || '', deaths: a.deaths || '', sectors: (a.sectors || '').split(',').filter(Boolean).map(s => optLabel('sector', s, 'en')), stage: a.stage || '', risk: a.risk || '', title: ai.shareTitle ? (a.title || '') : '' };
}
export function enrichBlockedReason(sig) {
  const ai = aiCfg(); if (sig.a.confidentiality && sig.a.confidentiality !== 'OPEN' && !ai.allowConfidential) return 'enrichBlockedConfidential';
  return null;
}

// ---- Fetchers ----
const enc2 = (s) => encodeURIComponent(encodeURIComponent(s)); // DHIS2 routes decode the query once before forwarding
const routeCode = (src) => 'sig-src-' + src.id;
async function routeFetch(src, fullUrl) {
  const u = new URL(fullUrl.replace(/\{[^}]+\}/g, ''));
  const route = await findRoute(routeCode(src)); if (!route) throw new Error('route missing – ask an admin to create source connections');
  const base = new URL(route.url.replace(/\/\*\*$/, '/'));
  let path = u.pathname.startsWith(base.pathname) ? u.pathname.slice(base.pathname.length) : u.pathname.replace(/^\//, '');
  const qs = [...u.searchParams.entries()].map(([k, v]) => `${encodeURIComponent(k)}=${enc2(v)}`).join('&');
  const r = await fetch(`${API}/routes/${route.id}/run/${path}${qs ? '?' + qs : ''}`, { credentials: 'include', signal: AbortSignal.timeout(25000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.text();
}
async function fetchText(src, url) { if (src.mode === 'direct') { const r = await fetch(url, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); } return routeFetch(src, url); }
function parseRss(xml) {
  const d = new DOMParser().parseFromString(xml, 'text/xml'); const items = [...d.querySelectorAll('item, entry')];
  const tx = (n, sel) => { const e = n.querySelector(sel); return e ? (e.textContent || e.getAttribute('href') || '').trim() : ''; };
  return items.map(n => ({ title: tx(n, 'title'), url: tx(n, 'link') || (n.querySelector('link') && n.querySelector('link').getAttribute('href')) || '', date: tx(n, 'pubDate') || tx(n, 'updated') || tx(n, 'published') || tx(n, 'date'), snippet: stripHtml(tx(n, 'description') || tx(n, 'summary') || tx(n, 'content')) }));
}
// DOMParser does not run scripts or load images (safe for untrusted feed HTML)
function stripHtml(s) { const d = new DOMParser().parseFromString(String(s || ''), 'text/html'); return ((d.body && d.body.textContent) || '').replace(/\s+/g, ' ').trim().slice(0, 400); }
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
function score(item, terms, places, since, neg = [], nb = []) {
  const txt = norm(item.title + ' ' + item.snippet); const bad = neg.some(n => txt.includes(norm(n)));
  const hz = bad ? [] : terms.filter(tm => txt.includes(norm(tm))); const pl = places.filter(p => txt.includes(norm(p))); const nbm = nb.filter(p => txt.includes(norm(p)));
  const d = new Date(item.date); const ok = !isNaN(d); const fresh = ok && d >= since; const ageDays = ok ? (Date.now() - d) / 864e5 : null;
  return { hz, pl: [...pl, ...nbm.map(x => x + ' (neighbour)')], fresh, ageDays, s: Math.min(hz.length, 2) * 3 + Math.min(pl.length, 2) * 3 + (nbm.length ? 2 : 0) + (fresh ? 4 : ageDays !== null && ageDays < 365 ? 2 : 0) };
}
// Maximum age kept per source kind (days): literature is useful for longer than news.
const MAX_AGE = { literature: 3650, official: 730, humanitarian: 365, news: 365, media: 365, custom: 730 };

const FETCH = {
  async pubmed(src, q) {
    const term = `(${q.terms.map(x => `"${x}"[tiab]`).join(' OR ')}) AND (${q.places.slice(0, 1).map(x => `"${x}"`).join(' OR ') || '""'})`;
    const s = await (await fetch(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&retmode=json&retmax=10&sort=pub_date&term=${encodeURIComponent(term)}`)).json();
    let ids = (s.esearchresult || {}).idlist || [];
    if (ids.length < 5) { const area = [...q.neighbours, 'Horn of Africa', 'East Africa'].map(x => `"${x}"`).join(' OR '); const s2 = await (await fetch(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&retmode=json&retmax=8&sort=pub_date&term=${encodeURIComponent(`(${q.terms.map(x => `"${x}"[tiab]`).join(' OR ')}) AND (${area}) AND ("last 5 years"[dp])`)}`)).json(); ids = [...new Set([...ids, ...((s2.esearchresult || {}).idlist || [])])]; }
    if (!ids.length) return [];
    const sum = await (await fetch(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&retmode=json&id=${ids.join(',')}`)).json();
    return ids.map(id => sum.result[id]).filter(Boolean).map(x => ({ title: x.title, url: `https://pubmed.ncbi.nlm.nih.gov/${x.uid}/`, date: x.sortpubdate || x.pubdate, snippet: `${x.fulljournalname || x.source || ''} · ${(x.authors || []).slice(0, 3).map(a => a.name).join(', ')}`, forced: true }));
  },
  async whodon(src, q) {
    const f = q.terms.slice(0, 4).map(x => `contains(Title,'${x.replace(/'/g, "''")}')`).join(' or ');
    const r = await (await fetch(`https://www.who.int/api/news/diseaseoutbreaknews?$top=25&$orderby=PublicationDate%20desc&$select=Title,PublicationDate,ItemDefaultUrl,Summary&$filter=${encodeURIComponent(f)}`)).json();
    return (r.value || []).map(v => ({ title: v.Title, url: 'https://www.who.int/emergencies/disease-outbreak-news/item' + v.ItemDefaultUrl, date: v.PublicationDate, snippet: stripHtml(v.Summary), forced: true }));
  },
  async rss(src) { return parseRss(await fetchText(src, src.url)); },
  async 'rss-query'(src, q) {
    // Several queries: main term + country, French term + country, main term + neighbouring countries
    const fr = q.terms.find(x => /[éèêàç]|diarrh[ée]e|rougeole|m[ée]ningite|peste|rage|paludisme/i.test(x));
    const qs = [...new Set([`${q.terms[0]} ${q.places[0] || ''}`, fr ? `${fr} ${q.places[0] || ''}` : null, q.neighbours.length ? `${q.terms[0]} ${q.neighbours.slice(0, 3).join(' OR ')}` : null].filter(Boolean).map(x => x.trim()))];
    const all = []; for (const one of qs) { try { all.push(...parseRss(await fetchText(src, src.url.replace('{q}', one)))); } catch (e) { if (!all.length && one === qs[qs.length - 1]) throw e; } }
    const seen = new Set(); return all.filter(x => !seen.has(x.url) && seen.add(x.url)).map(x => ({ ...x, forced: true }));
  },
  async europepmc(src, q) { const j = JSON.parse(await fetchText(src, src.url.replace('{q}', `(${q.terms.map(x => `"${x}"`).join(' OR ')}) AND "${q.places[0] || ''}"`))); return ((j.resultList || {}).result || []).map(x => ({ title: x.title, url: x.doi ? 'https://doi.org/' + x.doi : `https://europepmc.org/article/${x.source}/${x.id}`, date: x.firstPublicationDate || x.pubYear, snippet: `${x.journalTitle || ''} · ${x.authorString || ''}`.slice(0, 300), forced: true })); },
  async reliefweb(src, q) { const j = JSON.parse(await fetchText(src, src.url.replace('{appname}', src.appname || '').replace('{q}', `${q.terms[0]} ${q.places[0] || ''}`))); return (j.data || []).map(x => ({ title: (x.fields || {}).title, url: (x.fields || {}).url || x.href, date: ((x.fields || {}).date || {}).created, snippet: '', forced: true })); },
  async gdelt(src, q) { const j = JSON.parse(await fetchText(src, src.url.replace('{q}', `${q.terms[0]} ${q.places[0] || ''}`))); return (j.articles || []).map(x => ({ title: x.title, url: x.url, date: x.seendate, snippet: x.domain, forced: true })); },
  async json(src, q) { if (!src.url) throw new Error('no URL configured'); const j = JSON.parse(await fetchText(src, src.url.replace('{q}', `${q.terms[0]} ${q.places[0] || ''}`))); const arr = (src.itemsPath || '').split('.').filter(Boolean).reduce((o, k) => o && o[k], j) || (Array.isArray(j) ? j : j.items || j.results || j.data || []); return arr.map(x => ({ title: x[src.titleField || 'title'], url: x[src.urlField || 'url'], date: x[src.dateField || 'date'], snippet: stripHtml(x[src.snippetField || 'summary'] || ''), forced: true })); }
};

// Run the searches. onProgress(src.id, {status, n, error})
export async function searchSources(sig, { onProgress } = {}) {
  const terms = hazardTerms(sig.a.hazard); const places = placeTerms(sig); const regionName = places[1] || '';
  const since = new Date((new Date(sig.a.onset || sig.a.detectedAt || Date.now())).getTime() - 60 * 864e5);
  const neighbours = neighbourTerms(); const neg = negTerms(sig.a.hazard);
  const q = { terms, places, regionName, neighbours };
  const enabled = sources().filter(s => s.enabled && FETCH[s.type]);
  const results = []; const status = {};
  await Promise.all(enabled.map(async (src) => {
    onProgress && onProgress(src.id, { status: 'running' });
    try {
      const items = await FETCH[src.type](src, q);
      const kept = items.map(it => ({ ...it, ...score(it, terms, places, since, neg, neighbours) })).filter(it => it.hz.length || (it.forced && it.pl.length && !['pubmed', 'whodon'].includes(src.type))).filter(it => it.ageDays === null || it.ageDays <= (src.maxAgeDays || MAX_AGE[src.kind] || 730)).map(it => ({ source: src.name, sourceId: src.id, kind: src.kind, title: stripHtml(it.title || '').slice(0, 300), url: /^https?:\/\//i.test(it.url || '') ? it.url : '', date: it.date ? (isNaN(new Date(it.date)) ? String(it.date) : new Date(it.date).toISOString().slice(0, 10)) : '', snippet: (it.snippet || '').slice(0, 280), matched: [...it.hz, ...it.pl], score: it.s }));
      results.push(...kept.slice(0, 10)); status[src.id] = { status: 'ok', n: kept.length }; onProgress && onProgress(src.id, status[src.id]);
    } catch (e) { status[src.id] = { status: 'error', error: e.message }; onProgress && onProgress(src.id, status[src.id]); }
  }));
  results.sort((a, b) => b.score - a.score || String(b.date).localeCompare(String(a.date)));
  return { query: { terms, places, neighbours, since: since.toISOString().slice(0, 10) }, results: results.slice(0, 30), status };
}

export async function aiSummarise(sig, found) {
  const facts = sharedFacts(sig); const lang = ({ en: 'English', fr: 'French', ar: 'Arabic' })[getLang()] || 'English';
  const items = found.results.map((r, i) => `[${i + 1}] (${r.source}, ${r.date || 'n.d.'}) ${r.title}${r.snippet ? ' — ' + r.snippet : ''}`).join('\n');
  const sys = `You are an epidemic intelligence analyst supporting a national public health emergency operations centre. You enrich a public health signal using open sources. Be factual and cautious, cite sources by their [number], never invent sources, and say when the sources do not mention the place or hazard. Answer in ${lang}. Return ONLY valid JSON.`;
  const user = `SIGNAL (shared facts only):\n${JSON.stringify(facts)}\n\nOPEN-SOURCE RESULTS:\n${items || '(none found)'}\n\nReturn JSON with keys:\n{"summary": "3-5 sentence situational summary relevant to this signal",\n "context": ["bullet: recent similar events / epidemiological background, with [n] citations"],\n "relevant_sources": [numbers of results that are relevant],\n "qira_considerations": {"exposure": "", "severity": "", "spread": "", "capacity": ""},\n "suggested_actions": ["bullet"],\n "cross_border": "risk of spread across borders or to neighbouring areas, or empty",\n "confidence": "low|medium|high",\n "caveats": ["bullet"]}`;
  const out = await aiChat([{ role: 'system', content: sys }, { role: 'user', content: user }], { json: true, maxTokens: 1500 });
  const parsed = parseJsonLoose(out.text) || { summary: out.text };
  return { ...parsed, _model: `${out.provider}/${out.model}`, _ms: out.ms };
}

// Full run: search, optional AI, store as an enrichment event on the signal.
export async function runEnrichment(sig, { useAi = true, onProgress } = {}) {
  const block = enrichBlockedReason(sig); if (block) throw new Error(block);
  const found = await searchSources(sig, { onProgress });
  let summary = null, status = 'SEARCH_ONLY', model = '';
  if (useAi && await aiAvailable()) {
    onProgress && onProgress('ai', { status: 'running' });
    try { summary = await aiSummarise(sig, found); status = 'OK'; model = summary._model; onProgress && onProgress('ai', { status: 'ok' }); }
    catch (e) { status = 'AI_ERROR: ' + e.message.slice(0, 200); onProgress && onProgress('ai', { status: 'error', error: e.message }); }
  }
  let srcJson = JSON.stringify({ query: found.query, status: found.status, results: found.results });
  while (srcJson.length > 48000 && found.results.length) { found.results.pop(); srcJson = JSON.stringify({ query: found.query, status: found.status, results: found.results }); }
  const values = { enrQuery: `${found.query.terms.join(', ')} | ${found.query.places.join(', ')} | since ${found.query.since}`, enrSources: srcJson, enrSummary: summary ? JSON.stringify(summary).slice(0, 48000) : '', enrModel: model, enrStatus: status, enrUser: S.me.username };
  return addEvents(sig, [{ stage: 'enrichment', values }], null, 'ENRICHED', `${found.results.length} results${model ? ' · ' + model : ''}`);
}

// Admin: create or update one route per routed source (public read so any app user can run the search).
export async function ensureSourceRoutes() {
  const out = [];
  for (const src of sources().filter(s => s.mode === 'route' && s.url)) {
    const u = new URL(src.url.replace(/\{[^}]+\}/g, 'x')); const url = `${u.protocol}//${u.host}/**`;
    const body = { name: 'Signal management – source ' + src.name, code: routeCode(src), url, disabled: false, responseTimeoutSeconds: 30, sharing: { public: 'r-------', external: false, users: {}, userGroups: {} } };
    try {
      const ex = await findRoute(routeCode(src));
      if (ex) { // a route with a stored credential is left untouched (an update would erase the secret)
        const cur = await get(`/routes/${ex.id}?fields=auth`); if (cur.auth) { out.push({ id: src.id, ok: true, kept: true }); continue; }
        const r = await fetch(`${API}/routes/${ex.id}`, { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json-patch+json' }, body: JSON.stringify([{ op: 'replace', path: '/url', value: url }, { op: 'replace', path: '/name', value: body.name }, { op: 'add', path: '/responseTimeoutSeconds', value: 30 }]) });
        if (!r.ok) throw new Error('HTTP ' + r.status);
      } else await post('/routes', body);
      out.push({ id: src.id, ok: true }); clearRouteCache();
    }
    catch (e) { out.push({ id: src.id, ok: false, error: e.message }); }
  }
  return out;
}

// Admin: store a credential for a restricted source (GPHIN, EIOS, ProMED...) in its route; never saved in the app config.
export async function setSourceCredential(src, header, value) {
  const ex = await findRoute(routeCode(src)); if (!ex) throw new Error('Create the source connection first.');
  const cur = await get(`/routes/${ex.id}?fields=id,name,code,url,headers,disabled,sharing`);
  await put(`/routes/${ex.id}`, { ...cur, auth: { type: 'api-headers', headers: { [header]: value } } });
  clearRouteCache(); return true;
}
