// Risk tools: QIRA (configurable domains, questions, scoring, actions) and the basic 3-question tool.
import { cfg, RISK_ORDER } from './config.js';

function safeEval(expr, vars) {
  const tokens = String(expr).match(/[A-Za-z_][A-Za-z0-9_]*|\d+|&&|\|\||==|!=|>=|<=|[()!<>]|\s+/g) || [];
  if (tokens.join('') !== String(expr)) throw new Error('Invalid scoring rule: ' + expr);
  const js = tokens.map(tk => /^[A-Za-z_]/.test(tk) ? (tk === 'true' || tk === 'false' ? tk : (tk in vars ? JSON.stringify(vars[tk]) : 'false')) : tk).join('');
  // eslint-disable-next-line no-new-func
  return Function('"use strict";return (' + js + ');')();
}

// answers: { Q1: 'YES'|'NO'|'UNKNOWN'|'SKIPPED', ... }
export function computeQira(answers, qiraCfg = cfg().risk.qira) {
  const yesish = (v) => v === 'YES' || v === 'UNKNOWN' || v === true || v === 'true';
  const vars = {};
  for (const d of qiraCfg.domains) for (const q of d.questions) {
    const v = answers[q.code];
    if (q.inverse) vars[q.code + 'N'] = v === 'NO' || v === 'UNKNOWN'; else vars[q.code] = v !== 'SKIPPED' && yesish(v);
  }
  vars.SPREAD = !!(vars.S31 || vars.S32); vars.CAP = !!(vars.C41 || vars.C42N);
  let risk = 'LOW';
  for (const r of qiraCfg.scoring || []) { if (safeEval(r.if, vars)) { risk = r.risk; break; } }
  const drivers = qiraCfg.domains.filter(d => d.questions.some(q => q.inverse ? vars[q.code + 'N'] : vars[q.code])).map(d => d.code);
  return { risk, vars, drivers, actions: (qiraCfg.actionTypes || {})[risk] || [], guidance: (qiraCfg.actions || {})[risk] || [] };
}
export function qiraSkipped(domain, answers) { return !!domain.skipIf && Object.entries(domain.skipIf).every(([k, v]) => answers[k] === v); }

export const BASIC = [
  { code: 'severity', en: 'Severity (deaths, severe illness, vulnerable people)', fr: 'Gravité (décès, formes graves, personnes vulnérables)', options: ['LOW', 'HIGH'] },
  { code: 'spread', en: 'Potential to spread', fr: 'Potentiel de propagation', options: ['LOW', 'HIGH'] },
  { code: 'countermeasures', en: 'Effective countermeasures available locally', fr: 'Contre-mesures efficaces disponibles localement', options: ['YES', 'NO'] }
];
export function computeBasic(ans) {
  const bad = (ans.severity === 'HIGH') + (ans.spread === 'HIGH') + (ans.countermeasures === 'NO');
  const risk = bad === 3 ? 'VERY_HIGH' : bad === 2 ? 'HIGH' : bad === 1 ? 'MODERATE' : 'LOW';
  return { risk, drivers: BASIC.filter(q => (q.code === 'countermeasures' ? ans[q.code] === 'NO' : ans[q.code] === 'HIGH')).map(q => q.code) };
}
