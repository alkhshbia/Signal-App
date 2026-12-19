/**
 * WHO Module 12 / Box 18 — Alert-linked outbreak investigation + line list.
 * Persists in dataStore key `investigations`.
 */
import { dsGet, dsSet } from './api.js'
import { hoursBetween } from './store.js'
import { utcStamp } from './time.js'

const KEY = 'investigations'

function uid() {
    return `x${Date.now().toString(36)}${Math.random().toString(36).slice(2, 9)}`
}

/** WHO Box 18 style 10-step outbreak investigation checklist. */
export const BOX18_STEPS = [
    { id: 'prepare', en: 'Prepare for field work' },
    { id: 'establish', en: 'Establish the existence of an outbreak' },
    { id: 'verify', en: 'Verify the diagnosis' },
    { id: 'define', en: 'Define and identify cases (case definition)' },
    { id: 'describe', en: 'Describe time, place, person' },
    { id: 'hypotheses', en: 'Develop hypotheses' },
    { id: 'evaluate', en: 'Evaluate hypotheses' },
    { id: 'refine', en: 'Refine hypotheses / additional studies' },
    { id: 'control', en: 'Implement control and prevention' },
    { id: 'communicate', en: 'Communicate findings' },
]

export function emptyInvestigation(signalId, signalKey = '') {
    return {
        id: uid(),
        signalId,
        signalKey,
        startedAt: null,
        labConfirmedAt: null,
        steps: BOX18_STEPS.map((s) => ({
            id: s.id,
            label: s.en,
            done: false,
            at: null,
            note: '',
        })),
        team: [],
        caseDefinition: { text: '', version: 1, history: [] },
        lineList: [],
        updatedAt: null,
    }
}

export async function loadInvestigations() {
    const raw = await dsGet(KEY, null)
    if (!raw || typeof raw !== 'object') {
        return { bySignal: {} }
    }
    return { bySignal: raw.bySignal || {} }
}

export async function saveInvestigations(state) {
    const clean = {
        bySignal: state.bySignal || {},
        updatedAt: new Date().toISOString(),
    }
    await dsSet(KEY, clean)
    return clean
}

export function getOrCreateInvestigation(state, signalId, signalKey = '') {
    const by = { ...(state.bySignal || {}) }
    if (!by[signalId]) {
        by[signalId] = emptyInvestigation(signalId, signalKey)
    }
    return { state: { ...state, bySignal: by }, inv: by[signalId] }
}

/** Start investigation clock (sets investigationStartedAt). */
export function startInvestigation(inv, at = utcStamp()) {
    if (inv.startedAt) {
        return inv
    }
    return { ...inv, startedAt: at, updatedAt: at }
}

export function toggleStep(inv, stepId, done, note = '') {
    const at = utcStamp()
    return {
        ...inv,
        updatedAt: at,
        steps: (inv.steps || []).map((s) =>
            s.id === stepId
                ? {
                      ...s,
                      done: !!done,
                      at: done ? at : null,
                      note: note || s.note,
                  }
                : s
        ),
    }
}

export function setCaseDefinition(inv, text) {
    const at = utcStamp()
    const prev = inv.caseDefinition || { text: '', version: 0, history: [] }
    const history = [
        ...(prev.history || []),
        {
            version: prev.version || 1,
            text: prev.text || '',
            at: prev.updatedAt || at,
        },
    ].slice(-20)
    return {
        ...inv,
        updatedAt: at,
        caseDefinition: {
            text,
            version: (prev.version || 0) + 1,
            history,
            updatedAt: at,
        },
    }
}

export function addTeamMember(inv, member) {
    return {
        ...inv,
        updatedAt: utcStamp(),
        team: [...(inv.team || []), { id: uid(), ...member }],
    }
}

export function addLineListRow(inv, row) {
    const at = utcStamp()
    return {
        ...inv,
        updatedAt: at,
        lineList: [
            ...(inv.lineList || []),
            {
                id: uid(),
                caseKey: row.caseKey || '',
                onset: row.onset || '',
                status: row.status || 'SUSPECTED',
                labResult: row.labResult || 'PENDING',
                labAt: row.labAt || null,
                note: row.note || '',
                createdAt: at,
            },
        ],
    }
}

export function recordLabConfirm(inv, lineId, labResult, labAt = utcStamp()) {
    let firstConfirm = inv.labConfirmedAt
    const lineList = (inv.lineList || []).map((r) => {
        if (r.id !== lineId) {
            return r
        }
        if (
            !firstConfirm &&
            (labResult === 'POSITIVE' || labResult === 'CONFIRMED')
        ) {
            firstConfirm = labAt
        }
        return { ...r, labResult, labAt }
    })
    if (
        !firstConfirm &&
        (labResult === 'POSITIVE' || labResult === 'CONFIRMED')
    ) {
        firstConfirm = labAt
    }
    return {
        ...inv,
        lineList,
        labConfirmedAt: firstConfirm || inv.labConfirmedAt,
        updatedAt: utcStamp(),
    }
}

/**
 * Investigations started ≤72h after verification; lab confirm ≤72h after start.
 */
export function computeInvestigationKpis(sigs = [], invState = { bySignal: {} }) {
    const by = invState.bySignal || {}
    let invN = 0
    let invMet = 0
    let labN = 0
    let labMet = 0

    for (const s of sigs || []) {
        if (s?.a?.historical === 'true' || !s?.a?.verifiedAt) {
            continue
        }
        const inv = by[s.id]
        const started =
            inv?.startedAt ||
            s.a?.investigationStartedAt ||
            null
        if (started) {
            invN += 1
            const h = hoursBetween(s.a.verifiedAt, started)
            if (h != null && h >= 0 && h <= 72) {
                invMet += 1
            }
        }
        const labAt = inv?.labConfirmedAt || s.a?.labConfirmedAt || null
        if (labAt && started) {
            labN += 1
            const h = hoursBetween(started, labAt)
            if (h != null && h >= 0 && h <= 72) {
                labMet += 1
            }
        }
    }

    const pct = (met, n) =>
        n ? { n, met, pct: Math.round((1000 * met) / n) / 10 } : { n: 0, met: 0, pct: null }

    return {
        investigation72h: pct(invMet, invN),
        labConfirm72h: pct(labMet, labN),
    }
}

export function putInvestigation(state, inv) {
    return {
        ...state,
        bySignal: { ...(state.bySignal || {}), [inv.signalId]: inv },
    }
}
