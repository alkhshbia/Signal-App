/**
 * Trend Analysis aggregations from loaded signals (no separate TEI store).
 * Optional preferences are private to the authenticated DHIS2 user.
 */
import { get, post, put, ApiError, NS } from './api.js'
import { hazardGroupOf } from './config.js'
import { optLabel } from './options.js'
import { ouAncestor, ouName } from './store.js'
import { parseUtc } from './time.js'

export const TRENDS_PREFS_KEY = 'trends-prefs'
const userPrefsPath = `/userDataStore/${NS}/${TRENDS_PREFS_KEY}`

export async function loadTrendsPrefs() {
    try {
        const prefs = await get(userPrefsPath)
        if (prefs === null || typeof prefs !== 'object' || Array.isArray(prefs)) {
            throw new Error('User preferences had an unexpected response')
        }
        return prefs
    } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
            return {}
        }
        throw error
    }
}

export async function saveTrendsPrefs(prefs) {
    const payload = { ...prefs, updatedAt: new Date().toISOString() }
    let keys
    try {
        keys = await get(`/userDataStore/${NS}`)
    } catch (error) {
        // No namespace yet is the only condition that permits creating it.
        if (!(error instanceof ApiError && error.status === 404)) {
            throw error
        }
        keys = []
    }
    if (!Array.isArray(keys) || keys.some((key) => typeof key !== 'string')) {
        throw new Error('User preference key listing had an unexpected response')
    }
    if (keys.includes(TRENDS_PREFS_KEY)) {
        await put(userPrefsPath, payload)
    } else {
        await post(userPrefsPath, payload)
    }
    return payload
}

function signalDate(s) {
    return parseUtc(s.a?.detectedAt || s.a?.onset || s.enrolledAt)
}

function monthKey(d) {
    if (!d || isNaN(+d)) {
        return null
    }
    const y = d.getUTCFullYear()
    const m = String(d.getUTCMonth() + 1).padStart(2, '0')
    return `${y}-${m}`
}

function monthLabel(key) {
    if (!key) {
        return ''
    }
    const [y, m] = key.split('-')
    const names = [
        'Jan',
        'Feb',
        'Mar',
        'Apr',
        'May',
        'Jun',
        'Jul',
        'Aug',
        'Sep',
        'Oct',
        'Nov',
        'Dec',
    ]
    return `${names[Number(m) - 1] || m} ${y}`
}

/**
 * Filter signals for trend views.
 */
export function filterTrendSignals(
    signals,
    { hazard = '', hazardGroup = '', region = '', source = '', from = '', to = '' } = {}
) {
    return (signals || []).filter((s) => {
        if (hazard && s.a?.hazard !== hazard) {
            return false
        }
        if (hazardGroup && hazardGroupOf(s.a?.hazard) !== hazardGroup) {
            return false
        }
        if (region) {
            const r = ouAncestor(s.orgUnit, 2) || s.orgUnit
            if (r !== region) {
                return false
            }
        }
        if (source && s.a?.source !== source) {
            return false
        }
        const d = signalDate(s)
        if (from && d) {
            const f = parseUtc(from)
            if (f && d < f) {
                return false
            }
        }
        if (to && d) {
            const t = parseUtc(to.length === 10 ? `${to}T23:59:59` : to)
            if (t && d > t) {
                return false
            }
        }
        return true
    })
}

/** Monthly counts for line chart. */
export function signalsOverTime(signals) {
    const map = new Map()
    for (const s of signals || []) {
        const k = monthKey(signalDate(s))
        if (!k) {
            continue
        }
        map.set(k, (map.get(k) || 0) + 1)
    }
    const keys = [...map.keys()].sort()
    return keys.map((k) => ({
        label: monthLabel(k),
        key: k,
        value: map.get(k) || 0,
    }))
}

/** Counts by hazard group for horizontal bars. */
export function signalsByHazardGroup(signals) {
    const map = new Map()
    for (const s of signals || []) {
        const g = hazardGroupOf(s.a?.hazard) || 'UNKNOWN'
        map.set(g, (map.get(g) || 0) + 1)
    }
    return [...map.entries()]
        .map(([g, value]) => ({
            key: g,
            label: optLabel('hazardGroup', g) || g,
            value,
        }))
        .sort((a, b) => b.value - a.value)
}

/** Counts by region (OU level 2) — Map of ouId → count + labeled list. */
export function signalsByRegion(signals, { level = 2 } = {}) {
    const map = new Map()
    for (const s of signals || []) {
        const id = ouAncestor(s.orgUnit, level) || s.orgUnit
        if (!id) {
            continue
        }
        map.set(id, (map.get(id) || 0) + 1)
    }
    const list = [...map.entries()]
        .map(([id, value]) => ({
            key: id,
            label: ouName(id) || id,
            value,
        }))
        .sort((a, b) => b.value - a.value)
    return { values: map, list }
}
