// Server-side access rules (ported from 1.3.0). Everything the app restricts is also restricted by DHIS2 sharing,
// so a user calling the DHIS2 API directly gets no more than the app shows them.
//  - Data store entries (signal-mgmt namespace): each key has its own sharing.
//  - Routes (AI and open sources): only the groups that run enrichment can use them; only admins can change them.
//  - Personal and confidential content: kept in the "Restricted details" stage (see restricted.js), with a
//    one-time migration of signals recorded before this version.
import { NS, get, newUid as apiUid, post } from './api.js'
import { IDS } from './ids.js'
import { optLabel } from './options.js'
import { MASKED_REPORT, RESTRICTED_LEVELS, maskedTitle } from './restricted.js'
import { trackerPath } from './store.js'

const G = IDS.userGroups
const acc = (map) => Object.entries(map).map(([k, access]) => ({ id: G[k], access }))

// key -> { public, groups } (access positions: r = read, w = write)
export const DATASTORE_RULES = {
    config: { public: 'r-------', groups: { admins: 'rw------' } },
    'config-history': { public: '--------', groups: { admins: 'rw------' } },
    contacts: {
        public: '--------',
        groups: { triage: 'rw------', assessors: 'rw------', managers: 'rw------', admins: 'rw------' },
    },
    'notify-state': {
        public: '--------',
        groups: { triage: 'rw------', assessors: 'rw------', managers: 'rw------', admins: 'rw------' },
    },
    'eios-state': {
        public: 'r-------',
        groups: { admins: 'rw------', managers: 'rw------' },
        connectorUser: true,
    },
}

const ROUTE_GROUPS = { triage: 'r-------', assessors: 'r-------', managers: 'r-------', admins: 'rw------' }

async function setSharing(type, id, publicAccess, userGroupAccesses, userAccesses = []) {
    await post(`/sharing?type=${type}&id=${id}`, {
        object: { publicAccess, externalAccess: false, userGroupAccesses, userAccesses },
    })
}

async function keyMeta(key) {
    try {
        return await get(`/dataStore/${NS}/${key}/metaData`)
    } catch (e) {
        if (e && e.status === 404) {
            return null
        }
        throw e
    }
}

/** Applies the data store and route sharing. Creates missing keys first so that they never start public. */
export async function applyAccessRules(log = () => {}) {
    for (const [key, rule] of Object.entries(DATASTORE_RULES)) {
        let meta = await keyMeta(key)
        if (!meta) {
            await post(`/dataStore/${NS}/${key}`, key === 'config-history' ? [] : {})
            meta = await keyMeta(key)
        }
        const users = []
        if (rule.connectorUser) {
            const st = await get(`/dataStore/${NS}/${key}`).catch(() => ({}))
            const uname = st && st.connector && st.connector.user
            if (uname) {
                const u = await get(
                    `/users?filter=username:eq:${encodeURIComponent(uname)}&fields=id&paging=false`
                ).catch(() => ({ users: [] }))
                if (u.users && u.users[0]) {
                    users.push({ id: u.users[0].id, access: 'rw------' })
                }
            }
        }
        await setSharing('dataStore', meta.id, rule.public, acc(rule.groups), users)
        log(`Data store ${key}: public ${rule.public}, ${Object.keys(rule.groups).join(', ')}${users.length ? ', connector user' : ''}`)
    }
    const routes = (await get('/routes?fields=id,code&paging=false').catch(() => ({ routes: [] }))).routes || []
    for (const r of routes.filter((x) => /^sig-/.test(x.code || ''))) {
        await setSharing('route', r.id, '--------', acc(ROUTE_GROUPS))
        log(`Route ${r.code}: enrichment groups can run it, admins can change it`)
    }
}

