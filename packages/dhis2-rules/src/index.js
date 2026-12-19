/**
 * dhis2-rules — pure threshold evaluation + ISO week helpers.
 *
 * Host apps supply data fetching / signal creation (see Signal management `ibs.js`).
 *
 * @example
 * import { evaluate, isoWeek, weekEnd } from 'dhis2-rules'
 * const hit = evaluate({ type: 'ABSOLUTE', value: 5, min: 1 }, [2, 3, 8])
 */

/** ISO week string `YYYYWww` for a Date (UTC). */
export function isoWeek(d) {
    const x = new Date(
        Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
    )
    const day = x.getUTCDay() || 7
    x.setUTCDate(x.getUTCDate() + 4 - day)
    const y = x.getUTCFullYear()
    const w = Math.ceil(((x - Date.UTC(y, 0, 1)) / 864e5 + 1) / 7)
    return `${y}W${w}`
}

export function weekEnd(pe) {
    const [y, w] = pe.split('W').map(Number)
    const jan4 = new Date(Date.UTC(y, 0, 4))
    const day = jan4.getUTCDay() || 7
    const mon = new Date(jan4)
    mon.setUTCDate(jan4.getUTCDate() - day + 1 + (w - 1) * 7)
    const sun = new Date(mon)
    sun.setUTCDate(mon.getUTCDate() + 6)
    return sun
}

export function weekStart(pe) {
    const d = weekEnd(pe)
    return new Date(d.getTime() - 6 * 864e5)
}

/** Last N distinct ISO weeks ending at today (oldest → newest). */
export function lastWeeks(n) {
    const out = []
    const d = new Date()
    for (let i = 0; i < n; i++) {
        out.unshift(isoWeek(new Date(d.getTime() - i * 7 * 864e5)))
    }
    return [...new Set(out)]
}

const mean = (a) => a.reduce((s, x) => s + x, 0) / (a.length || 1)
const sd = (a) => {
    const m = mean(a)
    return Math.sqrt(mean(a.map((x) => (x - m) ** 2)))
}

/**
 * Evaluate a threshold rule against a series (oldest → newest; last = current).
 * @param {{ type: 'ABSOLUTE'|'MEAN_SD'|'PCT', value?: number, min?: number }} rule
 * @param {(number|null)[]} series
 * @returns {{ observed: number, threshold: number }|null}
 */
export function evaluate(rule, series) {
    const cur = series[series.length - 1] || 0
    const base = series.slice(0, -1).filter((v) => v !== null)
    if (cur < (Number(rule.min) || 0)) {return null}
    let thr
    if (rule.type === 'ABSOLUTE') {thr = Number(rule.value) || 1}
    else if (rule.type === 'MEAN_SD') {
        if (base.length < 3) {return null}
        thr = Math.max(mean(base) + (Number(rule.value) || 2) * sd(base), 1)
    } else if (rule.type === 'PCT') {
        if (!base.length) {return null}
        thr = Math.max(mean(base) * (1 + (Number(rule.value) || 100) / 100), 1)
    } else {return null}
    return cur >= thr
        ? { observed: cur, threshold: Math.round(thr * 10) / 10 }
        : null
}

/**
 * Match data-element display names to seeded rule templates.
 * @param {Array<{id:string,displayName:string}>} dataElements
 * @param {Array<{re:RegExp, hazard:string, type:string, value:number, min?:number}>} seeds
 */
export function seedRulesFromNames(dataElements, seeds) {
    const rules = []
    for (const s of seeds) {
        const de = dataElements.find(
            (d) =>
                s.re.test(d.displayName) &&
                !/d[ée]c[èe]s|death/i.test(d.displayName)
        )
        if (!de || rules.some((r) => r.dataElement === de.id)) {continue}
        rules.push({
            id: 'ibs_' + de.id,
            name: de.displayName.replace(/^EWARN\s*[:-]\s*/i, ''),
            dataElement: de.id,
            hazard: s.hazard,
            type: s.type,
            value: s.value,
            min: s.min || 1,
            weeks: 8,
            level: 4,
            enabled: true,
        })
    }
    return rules
}
