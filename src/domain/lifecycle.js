/**
 * Surveillance lifecycle model (Signal → Event → Alert).
 *
 * Authoritative WHO EWAR (2022 operational guide + 2015 brochure):
 *   Detection → Triage → Signal → Verification → Event
 *   → Risk assessment → Alert → Response (+ Communication)
 *
 * Product strip (operable):
 *   Signal: Detection → Reporting → Triage → Verification
 *   Event:  Risk Assessment → Monitoring
 *   Alert:  Alert Issued → Response → Complete → AAR
 *
 * Alert ≠ Signal. notifiedAt alone is 7-1-7 notification, not WHO Alert.
 */
import { dayOf } from './s717.js'
import { responseMilestones } from './workflow.js'

export const LIFECYCLE_PHASES = [
    {
        id: 'signal',
        label: 'Signal',
        who: 'Capture only relevant threats (after triage); verify before Event',
        steps: [
            {
                id: 'detection',
                label: 'Detection',
                who: 'Raw data & information (IBS + EBS)',
            },
            { id: 'reporting', label: 'Reporting', who: 'Signal reported into EWAR' },
            {
                id: 'triage',
                label: 'Triage',
                who: 'Relevant vs not — yields Signal',
            },
            {
                id: 'verification',
                label: 'Verification',
                who: 'Confirm reality — yields Event',
            },
        ],
    },
    {
        id: 'event',
        label: 'Event',
        who: 'Verified signal; identify and assess acute public health events',
        steps: [
            {
                id: 'riskAssessment',
                label: 'Risk Assessment',
                who: 'Hazard + exposure + context → may yield Alert',
            },
            {
                id: 'monitoring',
                label: 'Monitoring',
                who: 'Event under observation (no Alert); not system M&E',
            },
        ],
    },
    {
        id: 'alert',
        label: 'Alert',
        who: 'Risk-assessed event requiring response (+ communication)',
        steps: [
            {
                id: 'alertIssued',
                label: 'Alert Issued',
                who: 'WHO Alert — response required',
            },
            {
                id: 'response',
                label: 'Response',
                who: 'Investigate, control measures, adapted response',
            },
            { id: 'complete', label: 'Complete', who: 'Response completed' },
            { id: 'aar', label: 'AAR', who: 'After-action review (operational)' },
        ],
    },
]

const STAGE_ORDER = [
    'RAW',
    'TRIAGE',
    'VERIFICATION',
    'RISK_ASSESSMENT',
    'EARLY_ACTION',
    'MONITORING',
    'CLOSED',
]

function stageIndex(stage) {
    const i = STAGE_ORDER.indexOf(stage || 'RAW')
    return i < 0 ? 0 : i
}

function past(stage, gate) {
    return stageIndex(stage) >= stageIndex(gate)
}

function lastStageEvent(sig, stage) {
    return (sig?.events || []).filter((e) => e.stage === stage).slice(-1)[0]
}

/** WHO Alert phase — early-action decision/stage only (not 7-1-7 notifiedAt). */
export function hasAlertDecision(sig) {
    const a = sig?.a || {}
    const st = a.stage || 'RAW'
    return (
        st === 'EARLY_ACTION' ||
        a.decision === 'EARLY_ACTION' ||
        !!dayOf(a.responseStartAt) ||
        !!dayOf(a.responseDoneAt)
    )
}

/**
 * Resolve dates / completion for each lifecycle step from a signal.
 */
