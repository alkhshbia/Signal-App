/**
 * One tracker record moves through the surveillance chain.
 * Incoming report: not yet passed triage.
 * Signal: passed triage and not yet verified.
 * Event: verified signal. Risk assessment, monitoring, and the IHR decision happen here.
 */

export function reportMethod(record) {
    const method = record?.a?.method || record?.method || ''
    const origin = record?.a?.origin || record?.origin || ''
    const stream = record?.stream || ''
    if (method === 'IBS' || origin === 'IBS' || stream === 'INDICATOR') {
        return 'IBS'
    }
    return 'EBS'
}

export function isIncomingReport(signal) {
    const stage = signal?.a?.stage || 'RAW'
    return stage === 'RAW' || stage === 'TRIAGE'
}

export function isAwaitingVerification(signal) {
    const stage = signal?.a?.stage || 'RAW'
    return stage === 'VERIFICATION' && !signal?.a?.verifiedAt
}

export function isEventRecord(signal) {
    const stage = signal?.a?.stage || 'RAW'
    if (['DISCARDED', 'DUPLICATE'].includes(stage)) {
        return false
    }
    return (
        !!signal?.a?.verifiedAt ||
        ['RISK_ASSESSMENT', 'EARLY_ACTION', 'MONITORING', 'CLOSED'].includes(
            stage
        )
    )
}

export function isClosedTriage(signal) {
    return ['DISCARDED', 'DUPLICATE'].includes(signal?.a?.stage)
}

export function chainHome(signal) {
    if (isIncomingReport(signal) || isClosedTriage(signal)) {
        return { to: '/incoming', label: 'Incoming reports' }
    }
    if (isAwaitingVerification(signal)) {
        return { to: '/queues', label: 'Signals' }
    }
    if (isEventRecord(signal)) {
        return { to: '/events', label: 'Events' }
    }
    return { to: '/queues', label: 'Signals' }
}

export function riskAssessmentLabel(signal) {
    const stage = signal?.a?.stage || ''
    if (stage === 'RISK_ASSESSMENT') {
        return 'In progress'
    }
    if (stage === 'MONITORING') {
        return 'Monitoring'
    }
    if (stage === 'EARLY_ACTION') {
        return 'Alert'
    }
    if (stage === 'CLOSED') {
        return 'Closed'
    }
    if (signal?.a?.risk) {
        return signal.a.risk
    }
    return 'Not started'
}
