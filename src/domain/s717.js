// 7-1-7 engine — pure scoring from dhis2-scoring; DHIS2 stage loading stays here.
import {
    ERAS,
    ACTION_TO_ERA,
    DEFAULT_TAXONOMY,
    JEE_AREAS,
    eraLabel as eraLabelPure,
    dayOf as dayOfPure,
    daysBetween as daysBetweenPure,
    compute717 as compute717Pure,
    validateMilestones as validateMilestonesPure,
    median,
    kpis,
    isEvent,
    CELL_CLASS,
    yearOf as yearOfPure,
    periodKey as periodKeyPure,
} from 'dhis2-scoring'
import { fetchTrackerPages } from 'dhis2-tracker'
import { get } from './api.js'
import { cfg } from './config.js'
import { IDS } from './ids.js'
import { currentLanguage } from './language.js'
import { DE_KEY, STAGE_KEY, trackerPath } from './store.js'
import { localDateInput, parseUtc } from './time.js'

export {
    ERAS,
    ACTION_TO_ERA,
    DEFAULT_TAXONOMY,
    JEE_AREAS,
    median,
    kpis,
    isEvent,
    CELL_CLASS,
}


export const eraLabel = (n, short) => eraLabelPure(n, short, currentLanguage())
export const dayOf = (v) => dayOfPure(v, localDateInput)
export const daysBetween = (a, b) => daysBetweenPure(a, b, localDateInput)

export function taxonomy() {
    const c = cfg()
    return c.taxonomy && c.taxonomy.length ? c.taxonomy : DEFAULT_TAXONOMY
}
export function categoryLabel(code, kind) {
    const x = taxonomy().find((t) => t.code === code)
    if (!x) {return code || ''}
    return kind === 'ENABLER' ? x.enabler : x.bottleneck
}
export function themeOf(code) {
    const x = taxonomy().find((t) => t.code === code)
    return x
        ? currentLanguage() === 'fr'
            ? x.themeFr || x.themeEn
            : x.themeEn
        : ''
}

export function compute717(sig, rec = {}) {
    return compute717Pure(sig, rec, {
        sla: (cfg() || {}).sla || {},
        localDateInput,
    })
}

export function validateMilestones(args) {
    const issues = validateMilestonesPure(args, localDateInput)
    const dates = [
        ['emergence', args?.emergence],
        ['detection', args?.detection],
        ['notification', args?.notification],
    ].filter(([, value]) => value)
    for (let i = 1; i < dates.length; i += 1) {
        if (dates[i][1] < dates[i - 1][1]) {
            issues.push(`chronology:${dates[i][0]}Before${dates[i - 1][0]}`)
        }
    }
    return [...new Set(issues)]
}

export function milestoneCorrection(values, previous, reason) {
    const changes = Object.keys(values)
        .filter((key) => String(values[key] ?? '') !== String(previous?.[key] ?? ''))
        .map((key) => ({ field: key, oldValue: previous?.[key] ?? '', newValue: values[key] ?? '' }))
    if (!changes.length) {
        return null
    }
    if (typeof reason !== 'string' || !reason.trim()) {
        throw new Error('A reason is required for milestone corrections.')
    }
    return {
        reason: reason.trim(),
        changes,
    }
}

export function milestoneCorrectionLog(correction) {
    return JSON.stringify({ type: 'MILESTONE_CORRECTION', ...correction })
}

const cache = new Map()
export function clearStageCache() {
    cache.clear()
}
export async function loadStageEvents(stageKey, { force } = {}) {
    const fields =
        'event,trackedEntity,enrollment,orgUnit,occurredAt,createdAt,updatedAt,createdBy[username],dataValues[dataElement,value]'
    const base = `/tracker/events?program=${IDS.program}&programStage=${IDS.stages[stageKey]}&fields=${fields}&pageSize=1000`
    const scoped = trackerPath(base)
    if (!scoped) {return []}
    if (!force && cache.has(scoped)) {return cache.get(scoped)}
    cache.delete(scoped)
    const result = await fetchTrackerPages({
        pageSize: 1000,
        rowsKey: 'events',
        getId: (row) => row?.event,
        fetchPage: async (page) => {
            const response = await get(`${scoped}&page=${page}`)
            return { ...response, pager: response?.pager ?? response?.pageInfo ?? response }
        },
    })
    if (!result.complete) {
        throw new Error(`Incomplete Tracker stage read: ${result.reason}`)
    }
    const out = result.records.map((ev) => {
        const values = ev.dataValues === undefined ? [] : ev.dataValues
        if (!Array.isArray(values) || values.some((d) => !d?.dataElement)) {
            throw new Error('Malformed Tracker stage event response')
        }
        return {
            ...ev,
            stage: STAGE_KEY[IDS.stages[stageKey]] || stageKey,
            v: Object.fromEntries(values.map((d) => [
                DE_KEY[d.dataElement] || d.dataElement,
                d.value,
            ])),
        }
    })
    cache.set(scoped, out)
    return out
}

export function yearOf(sig) {
    return yearOfPure(sig, localDateInput)
}
export function periodKey(sig, gran) {
    return periodKeyPure(sig, gran, localDateInput)
}
export function isFuture(d) {
    const x = parseUtc(d)
    return x && x > new Date()
}
