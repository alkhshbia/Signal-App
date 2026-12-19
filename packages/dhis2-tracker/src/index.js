/**
 * dhis2-tracker — Tracker import + ID maps + TEI → signal mapping.
 *
 * @example
 * import { trackerImport, invertIdMap, toSignal } from 'dhis2-tracker'
 * await trackerImport({ events: [...] })
 */

import { post, ApiError } from 'dhis2-data'

/**
 * Tracker import with validation-report handling.
 * @param {object} payload
 * @param {{ strategy?: string }} [opts]
 */
export async function trackerImport(
    payload,
    { strategy = 'CREATE_AND_UPDATE' } = {}
) {
    const res = await post(
        `/tracker?async=false&importStrategy=${strategy}&atomicMode=ALL`,
        payload
    ).catch((e) => {
        if (e.body && e.body.validationReport) {
            return e.body
        }
        throw e
    })
    if (res && res.status === 'ERROR') {
        const errs =
            (res.validationReport && res.validationReport.errorReports) || []
        throw new ApiError(
            errs.map((e) => e.message).join(' | ') || 'Import failed',
            409,
            res
        )
    }
    return res
}

/** Invert `{ key: uid }` → `{ uid: key }`. */
export function invertIdMap(ids) {
    return Object.fromEntries(Object.entries(ids || {}).map(([k, v]) => [v, k]))
}

/**
 * Map a tracked entity API payload to a flat signal-like object.
 * @param {object} te tracked entity from Tracker API
 * @param {{ program: string, attributes: Record<string,string> }} ids
 */
export function toSignal(te, ids) {
    const ATTR_KEY = invertIdMap(ids.attributes || {})
    const a = {}
    for (const x of te.attributes || []) {
        const k = ATTR_KEY[x.attribute]
        if (k) {a[k] = x.value}
    }
    const en =
        (te.enrollments || []).find((e) => e.program === ids.program) ||
        (te.enrollments || [])[0] ||
        {}
    return {
        id: te.trackedEntity,
        orgUnit: te.orgUnit || en.orgUnit,
        enrollment: en.enrollment,
        enrolledAt: en.enrolledAt,
        occurredAt: en.occurredAt,
        enrollmentStatus: en.status,
        createdAt: te.createdAt,
        a,
        raw: te,
    }
}

/**
 * Map enrollment events onto a signal using stage/DE id maps.
 * @param {object} sig signal from toSignal
 * @param {object} te full TEI with enrollments.events
 * @param {{ program: string, stages: Record<string,string>, des: Record<string,string> }} ids
 */
export function attachEvents(sig, te, ids) {
    const STAGE_KEY = invertIdMap(ids.stages || {})
    const DE_KEY = invertIdMap(ids.des || {})
    const en =
        (te.enrollments || []).find((e) => e.program === ids.program) || {}
    sig.events = (en.events || [])
        .map((ev) => ({
            ...ev,
            stage: STAGE_KEY[ev.programStage],
            v: Object.fromEntries(
                (ev.dataValues || []).map((d) => [
                    DE_KEY[d.dataElement] || d.dataElement,
                    d.value,
                ])
            ),
        }))
        .sort((x, y) =>
            String(x.createdAt || x.occurredAt).localeCompare(
                String(y.createdAt || y.occurredAt)
            )
        )
    sig.relationships = te.relationships || []
    return sig
}

/**
 * Build attribute / dataValue lists from key→value maps using ID dictionaries.
 */
export function attrList(obj, attributeIds) {
    return Object.entries(obj || {})
        .filter(([k]) => attributeIds[k])
        .map(([k, v]) => ({
            attribute: attributeIds[k],
            value: v === null || v === undefined ? '' : String(v),
        }))
}

export function dvList(obj, deIds) {
    return Object.entries(obj || {})
        .filter(
            ([k, v]) =>
                deIds[k] && v !== undefined && v !== null && v !== ''
        )
        .map(([k, v]) => ({ dataElement: deIds[k], value: String(v) }))
}

/**
 * Resolve org-unit scope for Tracker GET queries on DHIS2 ≥ 2.40.
 *
 * 2.40 documents `ouMode` (not `orgUnitMode`). ACCESSIBLE uses the user's
 * tracker-search OUs, falling back to data-capture OUs. When the user has no
 * OUs assigned, ACCESSIBLE still 409s — use ALL for superusers, or skip.
 *
 * @param {{ me?: object, superuser?: boolean }} [opts]
 * @returns {{
 *   ok: boolean,
 *   skip?: boolean,
 *   reason?: 'NO_ORG_UNITS',
 *   params: Record<string,string>,
 *   query: string,
 *   orgUnitIds: string[],
 * }}
 */