/** What is (not yet) enforced on this server, for the readiness check. */
export async function accessStatus() {
    const out = { datastore: true, restrictedStage: true, intakeClean: true }
    try {
        for (const [key, rule] of Object.entries(DATASTORE_RULES)) {
            const meta = await keyMeta(key)
            if (!meta) {
                if (key === 'config') {
                    out.datastore = false
                }
                continue
            }
            const pub = (meta.sharing && meta.sharing.public) || ''
            if (pub[1] === 'w' || (rule.public === '--------' && pub[0] === 'r')) {
                out.datastore = false
            }
        }
    } catch {
        out.datastore = null
    }
    try {
        out.intakeClean = !(await needsMigration())
        await get(`/programStages/${IDS.stages.restricted}?fields=id`)
    } catch (e) {
        if (e && e.status === 404) {
            out.restrictedStage = false
        } else {
            out.intakeClean = null
        }
    }
    return out
}

/**
 * Metadata for the migration window: the final metadata plus the old reporter fields still attached to the
 * shared stages, so their values can be copied and cleared before the final metadata detaches them.
 */
export function transitionalMetadata(md) {
    const copy = JSON.parse(JSON.stringify(md))
    const add = (stageKey, deKeys) => {
        const st = copy.programStages.find((s) => s.id === IDS.stages[stageKey])
        for (const k of deKeys) {
            if (!st.programStageDataElements.some((p) => p.dataElement.id === IDS.des[k])) {
                st.programStageDataElements.push({
                    dataElement: { id: IDS.des[k] },
                    compulsory: false,
                    allowProvidedElsewhere: false,
                    displayInReports: false,
                    sortOrder: st.programStageDataElements.length + 1,
                })
            }
        }
    }
    add('intake', ['reporterName', 'reporterPhone'])
    add('sourceReport', ['srcReporter'])
    return copy
}

/** True while the shared Intake stage still carries the reporter fields (servers set up before 2.2.1). */
export async function needsMigration() {
    try {
        const st = await get(`/programStages/${IDS.stages.intake}?fields=programStageDataElements[dataElement[id]]`)
        return (st.programStageDataElements || []).some((p) =>
            [IDS.des.reporterName, IDS.des.reporterPhone].includes(p.dataElement.id)
        )
    } catch {
        return false
    }
}

/**
 * Plans the migration of one tracked entity: copies reporter details and the content of restricted signals into
 * "Restricted details" events, clears them from the shared stages and masks the shared title.
 * Pure, so it can be tested; returns { events, enrollments } to import (both empty when nothing to move).
 */
