/**
 * Cases registry — Tracker program TEIs (Signal cases), usable from Tracker Capture.
 * Sequence helpers may use dataStore `cases-seq`; case records live in tracker.
 */
import {
    attrList,
    attachEvents,
    dvList,
    fetchTrackerPages,
    toSignal as toTei,
    trackerImport,
} from 'dhis2-tracker'
import { get, newUid } from './api.js'
import { IDS } from './ids.js'
import { optLabel } from './options.js'
import { listProgramOrgUnitIds } from './programOrgUnits.js'
import { probeProgram, PROGRAM_PROBE_STATUS } from './programProbe.js'
import {
    S,
    ouName,
    trackerPath,
} from './store.js'

export const CASE_STATUSES = [
    'SUSPECTED',
    'PROBABLE',
    'CONFIRMED',
    'UNDER_INVESTIGATION',
]
export const CASE_OUTCOMES = [
    'UNKNOWN',
    'RECOVERED',
    'HOSPITALIZED',
    'DIED',
    'LOST_TO_FOLLOW_UP',
]
export const LAB_RESULTS = ['PENDING', 'POSITIVE', 'NEGATIVE', 'INCONCLUSIVE']

const C = () => IDS.cases

function nextCaseId(existing, year) {
    let max = 0
    const re = new RegExp(`^CASE-${year}-(\\d+)$`)
    for (const c of existing || []) {
        const m = String(c.id || c.a?.caseKey || '').match(re)
        if (m) {
            max = Math.max(max, Number(m[1]) || 0)
        }
    }
    return `CASE-${year}-${String(max + 1).padStart(4, '0')}`
}

/** Map tracker TEI → flat case row for the Cases page. */
export function toCase(te) {
    const ids = C()
    const base = toTei(te, {
        program: ids.program,
        attributes: ids.attributes,
    })
    attachEvents(base, te, {
        program: ids.program,
        stages: { registration: ids.stage },
        des: ids.des,
    })
    const ev =
        (base.events || []).find((e) => e.stage === 'registration') ||
        (base.events || [])[0] ||
        { v: {} }
    const a = base.a || {}
    return {
        uid: base.id,
        id: a.caseKey || base.id,
        signalId: a.signalTei || '',
        signalKey: a.signalKey || '',
        hazard: a.hazard || '',
        orgUnit: base.orgUnit,
        location: a.location || ouName(base.orgUnit),
        onset: a.onset || '',
        status: ev.v?.classification || 'SUSPECTED',
        outcome: ev.v?.outcome || 'UNKNOWN',
        labResult: ev.v?.labResult || 'PENDING',
        enrollment: base.enrollment,
        enrolledAt: base.enrolledAt,
        eventId: ev.event,
        a,
        events: base.events,
    }
}

export async function loadCases() {
    const ids = C()
    const fields =
        'trackedEntity,orgUnit,createdAt,attributes[attribute,value],enrollments[enrollment,program,orgUnit,enrolledAt,occurredAt,status,events[event,programStage,occurredAt,createdAt,updatedAt,status,dataValues[dataElement,value]]]'
    const base = `/tracker/trackedEntities?program=${ids.program}&fields=${fields}&pageSize=200`
    const scoped = trackerPath(base)
    if (!scoped) {
        casesPagination = { complete: false, pages: 0, reason: 'NO_ORG_UNITS' }
        return []
    }
    const result = await fetchTrackerPages({
        pageSize: 200,
        fetchPage: (page) => get(`${scoped}&page=${page}`),
    })
    casesPagination = {
        complete: result.complete,
        pages: result.pages,
        reason: result.reason,
    }
    return result.complete ? result.records.map(toCase) : []
}

let casesPagination = { complete: true, pages: 0, reason: null }
export const getCasesPagination = () => casesPagination

export async function loadCasesSnapshot() {
    const probe = await probeProgram(C().program)
    if (probe.status !== PROGRAM_PROBE_STATUS.INSTALLED) {
        const status = probe.status === PROGRAM_PROBE_STATUS.MISSING
            ? 'MISSING'
            : probe.status === PROGRAM_PROBE_STATUS.DENIED
              ? 'DENIED'
              : 'FAILED'
        return { cases: [], status, reason: probe.status, error: probe.message }
    }
    try {
        const records = await loadCases()
        const pagination = getCasesPagination()
        if (!pagination.complete) {
            const status = pagination.reason === 'NO_ORG_UNITS'
                ? 'DENIED'
                : pagination.reason === 'REQUEST_FAILED'
                  ? 'FAILED'
                  : 'PARTIAL'
            return { cases: [], status, reason: pagination.reason }
        }
        return {
            cases: records,
            status: records.length ? 'COMPLETE' : 'EMPTY',
            reason: null,
        }
    } catch (error) {
        return { cases: [], status: 'FAILED', reason: 'REQUEST_FAILED', error: error?.message || String(error) }
    }
}