export function resolveTrackerOuScope({ me, superuser = false } = {}) {
    const search = (me && me.teiSearchOrganisationUnits) || []
    const capture = (me && me.organisationUnits) || []
    const orgUnitIds = (search.length ? search : capture)
        .map((o) => o && o.id)
        .filter(Boolean)

    if (orgUnitIds.length) {
        // Send `ouMode` only: 2.40 knows only `ouMode`, and recent 2.41
        // patches answer 400 (E1003) when both names are sent.
        const params = { ouMode: 'ACCESSIBLE' }
        return {
            ok: true,
            params,
            query: toQuery(params),
            orgUnitIds,
        }
    }

    if (superuser) {
        const params = { ouMode: 'ALL' }
        return {
            ok: true,
            params,
            query: toQuery(params),
            orgUnitIds: [],
        }
    }

    return {
        ok: false,
        skip: true,
        reason: 'NO_ORG_UNITS',
        params: {},
        query: '',
        orgUnitIds: [],
    }
}

function toQuery(params) {
    return Object.entries(params)
        .map(
            ([k, v]) =>
                `${encodeURIComponent(k)}=${encodeURIComponent(v)}`
        )
        .join('&')
}

/**
 * Append tracker OU scope to a path that may already have a query string.
 * @param {string} path
 * @param {{ me?: object, superuser?: boolean }} scopeOpts
 * @returns {{ path: string|null, scope: ReturnType<typeof resolveTrackerOuScope> }}
 */
export function withTrackerOuScope(path, scopeOpts) {
    const scope = resolveTrackerOuScope(scopeOpts)
    if (!scope.ok) {
        return { path: null, scope }
    }
    const join = path.includes('?') ? '&' : '?'
    return { path: `${path}${join}${scope.query}`, scope }
}

/** Fetch every page while detecting incomplete or inconsistent Tracker reads. */
export async function fetchTrackerPages({
    fetchPage,
    pageSize,
    rowsKey = 'trackedEntities',
    getId = (row) => row?.trackedEntity,
    signal,
    maxPages = 10000,
} = {}) {
    const records = []
    const seenPages = new Set()
    const seenIds = new Set()
    let expectedTotal
    let expectedPageCount
    for (let page = 1; page <= maxPages; page += 1) {
        if (signal?.aborted) {
            return { records, complete: false, pages: page - 1, reason: 'ABORTED' }
        }
        let response
        try {
            response = await fetchPage(page, { signal })
        } catch {
            return { records, complete: false, pages: page - 1, reason: 'REQUEST_FAILED' }
        }
        const pager = response?.pager || response?.pageInfo || {}
        if (Number.isFinite(pager.total)) {
            if (expectedTotal !== undefined && expectedTotal !== pager.total) {
                return { records, complete: false, pages: page - 1, reason: 'TOTAL_CHANGED' }
            }
            expectedTotal = pager.total
        }
        if (Number.isFinite(pager.pageCount)) {
            if (expectedPageCount !== undefined && expectedPageCount !== pager.pageCount) {
                return { records, complete: false, pages: page - 1, reason: 'PAGE_COUNT_CHANGED' }
            }
            expectedPageCount = pager.pageCount
        }
        if (Number.isFinite(pager.page) && pager.page !== page) {
            return { records, complete: false, pages: page - 1, reason: 'PAGE_MISMATCH' }
        }
        const rows = response?.[rowsKey] ?? response?.instances
        if (!Array.isArray(rows)) {
            return { records, complete: false, pages: page - 1, reason: 'INVALID_PAGE' }
        }
        const ids = rows.map(getId)
        if (ids.some((id) => typeof id !== 'string' || !id)) {
            return { records, complete: false, pages: page - 1, reason: 'MISSING_ID' }
        }
        const fingerprint = ids.join('\u0000')
        if (rows.length && seenPages.has(fingerprint)) {
            return { records, complete: false, pages: page - 1, reason: 'REPEATED_PAGE' }
        }
        if (new Set(ids).size !== ids.length || ids.some((id) => seenIds.has(id))) {
            return { records, complete: false, pages: page - 1, reason: 'OVERLAPPING_PAGES' }
        }
        seenPages.add(fingerprint)
        ids.forEach((id) => seenIds.add(id))
        records.push(...rows)
        if (expectedPageCount !== undefined) {
            if (page >= expectedPageCount) {
                if (expectedTotal !== undefined && records.length !== expectedTotal) {
                    return { records, complete: false, pages: page, reason: 'TOTAL_MISMATCH' }
                }
                return { records, complete: true, pages: page, reason: null }
            }
        } else {
            const effectiveSize = Number.isFinite(pager.pageSize) ? pager.pageSize : pageSize
            if (rows.length < effectiveSize) {
                if (expectedTotal !== undefined && records.length !== expectedTotal) {
                    return { records, complete: false, pages: page, reason: 'TOTAL_MISMATCH' }
                }
                return { records, complete: true, pages: page, reason: null }
            }
        }
    }
    return { records, complete: false, pages: maxPages, reason: 'PAGE_LIMIT' }
}
