// Indicator-based signals: threshold rules on aggregate weekly data.
// One signal per rule + org unit + week (ibsKey is a unique attribute), so re-running never duplicates.
import {
  evaluate,
  isoWeek,
  weekStart,
  weekEnd,
  lastWeeks,
  seedRulesFromNames,
} from 'dhis2-rules';
import { get, findById } from './api.js';
import { cfg } from './config.js';
import { S, ouName, ouAncestor } from './store.js';
import { utcStamp } from './time.js';
import { createSignal, setAttrs } from './workflow.js';

export { evaluate, isoWeek, weekStart, weekEnd };

export async function runScan({ onProgress, weeksBack = 1, dryRun = false, closeHistorical = true } = {}) {
  const c = cfg(); const rules = (c.ibsRules || []).filter(r => r.enabled !== false);
  const result = { created: 0, updated: 0, skipped: 0, historical: 0, errors: [], preview: [] };
  if (!rules.length) {return result;}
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
        for (const v of dv.dataValues || []) { const up = ouAncestor(v.orgUnit, level); if (up && pes.includes(v.period)) {rows.push([rule.dataElement, v.period, up, v.value]);} }
      }
    } catch (e) { result.errors.push(`${rule.name}: ${e.message}`); continue; }
    const series = new Map();
    for (const [, pe, ou, val] of rows) { if (!series.has(ou)) {series.set(ou, {});} const m = series.get(ou); m[pe] = (m[pe] || 0) + Number(val); }
    for (const [ou, m] of series) {
      for (const pe of scanPes) {
        const idx = pes.indexOf(pe); const window = pes.slice(Math.max(0, idx - (Number(rule.weeks) || 8)), idx + 1).map(p => m[p] ?? null); // null = no report that week (excluded from the baseline)
        const hit = evaluate(rule, window);
        if (!hit) {continue;}
        const ibsKey = `${rule.id}|${ou}|${pe}`;
        const ibsValues = { ibsRule: rule.id, ibsDataElement: rule.dataElement, ibsPeriod: pe, ibsObserved: hit.observed, ibsThreshold: hit.threshold, ibsType: rule.type, ibsTrend: JSON.stringify(window.map((v, k) => [pes[Math.max(0, idx - window.length + 1) + k], v])) };
        const existing = byKey.get(ibsKey);
        const ageWeeks = (Date.now() - weekEnd(pe)) / (7 * 864e5);
        const isHist = ageWeeks > (c.historicalWeeks || 4);
        if (dryRun) {
          if (existing) {result.skipped++;} else { result.created++; if (isHist) {result.historical++;} if (result.preview.length < 200) {result.preview.push({ rule: rule.name, ou: ouName(ou), pe, observed: hit.observed, threshold: hit.threshold, historical: isHist });} }
          continue;
        }
        try {
          if (existing) {
            if (String(existing.a.cases) !== String(hit.observed)) { await setAttrs(existing, { cases: hit.observed }, 'IBS_UPDATE', `Observed ${hit.observed} (threshold ${hit.threshold})`); result.updated++; }
            else {result.skipped++;}
            continue;
          }
          const sig = await createSignal({
            method: 'IBS', source: 'IBS_SYSTEM', hazard: rule.hazard, orgUnit: ou, title: `${rule.name}: ${hit.observed} (≥ ${hit.threshold}) – ${ouName(ou)} ${pe}`,
            report: `Threshold rule "${rule.name}" crossed in ${ouName(ou)} for ${pe}: observed ${hit.observed}, threshold ${hit.threshold} (${rule.type}).`,
            onset: weekEnd(pe).toISOString().slice(0, 10), detectedAt: utcStamp(weekEnd(pe)), cases: hit.observed, ibsKey, historical: isHist, closeHistorical, ibs: ibsValues
          });
          byKey.set(ibsKey, sig); result.created++; if (isHist) {result.historical++;}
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
  if (!dataSetId) {
    return [];
  }
  // Filter probe first so a wrong/missing default UID does not 404 in the console.
  const found = await findById('dataSets', dataSetId, { fields: 'id' });
  if (!found) {
    return [];
  }
  const ds = await get(
    `/dataSets/${dataSetId}?fields=dataSetElements[dataElement[id,displayName]]`
  );
  const des = (ds.dataSetElements || []).map((x) => x.dataElement);
  return seedRulesFromNames(des, SEED);
}
