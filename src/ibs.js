// Indicator-based signals: threshold rules on aggregate weekly data.
// One signal per rule + org unit + week (ibsKey is a unique attribute), so re-running never duplicates.
import { get } from './api.js';
import { cfg } from './config.js';
import { S, ouName, ouAncestor } from './store.js';
import { createSignal, setAttrs } from './workflow.js';
import { utcStamp } from './ui.js';

// ISO week helpers
export function isoWeek(d) {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = x.getUTCDay() || 7; x.setUTCDate(x.getUTCDate() + 4 - day);
  const y = x.getUTCFullYear(); const w = Math.ceil(((x - Date.UTC(y, 0, 1)) / 864e5 + 1) / 7);
  return `${y}W${w}`;
}
export function weekStart(pe) { const d = weekEnd(pe); return new Date(d.getTime() - 6 * 864e5); }
export function weekEnd(pe) { // Sunday of ISO week
  const [y, w] = pe.split('W').map(Number);
  const jan4 = new Date(Date.UTC(y, 0, 4)); const day = jan4.getUTCDay() || 7;
  const mon = new Date(jan4); mon.setUTCDate(jan4.getUTCDate() - day + 1 + (w - 1) * 7);
  const sun = new Date(mon); sun.setUTCDate(mon.getUTCDate() + 6); return sun;
}
function lastWeeks(n) { const out = []; const d = new Date(); for (let i = 0; i < n; i++) { out.unshift(isoWeek(new Date(d.getTime() - i * 7 * 864e5))); } return [...new Set(out)]; }
const mean = (a) => a.reduce((s, x) => s + x, 0) / (a.length || 1);
const sd = (a) => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))); };

export function evaluate(rule, series) { // series: values oldest→newest, last = current week
  const cur = series[series.length - 1] || 0; const base = series.slice(0, -1).filter(v => v !== null);
  if (cur < (Number(rule.min) || 0)) return null;
  let thr;
  if (rule.type === 'ABSOLUTE') thr = Number(rule.value) || 1;
  else if (rule.type === 'MEAN_SD') { if (base.length < 3) return null; thr = Math.max(mean(base) + (Number(rule.value) || 2) * sd(base), 1); }
  else if (rule.type === 'PCT') { if (!base.length) return null; thr = Math.max(mean(base) * (1 + (Number(rule.value) || 100) / 100), 1); }
  else return null;
  return cur >= thr ? { observed: cur, threshold: Math.round(thr * 10) / 10 } : null;
}

export async function runScan({ onProgress, weeksBack = 1, dryRun = false, closeHistorical = true } = {}) {
  const c = cfg(); const rules = (c.ibsRules || []).filter(r => r.enabled !== false);
  const result = { created: 0, updated: 0, skipped: 0, historical: 0, errors: [], preview: [] };
  if (!rules.length) return result;
  const maxBase = Math.max(...rules.map(r => Number(r.weeks) || 8));
  const pes = lastWeeks(maxBase + weeksBack + 1).slice(0, -1); // exclude the running week
  const scanPes = pes.slice(-weeksBack);
  const roots = [...S.ous.values()].filter(o => o.level === 1).map(o => o.id);
  const byKey = new Map(S.signals.filter(s => s.a.ibsKey).map(s => [s.a.ibsKey, s]));
  let i = 0;
  for (const rule of rules) {
    i++; onProgress && onProgress(i, rules.length);
    const level = Number(rule.level) || 4;
    // Raw data values (not analytics): always current, and weekly periods are often missing from analytics tables.
    // Values are summed over category option combos and rolled up to the rule's org unit level.
    let rows;
    try {
      const start = weekStart(pes[0]).toISOString().slice(0, 10), end = weekEnd(pes[pes.length - 1]).toISOString().slice(0, 10);
      rows = [];
      for (const root of roots) {
        const dv = await get(`/dataValueSets?dataElement=${rule.dataElement}&orgUnit=${root}&children=true&startDate=${start}&endDate=${end}`);
        for (const v of dv.dataValues || []) { const up = ouAncestor(v.orgUnit, level); if (up && pes.includes(v.period)) rows.push([rule.dataElement, v.period, up, v.value]); }
      }
    } catch (e) { result.errors.push(`${rule.name}: ${e.message}`); continue; }
    const series = new Map();
    for (const [, pe, ou, val] of rows) { if (!series.has(ou)) series.set(ou, {}); const m = series.get(ou); m[pe] = (m[pe] || 0) + Number(val); }
    for (const [ou, m] of series) {
      for (const pe of scanPes) {
        const idx = pes.indexOf(pe); const window = pes.slice(Math.max(0, idx - (Number(rule.weeks) || 8)), idx + 1).map(p => m[p] ?? null); // null = no report that week (excluded from the baseline)
        const hit = evaluate(rule, window);
        if (!hit) continue;
        const ibsKey = `${rule.id}|${ou}|${pe}`;
        const ibsValues = { ibsRule: rule.id, ibsDataElement: rule.dataElement, ibsPeriod: pe, ibsObserved: hit.observed, ibsThreshold: hit.threshold, ibsType: rule.type, ibsTrend: JSON.stringify(window.map((v, k) => [pes[Math.max(0, idx - window.length + 1) + k], v])) };
        const existing = byKey.get(ibsKey);
        const ageWeeks = (Date.now() - weekEnd(pe)) / (7 * 864e5);
        const isHist = ageWeeks > (c.historicalWeeks || 4);
        if (dryRun) {
          if (existing) result.skipped++; else { result.created++; if (isHist) result.historical++; if (result.preview.length < 200) result.preview.push({ rule: rule.name, ou: ouName(ou), pe, observed: hit.observed, threshold: hit.threshold, historical: isHist }); }
          continue;
        }
        try {
          if (existing) {
            if (String(existing.a.cases) !== String(hit.observed)) { await setAttrs(existing, { cases: hit.observed }, 'IBS_UPDATE', `Observed ${hit.observed} (threshold ${hit.threshold})`); result.updated++; }
            else result.skipped++;
            continue;
          }
          const sig = await createSignal({
            method: 'IBS', source: 'IBS_SYSTEM', hazard: rule.hazard, orgUnit: ou, title: `${rule.name}: ${hit.observed} (≥ ${hit.threshold}) – ${ouName(ou)} ${pe}`,
            report: `Threshold rule "${rule.name}" crossed in ${ouName(ou)} for ${pe}: observed ${hit.observed}, threshold ${hit.threshold} (${rule.type}).`,
            onset: weekEnd(pe).toISOString().slice(0, 10), detectedAt: utcStamp(weekEnd(pe)), cases: hit.observed, ibsKey, historical: isHist, closeHistorical, ibs: ibsValues
          });
          byKey.set(ibsKey, sig); result.created++; if (isHist) result.historical++;
        } catch (e) { result.errors.push(`${rule.name} ${ouName(ou)} ${pe}: ${e.message}`); }
      }
    }
  }
  return result;
}

