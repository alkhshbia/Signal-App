/**
 * WHO EWAR map series: hazard counts and attack rate by organisation unit.
 * Attack rate = cases / population × 100,000 when OU population is known;
 * otherwise cases (numerator) so the choropleth still draws.
 */
import { get } from './api.js'
import { reportedCount } from './figures.js'
import { ouAncestor } from './store.js'

let popCache = null

/** Best-effort OU population from attribute values named/coded like population. */
export async function loadOuPopulation({ force = false } = {}) {
    if (popCache && !force) {
        return popCache
    }
    const map = new Map()
    try {
        const r = await get(
            '/organisationUnits?fields=id,attributeValues[value,attribute[id,name,code]]&paging=false'
        )
        for (const o of r.organisationUnits || []) {
            for (const av of o.attributeValues || []) {
                const key = `${av.attribute?.name || ''} ${av.attribute?.code || ''}`.toLowerCase()
                if (!/pop/.test(key)) {
                    continue
                }
                const v = Number(String(av.value || '').replace(/,/g, ''))
                if (Number.isFinite(v) && v > 0) {
                    map.set(o.id, v)
                    break
                }
            }
        }
    } catch {
        /* population optional — maps still draw cases */
    }
    popCache = map
    return map
}

export function countByPlace(sigs, level = 2, { hazard } = {}) {
    const values = new Map()
    for (const s of sigs || []) {
        if (hazard && s?.a?.hazard !== hazard) {
            continue
        }
        const geo = ouAncestor(s.orgUnit, level) || s.orgUnit
        if (!geo) {
            continue
        }
        values.set(geo, (values.get(geo) || 0) + 1)
    }
    return values
}

export function casesByPlace(sigs, level = 2, { hazard } = {}) {
    const values = new Map()
    for (const s of sigs || []) {
        if (hazard && s?.a?.hazard !== hazard) {
            continue
        }
        const geo = ouAncestor(s.orgUnit, level) || s.orgUnit
        if (!geo) {
            continue
        }
        const n = reportedCount(s?.a?.cases)
        if (n === null) {continue}
        values.set(geo, (values.get(geo) || 0) + n)
    }
    return values
}

/**
 * @param {Map<string, number>} popByOu organisation unit id → population
 * @returns {{ values: Map, per: number|null, mode: 'rate'|'cases', hasPopulation: boolean }}
 */
export function attackRateByPlace(
    sigs,
    level = 2,
    popByOu = new Map(),
    { hazard, per = 100000 } = {}
) {
    const cases = casesByPlace(sigs, level, { hazard })
    const validPopulation = (value) =>
        Number.isFinite(Number(value)) && Number(value) > 0
    const hasPopulation = [...(popByOu?.values?.() || [])].some(validPopulation)
    if (!hasPopulation) {
        return {
            values: cases,
            per: null,
            mode: 'cases',
            hasPopulation: false,
        }
    }
    const values = new Map()
    for (const [ou, c] of cases) {
        const pop = Number(popByOu.get(ou))
        if (validPopulation(pop)) {
            values.set(ou, Math.round((1000 * (c / pop) * per) / 10) / 100)
        }
        // Missing denominators remain absent so callers render them as missing.
    }
    return { values, per, mode: 'rate', hasPopulation: true }
}

export function placeTableRows(values, labelFn) {
    return [...(values || new Map()).entries()]
        .map(([id, value]) => ({
            id,
            label: labelFn ? labelFn(id) : id,
            value,
        }))
        .sort((a, b) => b.value - a.value)
}