export function resolveLifecycle(sig) {
    const a = sig?.a || {}
    const st = a.stage || 'RAW'
    const detection = dayOf(a.detectedAt || a.onset) || null
    const reporting = dayOf(sig?.enrolledAt) || null

    let triage =
        dayOf(a.triagedAt) ||
        (past(st, 'VERIFICATION') ? dayOf(a.stageEnteredAt) : null)
    if (past(st, 'TRIAGE') && st !== 'RAW' && !triage) {
        triage = dayOf(a.triagedAt || a.stageEnteredAt) || reporting
    }

    let verification =
        dayOf(a.verifiedAt) ||
        (past(st, 'RISK_ASSESSMENT') ? dayOf(a.stageEnteredAt) : null)
    if (past(st, 'VERIFICATION') && !verification) {
        verification = dayOf(a.verifiedAt) || triage
    }

    let riskAssessment =
        dayOf(a.assessedAt) ||
        (st === 'RISK_ASSESSMENT' ? dayOf(a.stageEnteredAt) : null)
    if (
        !riskAssessment &&
        (past(st, 'RISK_ASSESSMENT') || a.risk) &&
        stageIndex(st) >= stageIndex('RISK_ASSESSMENT')
    ) {
        riskAssessment = dayOf(a.assessedAt || a.stageEnteredAt)
    }

    // WHO Alert Issued = early action decided / stage entered (not mere notifiedAt).
    const alertIssued = hasAlertDecision(sig)
        ? dayOf(a.stageEnteredAt || a.assessedAt || a.notifiedAt) ||
          dayOf(a.responseStartAt) ||
          (st === 'EARLY_ACTION' || a.decision === 'EARLY_ACTION'
              ? dayOf(a.stageEnteredAt || a.assessedAt)
              : null)
        : null

    let monitoring = null
    if (st === 'MONITORING') {
        monitoring = dayOf(a.stageEnteredAt || a.nextReview)
    } else if (st === 'CLOSED' && !alertIssued) {
        monitoring = dayOf(a.stageEnteredAt)
    } else if (dayOf(a.nextReview) && past(st, 'MONITORING') && !alertIssued) {
        monitoring = dayOf(a.stageEnteredAt)
    }

    const mil = responseMilestones(sig)
    const response =
        dayOf(a.responseStartAt) ||
        (mil.started ? dayOf(a.stageEnteredAt) : null) ||
        (st === 'EARLY_ACTION' && mil.acts.length
            ? dayOf(a.stageEnteredAt)
            : null)

    const complete =
        dayOf(a.responseDoneAt) ||
        (mil.allDone ? dayOf(a.stageEnteredAt) : null) ||
        null

    let aar = null
    const s717 = lastStageEvent(sig, 's717')
    if (s717?.v?.reviewDate) {
        aar = dayOf(s717.v.reviewDate)
    } else if (st === 'CLOSED' && alertIssued) {
        aar = dayOf(a.closedAt)
    }

    const dates = {
        detection,
        reporting,
        triage,
        verification,
        riskAssessment,
        monitoring,
        alertIssued,
        response: response || (complete ? dayOf(a.responseStartAt) : null),
        complete,
        aar,
    }

    const inAlertPhase = !!hasAlertDecision(sig)

    let currentStep = 'detection'
    let currentPhase = 'signal'
    if (inAlertPhase) {
        currentPhase = 'alert'
        if (dates.aar) {
            currentStep = 'aar'
        } else if (dates.complete) {
            currentStep = 'complete'
        } else if (dates.response) {
            currentStep = 'response'
        } else {
            currentStep = 'alertIssued'
        }
    } else if (
        st === 'MONITORING' ||
        st === 'RISK_ASSESSMENT' ||
        past(st, 'RISK_ASSESSMENT')
    ) {
        currentPhase = 'event'
        currentStep =
            st === 'MONITORING' || dates.monitoring
                ? 'monitoring'
                : 'riskAssessment'
    } else if (past(st, 'VERIFICATION') || st === 'VERIFICATION') {
        currentStep = 'verification'
    } else if (past(st, 'TRIAGE') || st === 'TRIAGE') {
        currentStep = 'triage'
    } else if (dates.reporting) {
        currentStep = 'reporting'
    }

    const phases = LIFECYCLE_PHASES.map((p) => ({
        ...p,
        active: p.id === currentPhase,
        done:
            p.id === 'signal'
                ? currentPhase !== 'signal'
                : p.id === 'event'
                  ? currentPhase === 'alert'
                  : false,
        steps: p.steps.map((s) => {
            const date = dates[s.id] || null
            const done = !!date
            const active = s.id === currentStep
            return { ...s, date, done, active }
        }),
    }))

    return { phases, currentPhase, currentStep, inAlertPhase, dates }
}