// Default rules seeded from the instance's weekly dataset by name (French or English labels).
const SEED = [
  { re: /chol[ée]ra.*cas|cholera.*case/i, hazard: 'BIO_AWD', type: 'ABSOLUTE', value: 1 },
  { re: /diarrh[ée]e aqueuse|watery diarr/i, hazard: 'BIO_AWD', type: 'MEAN_SD', value: 2, min: 5 },
  { re: /\bFHV\b.*cas|haemorrhagic|hémorragique.*cas/i, hazard: 'BIO_VHF', type: 'ABSOLUTE', value: 1 },
  { re: /\bPFA\b.*cas|paralysie flasque|flaccid/i, hazard: 'BIO_AFP', type: 'ABSOLUTE', value: 1 },
  { re: /rougeole.*cas|measles.*case/i, hazard: 'BIO_MEASLES', type: 'ABSOLUTE', value: 3 },
  { re: /m[ée]ningite.*cas|meningitis.*case/i, hazard: 'BIO_MENINGITIS', type: 'ABSOLUTE', value: 1 },
  { re: /peste.*cas|plague.*case/i, hazard: 'BIO_PLAGUE', type: 'ABSOLUTE', value: 1 },
  { re: /dipht[ée]rie.*cas|diphtheria.*case/i, hazard: 'BIO_DIPHTHERIA', type: 'ABSOLUTE', value: 1 },
  { re: /dengue.*cas|dengue.*case/i, hazard: 'BIO_DENGUE', type: 'MEAN_SD', value: 2, min: 5 },
  { re: /paludisme.*confirm|malaria.*confirm/i, hazard: 'BIO_MALARIA', type: 'MEAN_SD', value: 2, min: 10 },
  { re: /shigell|diarrh[ée]e sanglante|bloody diarr/i, hazard: 'BIO_BLOODY_DIARRHOEA', type: 'MEAN_SD', value: 2, min: 5 },
  { re: /rage.*cas|rabies.*case/i, hazard: 'BIO_RABIES', type: 'ABSOLUTE', value: 1 }
];
export async function seedRules(dataSetId) {
  const ds = await get(`/dataSets/${dataSetId}?fields=dataSetElements[dataElement[id,displayName]]`);
  const des = ds.dataSetElements.map(x => x.dataElement);
  const rules = [];
  for (const s of SEED) {
    const de = des.find(d => s.re.test(d.displayName) && !/d[ée]c[èe]s|death/i.test(d.displayName));
    if (!de || rules.some(r => r.dataElement === de.id)) continue;
    rules.push({ id: 'ibs_' + de.id, name: de.displayName.replace(/^EWARN\s*[:-]\s*/i, ''), dataElement: de.id, hazard: s.hazard, type: s.type, value: s.value, min: s.min || 1, weeks: 8, level: 4, enabled: true });
  }
  return rules;
}
