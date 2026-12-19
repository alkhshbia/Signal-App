// App Hub review: "Draft with AI" in Reports applies the same privacy settings as enrichment (Configuration › AI).
// - Restricted or confidential signals are left out unless "Allow confidential signals" is on: any bullet or table
//   row that names such a signal (by key or title) is dropped before the text is sent.
// - Signal titles are replaced unless "Share signal title with AI" is on.
// Only bullet, KPI and table blocks of the report are used, as before; counts and rates are not personal data.

export const TITLE_WITHHELD = '[title withheld]'

const cellText = (c) => (typeof c === 'object' && c ? c.text : c) ?? ''
const isConfidential = (s) =>
    !!(s && s.a && s.a.confidentiality && s.a.confidentiality !== 'OPEN')

/**
 * @param {Array} blocks report model blocks
 * @param {Array} signals the signals the report can mention (all loaded signals is a safe superset)
 * @param {{allowConfidential?: boolean, shareTitle?: boolean}} ai the AI settings (aiCfg())
 * @returns {{ text: string, droppedRows: number, withheldTitles: number }}
 */
export function reportAiFacts(blocks, signals, ai = {}) {
    const hidden = (signals || []).filter(
        (s) => !ai.allowConfidential && isConfidential(s)
    )
    const hiddenTerms = hidden
        .flatMap((s) => [s.a.key, s.a.title])
        .filter((x) => x && String(x).trim().length >= 3)
        .map(String)
    const titles = ai.shareTitle
        ? []
        : [
              ...new Set(
                  (signals || [])
                      .map((s) => s && s.a && s.a.title)
                      .filter((x) => x && String(x).trim().length >= 3)
                      .map(String)
              ),
          ].sort((a, b) => b.length - a.length)
    let droppedRows = 0
    let withheldTitles = 0
    const names = (txt) => hiddenTerms.some((k) => String(txt).includes(k))
    const redact = (txt) => {
        let out = String(txt ?? '')
        for (const t of titles) {
            if (out.includes(t)) {
                out = out.split(t).join(TITLE_WITHHELD)
                withheldTitles++
            }
        }
        return out
    }
    const keep = (txt) => {
        if (names(txt)) {
            droppedRows++
            return false
        }
        return true
    }
    const text = (blocks || [])
        .filter((b) => b && ['bullets', 'kpis', 'table'].includes(b.type))
        .slice(0, 8)
        .map((b) => {
            if (b.type === 'bullets') {
                return (b.items || []).filter(keep).map(redact).join('\n')
            }
            if (b.type === 'kpis') {
                return (b.items || [])
                    .map((k) => `${k.label}: ${k.value}`)
                    .join('; ')
            }
            const rows = (b.rows || [])
                .map((r) => r.map(cellText))
                .filter((r) => keep(r.join(' | ')))
                .slice(0, 15)
                .map((r) => r.map(redact).join(' | '))
            return [b.head && b.head.join(' | '), ...rows]
                .filter(Boolean)
                .join('\n')
        })
        .join('\n\n')
    return { text, droppedRows, withheldTitles }
}
