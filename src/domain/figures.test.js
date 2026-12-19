import { perfCsvRows } from '../pages/dashboard/tabHelpers.js'
import { cfrOf, isReceived, metricDefinition, metricValue, METRIC_DEFINITIONS, verifiedCaseTotals } from './figures.js'
import { computeConversionFunnel } from './funnel.js'
import { groupPerf } from './perf.js'
import { allowed } from './workflow.js'

jest.mock('./api.js', () => ({ trackerImport: jest.fn(), newUid: () => 'x' }))

describe('figures (R-18)', () => {
    it('distinguishes unreported totals from zero in grouped figures and CSV', () => {
        const signals = [' ', -1, 'invalid', null, Infinity].map((cases) => ({ a: { cases, deaths: '0' } }))
        const groups = groupPerf([], signals, () => 'A')
        expect(groups[0]).toMatchObject({ cases: null, deaths: 0 })
        expect(perfCsvRows(groups, String)[0].slice(5, 7)).toEqual(['', 0])
        signals.push({ a: { cases: '4' } })
        expect(groupPerf([], signals, () => 'A')[0].cases).toBe(4)
    })

    it('CFR is hidden below the minimum case count', () => {
        expect(cfrOf(1, 4, 10)).toBeNull()
        expect(cfrOf(1, 10, 10)).toBe(10)
        expect(cfrOf(0, 0, 1)).toBeNull()
        expect(cfrOf(1, 3, 1)).toBe(33.3)
    })

    it('CFR counts verified signals only', () => {
        const sigs = [
            { a: { verifiedAt: '2026-12-01', cases: '20', deaths: '2' } },
            { a: { cases: '100', deaths: '50' } },
        ]
        expect(verifiedCaseTotals(sigs)).toEqual({ cases: 20, deaths: 2 })
    })

    it('"Received" excludes historical and duplicate signals', () => {
        const sigs = [
            { a: { stage: 'RAW' } },
            { a: { stage: 'DUPLICATE' } },
            { a: { stage: 'CLOSED', historical: 'true' } },
            { a: { stage: 'VERIFICATION' } },
        ]
        expect(sigs.filter(isReceived)).toHaveLength(2)
        const f = computeConversionFunnel(sigs)
        expect(f.signals).toBe(2)
        expect(f.discarded).toBe(1)
    })

    it('publishes one contract for every dashboard metric', () => {
        expect(Object.keys(METRIC_DEFINITIONS)).toEqual(expect.arrayContaining(['signals', 'events', 'cases', 'full', 'detection', 'notification', 'response']))
        expect(metricDefinition('unknown').id).toBe('signals')
        expect(metricDefinition('cases')).toMatchObject({ verification: 'verified', duplicates: 'excluded', historical: 'excluded', missing: 'omit group' })
    })

    it('uses the registry selector and preserves missing values', () => {
        const group = { n: 4, events: 2, cases: null, K: { full: { pct: 75 }, detection: { pct: null } } }
        expect(metricValue(group, 'signals')).toBe(4)
        expect(metricValue(group, 'full')).toBe(75)
        expect(metricValue(group, 'detection')).toBeNull()
        expect(metricValue(group, 'cases')).toBeNull()
    })
})

describe('verification outcome (B-02)', () => {
    it('a signal in verification cannot move to monitoring', () => {
        expect(allowed('VERIFICATION', 'MONITORING')).toBe(false)
        expect(allowed('VERIFICATION', 'VERIFICATION')).toBe(true)
        expect(allowed('VERIFICATION', 'RISK_ASSESSMENT')).toBe(true)
    })

    it('the performance table counts received signals only', () => {
        const sigs = [
            { orgUnit: 'A', a: { hazard: 'H' } },
            { orgUnit: 'A', a: { hazard: 'H', historical: 'true' } },
            { orgUnit: 'A', a: { hazard: 'H', stage: 'DUPLICATE' } },
        ]
        const [g] = groupPerf([], sigs, (s) => s.a.hazard)
        expect(g.n).toBe(1)
    })
})
