/**
 * WHO EWAR reporting-site KPIs (Tables 22 & 28) — enrolled sites + weekly submissions.
 * Persists in dataStore key `reporting-sites`.
 */
import { dsGet, dsSet } from './api.js'

export const WEEK_STATUSES = ['REPORTED', 'ZERO', 'MISSING']

const KEY = 'reporting-sites'

export function emptyReportingState() {
    return { sites: [], weeks: [], updatedAt: null }
}

export async function loadReportingSites() {
    const raw = await dsGet(KEY, null)
    if (!raw || typeof raw !== 'object') {
        return emptyReportingState()
    }
    const normalized = normalizeReportingState({
        sites: Array.isArray(raw.sites) ? raw.sites : [],
        weeks: Array.isArray(raw.weeks) ? raw.weeks : [],
        updatedAt: raw.updatedAt || null,
    })
    return normalized
}

/**
 * Keep only DHIS2 organisation-unit sites. Free-text names from 2.0.0 are dropped
 * (they cannot be keyed to the org-unit tree). Weeks are remapped to org unit ids.
 */
export function normalizeReportingState(state) {
    const sites = []
    const idMap = new Map()
    for (const s of state?.sites || []) {
        const ouId = s.orgUnitId || s.orgUnit || null
        if (!ouId) {
            continue
        }
        idMap.set(s.id, ouId)
        sites.push({
            id: ouId,
            orgUnitId: ouId,
            name: s.name || ouId,
            path: s.path || '',
            level: s.level != null ? +s.level : null,
            active: s.active !== false,
            enrolledAt: s.enrolledAt || null,
            partnerId: s.partnerId || '',
        })
    }
    const weeks = []
    const seen = new Set()
    for (const w of state?.weeks || []) {
        const siteId = idMap.get(w.siteId) || w.siteId
        if (!sites.some((s) => s.id === siteId)) {
            continue
        }
        const key = `${w.weekStart}|${siteId}`
        if (seen.has(key)) {
            continue
        }
        seen.add(key)
        weeks.push({ ...w, siteId })
    }
    return {
        sites,
        weeks,
        updatedAt: state?.updatedAt || null,
    }
}

export function siteFromOrgUnit(ou) {
    if (!ou?.id) {
        return null
    }
    return {
        id: ou.id,
        orgUnitId: ou.id,
        name: ou.displayName || ou.name || ou.id,
        path: ou.path || '',
        level: ou.level != null ? +ou.level : null,
        active: true,
        enrolledAt: new Date().toISOString(),
    }
}

/** Org units at `level` that sit under `parent` (path contains parent id). */
export function descendantsAtLevel(ous, parentId, level) {
    const list = ous instanceof Map ? [...ous.values()] : [...(ous || [])]
    const parent = list.find((o) => o.id === parentId)
    if (!parent) {
        return []
    }
    const want = +level
    const prefix = parent.path || `/${parent.id}`
    return list.filter((o) => {
        if (+o.level !== want) {
            return false
        }
        if (o.id === parentId) {
            return true
        }
        const p = o.path || ''
        return p === prefix || p.startsWith(`${prefix}/`) || p.includes(`/${parentId}/`)
    })
}

export function searchOrgUnits(ous, query, { limit = 25 } = {}) {
    const q = String(query || '')
        .trim()
        .toLowerCase()
    if (!q) {
        return []
    }
    const list = ous instanceof Map ? [...ous.values()] : [...(ous || [])]
    return list
        .filter((o) =>
            String(o.displayName || o.name || '')
                .toLowerCase()
                .includes(q)
        )
        .sort((a, b) =>
            String(a.displayName || '').localeCompare(String(b.displayName || ''))
        )
        .slice(0, limit)
}

export async function saveReportingSites(state) {
    const clean = {
        sites: state.sites || [],
        weeks: state.weeks || [],
        updatedAt: new Date().toISOString(),
    }
    await dsSet(KEY, clean)
    return clean
}

export { weekStartOf } from './time.js'

/**
 * Coverage / completeness / timeliness / zero-report compliance for a week.
 * @param {{ sites: object[], weeks: object[] }} state
 * @param {string} weekStart YYYY-MM-DD
 */
export function computeSiteKpis(state, weekStart) {
    const sites = (state?.sites || []).filter((s) => s.active !== false)
    const enrolled = sites.length
    const rows = (state?.weeks || []).filter((w) => w.weekStart === weekStart)
    const bySite = new Map(rows.map((r) => [r.siteId, r]))

    let reported = 0
    let zero = 0
    let missing = 0
    let onTime = 0

    for (const site of sites) {
        const row = bySite.get(site.id)
        const status = row?.status || 'MISSING'
        if (status === 'REPORTED') {
            reported += 1
        } else if (status === 'ZERO') {
            zero += 1
        } else {
            missing += 1
        }
        if (row && row.onTime !== false && status !== 'MISSING') {
            onTime += 1
        }
    }

    const submitted = reported + zero
    const pct = (n, d) => (d ? Math.round((1000 * n) / d) / 10 : null)

    return {
        weekStart,
        enrolled,
        reported,
        zero,
        missing,
        submitted,
        onTime,
        coveragePct: pct(submitted, enrolled), // sites that reported or zero-reported
        completenessPct: pct(submitted, enrolled),
        timelinessPct: pct(onTime, enrolled),
        zeroCompliancePct: pct(zero, enrolled),
    }
}

export function upsertSite(state, site) {
    const sites = [...(state.sites || [])]
    const key = site.orgUnitId || site.id
    const i = sites.findIndex((s) => s.id === key || s.orgUnitId === key)
    if (i >= 0) {
        sites[i] = { ...sites[i], ...site, id: key, orgUnitId: key }
    } else {
        sites.push({ ...site, id: key, orgUnitId: key })
    }
    return { ...state, sites }
}

export function enrollOrgUnits(state, ous) {
    let next = state
    for (const ou of ous || []) {
        const site = siteFromOrgUnit(ou)
        if (site) {
            next = upsertSite(next, site)
        }
    }
    return next
}

export function unenrollSite(state, orgUnitId) {
    const sites = (state.sites || []).map((s) =>
        s.id === orgUnitId || s.orgUnitId === orgUnitId
            ? { ...s, active: false }
            : s
    )
    return { ...state, sites }
}

export function upsertWeekSubmission(state, row) {
    const weeks = [...(state.weeks || [])]
    const i = weeks.findIndex(
        (w) => w.weekStart === row.weekStart && w.siteId === row.siteId
    )
    if (i >= 0) {
        weeks[i] = { ...weeks[i], ...row }
    } else {
        weeks.push(row)
    }
    return { ...state, weeks }
}
