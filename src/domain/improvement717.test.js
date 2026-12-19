import { bottleneckValues, correctiveValues, correctivesFor, validateBottleneck, validateCorrective } from './improvement717.js'

const sig = {
    events: [
        { stage: 'bottleneck', event: 'B1', v: { beKind: 'BOTTLENECK' } },
        { stage: 'corrective', event: 'C1', v: { caBottleneck: 'B1' } },
        { stage: 'corrective', event: 'C2', v: { caBottleneck: 'OTHER' } },
    ],
}

describe('7-1-7 bottlenecks and corrective actions (L-01)', () => {
    it('requires kind, interval and description for a bottleneck', () => {
        expect(validateBottleneck({})).toEqual(['beKind', 'beInterval', 'beDescription'])
        expect(validateBottleneck({ beKind: 'ENABLER', beInterval: 'RESPONSE', beDescription: 'RRT ready' })).toEqual([])
    })

    it('a completed corrective action needs a completion date that is not in the future', () => {
        const base = { caBottleneck: 'B1', caDescription: 'Train', caTerm: 'IMMEDIATE', caStatus: 'COMPLETED' }
        const bottlenecks = sig.events.slice(0, 1)
        expect(validateCorrective(base, { bottlenecks, today: '2026-12-17' })).toEqual(['caCompleted'])
        expect(validateCorrective({ ...base, caCompleted: '2026-12-18' }, { bottlenecks, today: '2026-12-17' })).toEqual(['caCompleted'])
        expect(validateCorrective({ ...base, caCompleted: '2026-12-16' }, { bottlenecks, today: '2026-12-17' })).toEqual([])
        expect(validateCorrective({ ...base, caCompleted: '2026-12-16', caBottleneck: 'NOPE' }, { bottlenecks })).toEqual(['caBottleneck'])
        expect(validateCorrective({ ...base, caCompleted: '2026-12-16', caStart: '2026-12-10', caEnd: '2026-12-01' }, { bottlenecks })).toEqual(['caEnd'])
    })

    it('clears the completed date unless completed, and stores top priority as "true" or empty', () => {
        expect(correctiveValues({ caStatus: 'IN_PROGRESS', caCompleted: '2026-12-01', caTop: true })).toMatchObject({ caCompleted: '', caTop: 'true' })
        expect(bottleneckValues({ beTop: false }).beTop).toBe('')
    })

    it('links corrective actions to their bottleneck', () => {
        expect(correctivesFor(sig, 'B1').map((c) => c.event)).toEqual(['C1'])
    })
})