export function planMigration(te, { newUid = apiUid } = {}) {
    const P = IDS.program
    const St = IDS.stages
    const D = IDS.des
    const A = IDS.attributes
    const out = { events: [], enrollments: [] }
    const en = (te.enrollments || []).find((e) => e.program === P)
    if (!en) {
        return out
    }
    const attr = Object.fromEntries((te.attributes || []).map((a) => [a.attribute, a.value]))
    const level = attr[A.confidentiality] || 'OPEN'
    const restrictedSig = RESTRICTED_LEVELS.includes(level)
    const evs = en.events || []
    const val = (ev, k) => ((ev.dataValues || []).find((d) => d.dataElement === D[k]) || {}).value || ''
    const hasRestricted = evs.some(
        (e) => e.programStage === St.restricted && (val(e, 'rdKind') || 'INTAKE') === 'INTAKE'
    )
    const intake = evs.find((e) => e.programStage === St.intake)
    const base = (ev) => ({
        event: ev.event,
        program: P,
        programStage: ev.programStage,
        enrollment: en.enrollment,
        trackedEntity: te.trackedEntity,
        orgUnit: ev.orgUnit || en.orgUnit,
        occurredAt: ev.occurredAt,
        status: ev.status || 'COMPLETED',
    })
    const newEv = (values) => ({
        event: newUid(),
        program: P,
        programStage: St.restricted,
        enrollment: en.enrollment,
        trackedEntity: te.trackedEntity,
        orgUnit: en.orgUnit,
        occurredAt: (intake && intake.occurredAt) || en.enrolledAt,
        status: 'COMPLETED',
        dataValues: Object.entries(values)
            .filter(([, v]) => v)
            .map(([k, v]) => ({ dataElement: D[k], value: String(v) })),
    })
    if (intake) {
        const rn = val(intake, 'reporterName')
        const rp = val(intake, 'reporterPhone')
        const report = val(intake, 'report')
        const title = attr[A.title] || ''
        const alreadyMasked = report === MASKED_REPORT
        if ((rn || rp || (restrictedSig && !alreadyMasked)) && !hasRestricted) {
            out.events.push(
                newEv({
                    rdKind: 'INTAKE',
                    reporterName: rn,
                    reporterPhone: rp,
                    ...(restrictedSig ? { rdTitle: title, rdReport: report } : {}),
                })
            )
        }
        const clear = []
        if (rn) {
            clear.push({ dataElement: D.reporterName, value: null })
        }
        if (rp) {
            clear.push({ dataElement: D.reporterPhone, value: null })
        }
        if (restrictedSig && !alreadyMasked) {
            clear.push({ dataElement: D.report, value: MASKED_REPORT })
        }
        if (clear.length) {
            out.events.push({ ...base(intake), dataValues: clear })
        }
        if (restrictedSig && !alreadyMasked) {
            const attrs = Object.entries(attr).map(([attribute, value]) => ({ attribute, value }))
            const masked = maskedTitle(level, optLabel('hazard', attr[A.hazard]))
            const ti = attrs.find((a) => a.attribute === A.title)
            if (ti) {
                ti.value = masked
            } else {
                attrs.push({ attribute: A.title, value: masked })
            }
            out.enrollments.push({
                enrollment: en.enrollment,
                trackedEntity: te.trackedEntity,
                program: P,
                orgUnit: en.orgUnit,
                status: en.status,
                enrolledAt: en.enrolledAt,
                occurredAt: en.occurredAt,
                attributes: attrs,
            })
        }
    }
    for (const ev of evs.filter((e) => e.programStage === St.sourceReport)) {
        const who = val(ev, 'srcReporter')
        if (!who) {
            continue
        }
        out.events.push(newEv({ rdKind: 'SOURCE', srcReporter: who }))
        out.events.push({ ...base(ev), dataValues: [{ dataElement: D.srcReporter, value: null }] })
    }
    return out
}

/** Runs the migration over every signal the installing user can read. Safe to run again. */
export async function migrateRestricted(log = () => {}) {
    const P = IDS.program
    const fields =
        'trackedEntity,orgUnit,attributes[attribute,value],enrollments[enrollment,program,orgUnit,enrolledAt,occurredAt,status,events[event,programStage,orgUnit,occurredAt,status,dataValues[dataElement,value]]]'
    const tes = []
    for (let page = 1; page <= 200; page++) {
        const path = trackerPath(`/tracker/trackedEntities?program=${P}&fields=${fields}&page=${page}&pageSize=200`)
        if (!path) {
            throw new Error('No organisation units: assign the installing user to the signal organisation units first.')
        }
        const res = await get(path)
        const list = res.trackedEntities || res.instances || []
        tes.push(...list)
        if (list.length < 200) {
            break
        }
    }
    let done = 0
    let skipped = 0
    let errors = 0
    const batch = { enrollments: [], events: [] }
    const flush = async () => {
        if (!batch.events.length && !batch.enrollments.length) {
            return
        }
        const res = await post('/tracker?async=false&importStrategy=CREATE_AND_UPDATE&atomicMode=OBJECT', batch).catch(
            (e) => e.body || { status: 'ERROR', message: e.message }
        )
        const errs = (res.validationReport && res.validationReport.errorReports) || []
        if (errs.length || res.status === 'ERROR') {
            errors += errs.length || 1
            log('Errors: ' + (errs.slice(0, 5).map((e) => e.message).join(' | ') || res.message))
        }
        batch.enrollments = []
        batch.events = []
    }
    for (const te of tes) {
        const plan = planMigration(te)
        if (plan.events.length || plan.enrollments.length) {
            batch.events.push(...plan.events)
            batch.enrollments.push(...plan.enrollments)
            done++
        } else {
            skipped++
        }
        if (batch.events.length + batch.enrollments.length >= 60) {
            await flush()
        }
    }
    await flush()
    log(`Restricted details: ${done} signal(s) migrated, ${skipped} had nothing to move.`)
    return { done, skipped, errors }
}
