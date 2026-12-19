import {
    computeConversionFunnel,
    computeSourceUsefulness,
} from './funnel.js'

describe('computeConversionFunnel', () => {
    it('counts signal → event → alert → closed', () => {
        const f = computeConversionFunnel([
            { a: { stage: 'RAW' } },
            { a: { stage: 'RISK_ASSESSMENT', verifiedAt: '2026-11-01' } },
            {
                a: {
                    stage: 'EARLY_ACTION',
                    verifiedAt: '2026-11-01',
                    decision: 'EARLY_ACTION',
                    assessedAt: '2026-11-02',
                },
            },
            {
                a: {
                    stage: 'CLOSED',
                    verifiedAt: '2026-11-01',
                    decision: 'EARLY_ACTION',
                    assessedAt: '2026-11-02',
                    responseDoneAt: '2026-11-10',
                },
            },
        ])
        expect(f.signals).toBe(4)
        expect(f.events).toBe(3)
        expect(f.alerts).toBe(2)
        expect(f.responseClosed).toBe(1)
        expect(f.rates.signalToEvent).toBe(75)
    })
})

describe('computeSourceUsefulness', () => {
    it('ranks sources by alert yield', () => {
        const rows = computeSourceUsefulness([
            {
                a: {
                    source: 'HOTLINE',
                    verifiedAt: 'x',
                    decision: 'EARLY_ACTION',
                    stage: 'EARLY_ACTION',
                    assessedAt: 'y',
                },
            },
            { a: { source: 'MEDIA', stage: 'DISCARDED' } },
            { a: { source: 'MEDIA', stage: 'RAW' } },
        ])
        expect(rows[0].source).toBe('HOTLINE')
        expect(rows[0].alertYield).toBe(100)
    })
})
