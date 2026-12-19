/**
 * Assign organisation units to this app's programs by UID.
 * Adds membership only. Does not look up a program by name or by
 * "the only program", and does not rewrite other programs' org units.
 */
import { findById, get, rawRequest } from './api.js'
import { IDS } from './ids.js'

const PAGE = 500

export function signalProgramId() {
    return IDS.program
}

export function casesProgramId() {
    return IDS.cases.program
}

export function dhis2ErrorMessage(err) {
    const body = err?.body
    if (body && typeof body === 'object') {
        if (body.message) {
            return String(body.message)
        }
        if (body.response?.message) {
            return String(body.response.message)
        }
    }
    return err?.message || String(err)
}

function idsFromOrgUnitPayload(raw) {
    if (!Array.isArray(raw)) {
        return []
    }
    return raw
        .map((item) => (typeof item === 'string' ? item : item?.id))
        .filter(Boolean)
}

/** Collect organisation-unit ids page by page (bounded at 500 pages). */
async function pagedOrgUnitIds(query) {
    const ids = []
    for (let page = 1; page <= 500; page += 1) {
        const res = await get(
            `/organisationUnits?${query}fields=id&page=${page}&pageSize=${PAGE}`
        )
        const list = res.organisationUnits || []
        for (const ou of list) {
            if (ou?.id) {
                ids.push(ou.id)
            }
        }
        const pageCount = res.pager?.pageCount
        if (
            !list.length ||
            (pageCount && page >= pageCount) ||
            (!pageCount && list.length < PAGE)
        ) {
            break
        }
    }
    return ids
}

export function listAllOrganisationUnitIds() {
    return pagedOrgUnitIds('')
}

/** Org unit ids assigned to one program UID. */
export async function listProgramOrgUnitIds(programId) {
    if (!programId) {
        return []
    }
    try {
        const res = await get(
            `/programs/orgUnits?programs=${encodeURIComponent(programId)}`
        )
        if (res && Object.prototype.hasOwnProperty.call(res, programId)) {
            return idsFromOrgUnitPayload(res[programId])
        }
    } catch {
        /* fall through to the organisation-unit filter */
    }
    return pagedOrgUnitIds(
        `filter=programs.id:eq:${encodeURIComponent(programId)}&`
    )
}

export async function countProgramAssignments() {
    const all = await listAllOrganisationUnitIds()
    const signal = await listProgramOrgUnitIds(signalProgramId())
    const cases = await listProgramOrgUnitIds(casesProgramId())
    return {
        total: all.length,
        signal: signal.length,
        cases: cases.length,
        assigned: Math.min(signal.length, cases.length),
    }
}

async function requireProgram(programId) {
    const found = await findById('programs', programId, {
        fields: 'id,displayName',
    })
    if (!found) {
        throw new Error(
            `Program ${programId} was not found. Install metadata first. Assignment uses this program id and does not pick another program.`
        )
    }
    return found
}

async function postOrgUnit(programId, ouId) {
    await rawRequest('POST', `/programs/${programId}/organisationUnits/${ouId}`)
}

/** Add only explicitly selected OUs; existing membership is never removed. */
export async function assignSelectedOrgUnits(orgUnitIds) {
    const selected = [
        ...new Set(
            (orgUnitIds || []).filter(
                (id) => typeof id === 'string' && /^[A-Za-z0-9]{11}$/.test(id)
            )
        ),
    ]
    if (!selected.length) {
        throw new Error('Select at least one organisation unit.')
    }
    const failures = []
    const assigned = []
    const alreadyAssigned = []
    for (const programId of [signalProgramId(), casesProgramId()]) {
        try {
            await requireProgram(programId)
            const existing = new Set(await listProgramOrgUnitIds(programId))
            for (const ouId of selected) {
                if (existing.has(ouId)) {
                    alreadyAssigned.push({ programId, orgUnitId: ouId })
                    continue
                }
                try {
                    await postOrgUnit(programId, ouId)
                    const after = await listProgramOrgUnitIds(programId)
                    if (after.includes(ouId)) {
                        assigned.push({ programId, orgUnitId: ouId })
                    } else {
                        failures.push({
                            programId,
                            orgUnitId: ouId,
                            message:
                                'Assignment was not confirmed by a follow-up read.',
                        })
                    }
                } catch (error) {
                    const after = await listProgramOrgUnitIds(programId).catch(
                        () => []
                    )
                    if (after.includes(ouId)) {
                        alreadyAssigned.push({ programId, orgUnitId: ouId })
                    } else {
                        failures.push({
                            programId,
                            orgUnitId: ouId,
                            message: dhis2ErrorMessage(error),
                        })
                    }
                }
            }
        } catch (error) {
            selected.forEach((orgUnitId) =>
                failures.push({
                    programId,
                    orgUnitId,
                    message: dhis2ErrorMessage(error),
                })
            )
        }
    }
    return { selected, assigned, alreadyAssigned, failures }
}