let casesOuCache = null
let addCasePosting = false

/** Org unit ids assigned to the Cases program. */
export async function loadCasesProgramOrgUnits({ force = false } = {}) {
    if (casesOuCache && !force) {
        return casesOuCache
    }
    const ids = C()
    casesOuCache = new Set(await listProgramOrgUnitIds(ids.program))
    return casesOuCache
}

export function casesProgramMismatchMessage(orgUnit) {
    const name = ouName(orgUnit) || orgUnit || 'This facility'
    return `${name} is not assigned to the Cases program. Setup must assign that org unit to the Cases program.`
}

export async function assertOrgUnitOnCasesProgram(orgUnit) {
    if (!orgUnit) {
        throw new Error('NO_ORG_UNITS')
    }
    const assigned = await loadCasesProgramOrgUnits({ force: true })
    if (!assigned.has(orgUnit)) {
        const err = new Error(casesProgramMismatchMessage(orgUnit))
        err.code = 'OU_NOT_ON_CASES_PROGRAM'
        throw err
    }
    return orgUnit
}

/**
 * Create a case TEI + enrollment + registration event (+ optional relationship).
 * Posts once. Enrollment and event use the same org unit, and only if that
 * unit is assigned to the Cases program.
 */
export async function addCase(input = {}, { existing = [] } = {}) {
    if (addCasePosting) {
        const err = new Error('Save already in progress')
        err.code = 'SAVE_IN_PROGRESS'
        throw err
    }
    addCasePosting = true
    try {
        return await addCaseOnce(input, { existing })
    } finally {
        addCasePosting = false
    }
}

async function addCaseOnce(input = {}, { existing = [] } = {}) {
    const ids = C()
    const year = String(
        (input.onset || new Date().toISOString()).slice(0, 4) ||
            new Date().getFullYear()
    )
    const caseKey = input.caseKey || nextCaseId(existing, year)
    const tei = newUid()
    const enrollment = newUid()
    const event = newUid()
    const orgUnit =
        input.orgUnit ||
        S.me?.organisationUnits?.[0]?.id ||
        ''
    if (!orgUnit) {
        throw new Error('NO_ORG_UNITS')
    }
    await assertOrgUnitOnCasesProgram(orgUnit)
    const now = new Date().toISOString()
    const attrs = attrList(
        {
            caseKey,
            signalKey: input.signalKey || '',
            signalTei: input.signalId || '',
            hazard: input.hazard || '',
            onset: input.onset || '',
            location: input.location || ouName(orgUnit) || '',
        },
        ids.attributes
    )
    const dataValues = dvList(
        {
            classification: input.status || 'SUSPECTED',
            outcome: input.outcome || 'UNKNOWN',
            labResult: input.labResult || 'PENDING',
        },
        ids.des
    )
    const enrollmentOrgUnit = orgUnit
    const eventOrgUnit = orgUnit
    if (enrollmentOrgUnit !== eventOrgUnit) {
        throw new Error('Enrollment and event must use the same organisation unit.')
    }
    const payload = {
        trackedEntities: [
            {
                trackedEntity: tei,
                trackedEntityType: ids.tet,
                orgUnit: enrollmentOrgUnit,
                attributes: attrs,
                enrollments: [
                    {
                        enrollment,
                        program: ids.program,
                        orgUnit: enrollmentOrgUnit,
                        enrolledAt: now.slice(0, 10),
                        occurredAt: (input.onset || now).slice(0, 10),
                        status: 'ACTIVE',
                        events: [
                            {
                                event,
                                program: ids.program,
                                programStage: ids.stage,
                                orgUnit: eventOrgUnit,
                                occurredAt: now.slice(0, 10),
                                status: 'COMPLETED',
                                dataValues,
                            },
                        ],
                    },
                ],
            },
        ],
    }
    if (input.signalId && ids && IDS.relationshipTypes?.caseLinkedToSignal) {
        payload.relationships = [
            {
                relationship: newUid(),
                relationshipType: IDS.relationshipTypes.caseLinkedToSignal,
                from: { trackedEntity: { trackedEntity: tei } },
                to: { trackedEntity: { trackedEntity: input.signalId } },
            },
        ]
    }
    await trackerImport(payload)
    return {
        uid: tei,
        id: caseKey,
        signalId: input.signalId || '',
        signalKey: input.signalKey || '',
        hazard: input.hazard || '',
        orgUnit,
        location: input.location || ouName(orgUnit),
        onset: input.onset || '',
        status: input.status || 'SUSPECTED',
        outcome: input.outcome || 'UNKNOWN',
        labResult: input.labResult || 'PENDING',
    }
}

