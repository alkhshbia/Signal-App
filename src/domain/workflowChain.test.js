import {
    chainHome,
    isAwaitingVerification,
    isEventRecord,
    isIncomingReport,
    reportMethod,
    riskAssessmentLabel,
} from './workflowChain.js'

describe('surveillance chain', () => {
    it('keeps reports that have not passed triage on Incoming reports', () => {
        expect(isIncomingReport({ a: { stage: 'RAW' } })).toBe(true)
        expect(isIncomingReport({ a: { stage: 'TRIAGE' } })).toBe(true)
        expect(isAwaitingVerification({ a: { stage: 'RAW' } })).toBe(false)
        expect(chainHome({ a: { stage: 'TRIAGE' } }).to).toBe('/incoming')
    })

    it('lists only unverified signals that passed triage', () => {
        const signal = { a: { stage: 'VERIFICATION' } }
        expect(isAwaitingVerification(signal)).toBe(true)
        expect(isEventRecord(signal)).toBe(false)
        expect(chainHome(signal).label).toBe('Signals')
    })

    it('treats a verified signal as an event', () => {
        const event = {
            a: { stage: 'RISK_ASSESSMENT', verifiedAt: '2026-12-16' },
        }
        expect(isEventRecord(event)).toBe(true)
        expect(isAwaitingVerification(event)).toBe(false)
        expect(chainHome(event).to).toBe('/events')
        expect(riskAssessmentLabel(event)).toBe('In progress')
        expect(
            isEventRecord({ a: { stage: 'MONITORING' } })
        ).toBe(true)
    })

    it('reads EBS and IBS from the same record', () => {
        expect(reportMethod({ a: { method: 'IBS' } })).toBe('IBS')
        expect(reportMethod({ stream: 'INDICATOR' })).toBe('IBS')
        expect(reportMethod({ a: { method: 'EBS' } })).toBe('EBS')
    })
})
