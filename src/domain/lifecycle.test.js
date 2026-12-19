import {
    resolveLifecycle,
    phaseForStage,
    isPublicHealthAlert,
    lifecycleNextAction,
    lifecycleStepAction,
    LIFECYCLE_PHASES,
} from './lifecycle.js'

describe('lifecycle (Signal → Event → Alert)', () => {
    it('defines Signal / Event / Alert phases with WHO-mapped steps', () => {
        expect(LIFECYCLE_PHASES.map((p) => p.id)).toEqual([
            'signal',
            'event',
            'alert',
        ])
        expect(LIFECYCLE_PHASES[0].steps.map((s) => s.id)).toEqual([
            'detection',
            'reporting',
            'triage',
            'verification',
        ])
        expect(LIFECYCLE_PHASES[1].steps.map((s) => s.id)).toEqual([
            'riskAssessment',
            'monitoring',
        ])
        expect(LIFECYCLE_PHASES[2].steps.map((s) => s.id)).toEqual([
            'alertIssued',
            'response',
            'complete',
            'aar',
        ])
    })

    it('maps tracker stages to phases', () => {
        expect(phaseForStage('TRIAGE')).toBe('signal')
        expect(phaseForStage('RISK_ASSESSMENT')).toBe('event')
        expect(phaseForStage('MONITORING')).toBe('event')
        expect(phaseForStage('EARLY_ACTION')).toBe('alert')
    })

    it('keeps risk assessment under Event, not Alert', () => {
        const life = resolveLifecycle({
            enrolledAt: '2026-11-07T00:00:00Z',
            a: {
                stage: 'RISK_ASSESSMENT',
                detectedAt: '2026-11-05',
                triagedAt: '2026-11-06',
                verifiedAt: '2026-11-06',
                assessedAt: '2026-11-26',
                stageEnteredAt: '2026-11-26',
                notifiedAt: '2026-11-06',
            },
        })
        expect(life.currentPhase).toBe('event')
        expect(life.currentStep).toBe('riskAssessment')
        expect(life.inAlertPhase).toBe(false)
        expect(
            isPublicHealthAlert({
                a: { stage: 'RISK_ASSESSMENT', notifiedAt: '2026-11-06' },
            })
        ).toBe(false)
    })

    it('does not treat notifiedAt alone as WHO Alert', () => {
        const sig = {
            enrolledAt: '2026-11-07T00:00:00Z',
            a: {
                stage: 'VERIFICATION',
                notifiedAt: '2026-11-07',
                triagedAt: '2026-11-06',
            },
        }
        expect(isPublicHealthAlert(sig)).toBe(false)
        expect(resolveLifecycle(sig).inAlertPhase).toBe(false)
    })

    it('enters Alert phase on EARLY_ACTION decision/stage', () => {
        const sig = {
            enrolledAt: '2026-11-07T00:00:00Z',
            a: {
                stage: 'EARLY_ACTION',
                decision: 'EARLY_ACTION',
                notifiedAt: '2026-11-27',
                assessedAt: '2026-11-26',
                stageEnteredAt: '2026-11-27',
                responseStartAt: '2026-11-27',
            },
        }
        const life = resolveLifecycle(sig)
        expect(life.inAlertPhase).toBe(true)
        expect(life.currentPhase).toBe('alert')
        expect(life.dates.alertIssued).toBeTruthy()
        expect(isPublicHealthAlert(sig)).toBe(true)
    })

    it('exposes operable next actions along the WHO chain', () => {
        expect(
            lifecycleNextAction({ a: { stage: 'RAW' } })?.action
        ).toBe('modal:triage')
        expect(
            lifecycleStepAction({ a: { stage: 'VERIFICATION' } }, 'verification')
                ?.enabled
        ).toBe(true)
        expect(
            lifecycleStepAction(
                { a: { stage: 'RISK_ASSESSMENT' } },
                'alertIssued'
            )?.enabled
        ).toBe(true)
        const alertNext = lifecycleNextAction({
            a: {
                stage: 'EARLY_ACTION',
                decision: 'EARLY_ACTION',
                stageEnteredAt: '2026-11-27',
            },
            events: [],
        })
        expect(alertNext?.action).toBe('modal:action')
        expect(alertNext?.stepId).toBe('response')
    })
})