/** Which lifecycle phase a tracker stage sits in. */
export function phaseForStage(stage) {
    const st = stage || 'RAW'
    if (['RAW', 'TRIAGE', 'VERIFICATION'].includes(st)) {
        return 'signal'
    }
    if (['RISK_ASSESSMENT', 'MONITORING'].includes(st)) {
        return 'event'
    }
    if (st === 'EARLY_ACTION') {
        return 'alert'
    }
    if (st === 'CLOSED') {
        return 'closed'
    }
    return 'signal'
}

export function phaseLabel(phaseId) {
    const map = {
        signal: 'Signal',
        event: 'Event',
        alert: 'Alert',
        closed: 'Closed',
    }
    return map[phaseId] || phaseId
}

export function isPublicHealthAlert(sig) {
    return hasAlertDecision(sig)
}

/**
 * Map a lifecycle strip step to the operable UI action (form / tab / quick).
 * @returns {{ stepId: string, action: string, label: string, enabled: boolean, hint?: string } | null}
 */
export function lifecycleStepAction(sig, stepId) {
    const st = sig?.a?.stage || 'RAW'
    const life = resolveLifecycle(sig)
    const mil = responseMilestones(sig)
    const closed = ['CLOSED', 'DISCARDED', 'DUPLICATE'].includes(st)

    const actions = {
        detection: {
            action: 'tab:overview',
            label: 'Detection',
            enabled: true,
            hint: 'Recorded at intake (detectedAt)',
        },
        reporting: {
            action: 'tab:overview',
            label: 'Reporting',
            enabled: true,
            hint: 'Enrollment / reporting date',
        },
        triage: {
            action: 'modal:triage',
            label: 'Triage',
            enabled: !closed && ['RAW', 'TRIAGE'].includes(st),
            hint: 'Capture Signal (WHO triage)',
        },
        verification: {
            action: 'modal:verify',
            label: 'Verify → Event',
            enabled: !closed && st === 'VERIFICATION',
            hint: 'Verified signal becomes Event',
        },
        riskAssessment: {
            action: 'modal:risk',
            label: 'Risk assessment',
            enabled: !closed && ['RISK_ASSESSMENT', 'MONITORING'].includes(st),
            hint: 'Assess event; Issue Alert or Monitor',
        },
        monitoring: {
            action: 'modal:risk',
            label: 'Monitoring',
            enabled: !closed && ['RISK_ASSESSMENT', 'MONITORING'].includes(st),
            hint: 'Event under observation (no Alert)',
        },
        alertIssued: {
            action: 'modal:risk',
            label: 'Issue alert',
            enabled: !closed && st === 'RISK_ASSESSMENT',
            hint: 'WHO Alert only if intervention is required (else Monitor / Discard)',
        },
        response: {
            action: 'modal:action',
            label: 'Record response',
            enabled: !closed && st === 'EARLY_ACTION',
            hint: 'Response actions after WHO Alert',
        },
        complete: {
            action: mil.allDone || life.dates.complete ? 'modal:close' : 'quick:complete',
            label: mil.allDone || life.dates.complete ? 'Close / Complete' : 'Mark response complete',
            enabled: !closed && st === 'EARLY_ACTION',
            hint: 'Mark response done or close',
        },
        aar: {
            action: 'tab:s717',
            label: 'Record AAR',
            enabled: life.inAlertPhase || st === 'CLOSED',
            hint: 'After-action review (7-1-7)',
        },
    }

    const a = actions[stepId]
    if (!a) {
        return null
    }
    return { stepId, ...a }
}

/** Primary next operable step for ActionBar / strip emphasis. */
export function lifecycleNextAction(sig) {
    const life = resolveLifecycle(sig)
    const order = [
        'triage',
        'verification',
        'riskAssessment',
        'alertIssued',
        'response',
        'complete',
        'aar',
    ]
    const isAdvance = (a) =>
        a?.enabled &&
        (a.action.startsWith('modal:') || a.action.startsWith('quick:'))
    // Prefer current step if it advances the workflow (not a view-only tab)
    const cur = lifecycleStepAction(sig, life.currentStep)
    if (isAdvance(cur)) {
        return cur
    }
    for (const id of order) {
        const a = lifecycleStepAction(sig, id)
        if (isAdvance(a)) {
            return a
        }
    }
    return cur?.enabled ? cur : null
}
