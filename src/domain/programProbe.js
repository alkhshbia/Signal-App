import { get } from './api.js'

export const PROGRAM_PROBE_STATUS = Object.freeze({
    INSTALLED: 'INSTALLED',
    MISSING: 'MISSING',
    DENIED: 'DENIED',
    NETWORK_ERROR: 'NETWORK_ERROR',
    SCHEMA_ERROR: 'SCHEMA_ERROR',
    UNKNOWN_ERROR: 'UNKNOWN_ERROR',
})

function responseStatus(error) {
    return Number(error?.status || error?.statusCode || error?.response?.status || error?.body?.httpStatus)
}

export function classifyProgramProbeError(error) {
    const status = responseStatus(error)
    if (status === 401 || status === 403) {return PROGRAM_PROBE_STATUS.DENIED}
    if (status === 400 || status === 422) {return PROGRAM_PROBE_STATUS.SCHEMA_ERROR}
    if (!status || status >= 500) {return PROGRAM_PROBE_STATUS.NETWORK_ERROR}
    return PROGRAM_PROBE_STATUS.UNKNOWN_ERROR
}

/** Read-only, filtered program lookup that preserves the failure category. */
export async function probeProgram(id) {
    if (typeof id !== 'string' || !/^[A-Za-z0-9]{11}$/.test(id)) {
        return { status: PROGRAM_PROBE_STATUS.SCHEMA_ERROR, id: id || null }
    }
    try {
        const query = `/programs?filter=id:eq:${encodeURIComponent(id)}&fields=id&paging=false`
        const response = await get(query)
        const rows = Array.isArray(response?.programs)
            ? response.programs
            : Array.isArray(response?.objects)
              ? response.objects
              : null
        if (!rows) {
            return { status: PROGRAM_PROBE_STATUS.SCHEMA_ERROR, id }
        }
        if (!rows.length) {
            return { status: PROGRAM_PROBE_STATUS.MISSING, id }
        }
        if (rows.some((row) => row?.id === id)) {
            return { status: PROGRAM_PROBE_STATUS.INSTALLED, id }
        }
        return { status: PROGRAM_PROBE_STATUS.SCHEMA_ERROR, id }
    } catch (error) {
        return {
            status: classifyProgramProbeError(error),
            id,
            message: error?.message || String(error),
        }
    }
}

const BLOCKING_PROBE_STATES = new Set([
    PROGRAM_PROBE_STATUS.DENIED,
    PROGRAM_PROBE_STATUS.NETWORK_ERROR,
    PROGRAM_PROBE_STATUS.SCHEMA_ERROR,
    PROGRAM_PROBE_STATUS.UNKNOWN_ERROR,
])

/** Require both independent probes to be known before allowing metadata import. */
export function canInstallMetadata(programProbes = {}) {
    return ['signal', 'cases'].every((key) =>
        [PROGRAM_PROBE_STATUS.INSTALLED, PROGRAM_PROBE_STATUS.MISSING].includes(
            programProbes[key]?.status
        ) && !BLOCKING_PROBE_STATES.has(programProbes[key]?.status)
    )
}
