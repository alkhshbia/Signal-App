// What "Draft with AI" in Reports may send, under the same settings as enrichment (Configuration > AI): restricted and
// confidential signals are left out of the figures and tables, and titles are withheld, unless an administrator allows them.
const cell = (c) => (typeof c === 'object' && c ? c.text : c) ?? '';
export const aiMayUse = (ai) => (s) => !!ai.allowConfidential || !s.a.confidentiality || s.a.confidentiality === 'OPEN';

// Plain text of a report model built from allowed signals only.
export function reportFacts(blocks, signals, ai) {
  const titles = ai.shareTitle ? [] : [...new Set(signals.map(s => String(s.a.title || '').trim()).filter(x => x.length > 2))].sort((a, b) => b.length - a.length);
  const text = blocks.filter(b => b && ['bullets', 'kpis', 'table'].includes(b.type)).slice(0, 8).map(b =>
    b.type === 'bullets' ? b.items.map(cell).join('\n') : b.type === 'kpis' ? b.items.map(k => `${k.label}: ${k.value}`).join('; ')
      : [b.head && b.head.map(cell).join(' | '), ...b.rows.slice(0, 15).map(r => r.map(cell).join(' | '))].filter(Boolean).join('\n')).join('\n\n');
  return titles.reduce((out, x) => out.split(x).join('[title withheld]'), text);
}