export async function updateCase(caseRow, patch) {
    const ids = C()
    const orgUnit = caseRow.orgUnit
    const tei = caseRow.uid
    if (!tei || !orgUnit) {
        throw new Error('Case not found')
    }
    await assertOrgUnitOnCasesProgram(orgUnit)
    const next = { ...caseRow, ...patch }
    const attrs = attrList(
        {
            caseKey: next.id,
            signalKey: next.signalKey || '',
            signalTei: next.signalId || '',
            hazard: next.hazard || '',
            onset: next.onset || '',
            location: next.location || '',
        },
        ids.attributes
    )
    const dataValues = dvList(
        {
            classification: next.status || 'SUSPECTED',
            outcome: next.outcome || 'UNKNOWN',
            labResult: next.labResult || 'PENDING',
        },
        ids.des
    )
    const enrollment = caseRow.enrollment || newUid()
    const event = caseRow.eventId || newUid()
    const now = new Date().toISOString().slice(0, 10)
    await trackerImport({
        trackedEntities: [
            {
                trackedEntity: tei,
                trackedEntityType: ids.tet,
                orgUnit,
                attributes: attrs,
                enrollments: [
                    {
                        enrollment,
                        program: ids.program,
                        orgUnit,
                        enrolledAt: (caseRow.enrolledAt || now).slice(0, 10),
                        occurredAt: (next.onset || now).slice(0, 10),
                        status: 'ACTIVE',
                        events: [
                            {
                                event,
                                program: ids.program,
                                programStage: ids.stage,
                                orgUnit,
                                occurredAt: now,
                                status: 'COMPLETED',
                                dataValues,
                            },
                        ],
                    },
                ],
            },
        ],
    })
    return next
}

/**
 * Create one case TEI per signal that has a case count and is not yet linked.
 */
export async function syncCasesFromSignals(signals, existing = []) {
    const linked = new Set(
        (existing || []).map((c) => c.signalId).filter(Boolean)
    )
    let added = 0
    let list = [...(existing || [])]
    for (const s of signals || []) {
        const n = Number(s.a?.cases) || 0
        if (n < 1 || linked.has(s.id)) {
            continue
        }
        const c = await addCase(
            {
                signalId: s.id,
                signalKey: s.a?.key || s.id,
                hazard: s.a?.hazard || '',
                orgUnit: s.orgUnit,
                location: ouName(s.orgUnit),
                onset: s.a?.onset || String(s.a?.detectedAt || '').slice(0, 10),
                status: 'SUSPECTED',
                outcome: 'UNKNOWN',
                labResult: 'PENDING',
            },
            { existing: list }
        )
        list = [c, ...list]
        linked.add(s.id)
        added += 1
    }
    return { added, total: list.length }
}

export function filterCases(
    cases,
    { q = '', hazard = '', location = '', status = '', outcome = '' } = {}
) {
    const ql = String(q || '').trim().toLowerCase()
    return (cases || []).filter((c) => {
        if (hazard && c.hazard !== hazard) {
            return false
        }
        if (status && status !== 'ALL' && c.status !== status) {
            return false
        }
        if (outcome && outcome !== 'ALL' && c.outcome !== outcome) {
            return false
        }
        if (location) {
            const loc = String(c.location || c.orgUnit || '').toLowerCase()
            if (!loc.includes(String(location).toLowerCase())) {
                return false
            }
        }
        if (ql) {
            const hay =
                `${c.id} ${c.signalKey} ${c.hazard} ${c.location} ${optLabel('hazard', c.hazard)}`.toLowerCase()
            if (!hay.includes(ql)) {
                return false
            }
        }
        return true
    })
}

export function caseStatusLabel(code) {
    return optLabel('caseClassification', code) || code || '—'
}

export function caseOutcomeLabel(code) {
    return optLabel('caseOutcome', code) || code || '—'
}

export function labResultLabel(code) {
    return optLabel('labResult', code) || code || '—'
}

export async function casesProgramInstalled() {
    try {
        const { exists } = await import('./api.js')
        return exists('programs', C().program)
    } catch {
        return false
    }
}
