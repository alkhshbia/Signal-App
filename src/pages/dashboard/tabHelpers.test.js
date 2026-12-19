import { OPTION_CODES } from '../../domain/ids.js'
import {
    PERF_CSV_HEAD,
    caStatusCounts,
    emptyGroup,
    fullByHazardGroupBars,
    hazardsForChart,
    intervalCounts,
    perfCsvRows,
} from './tabHelpers.js'

describe('dashboard tabHelpers', () => {
    it('hazardsForChart keeps only hazards with signals, sorted by count', () => {
        const byHaz = [
            { ...emptyGroup('BIO_AWD'), n: 2, key: 'BIO_AWD' },
            { ...emptyGroup('BIO_MENINGITIS'), n: 5, key: 'BIO_MENINGITIS' },
            { ...emptyGroup('BIO_MEASLES'), n: 0, key: 'BIO_MEASLES' },
        ]
        const all = hazardsForChart(byHaz)
        expect(all).toHaveLength(2)
        expect(all[0].key).toBe('BIO_MENINGITIS')
        expect(all[1].key).toBe('BIO_AWD')
        expect(all.every((g) => g.n > 0)).toBe(true)
        expect(OPTION_CODES.hazard.length).toBeGreaterThan(2)
    })

    it('fullByHazardGroupBars includes event groups even when full.n is 0', () => {
        const byGroup = [
            {
                key: 'BIOLOGICAL',
                events: 1,
                K: { full: { n: 0, met: 0, pct: null } },
            },
            {
                key: 'NATURAL',
                events: 0,
                K: { full: { n: 0, met: 0, pct: null } },
            },
            {
                key: 'CHEMICAL',
                events: 3,
                K: { full: { n: 3, met: 2, pct: 67 } },
            },
        ]
        const bars = fullByHazardGroupBars(byGroup, ['#a', '#b'])
        expect(bars).toHaveLength(2)
        expect(bars[0]).toMatchObject({
            key: 'BIOLOGICAL',
            value: 0,
            color: '#a',
        })
        expect(bars[1]).toMatchObject({
            key: 'CHEMICAL',
            value: 67,
            color: '#b',
        })
    })

    it('caStatusCounts and intervalCounts match option codes', () => {
        const cas = [
            { v: { caStatus: 'COMPLETED' } },
            { v: { caStatus: 'COMPLETED' } },
            { v: { caStatus: 'STUCK' } },
        ]
        const counts = caStatusCounts(cas, OPTION_CODES.caStatus)
        expect(counts.COMPLETED).toBe(2)
        expect(counts.STUCK).toBe(1)
        expect(counts.NOT_STARTED).toBe(0)

        const bes = [
            { v: { beInterval: 'DETECTION' } },
            { v: { beInterval: 'RESPONSE' } },
            { v: { beInterval: 'DETECTION' } },
        ]
        const iv = intervalCounts(bes, OPTION_CODES.interval717)
        expect(iv).toEqual({
            DETECTION: 2,
            NOTIFICATION: 0,
            RESPONSE: 1,
        })
    })

    it('leaves all three suppressed CFR cells blank', () => {
        const [row] = perfCsvRows([emptyGroup('BIO')], (key) => key)
        expect(row.slice(7, 10)).toEqual(['', '', ''])
    })

    it('perfCsvRows emits the full 15-column export shape', () => {
        expect(PERF_CSV_HEAD).toHaveLength(15)
        const rows = perfCsvRows(
            [
                {
                    key: 'BIO_AWD',
                    n: 3,
                    events: 2,
                    open: 1,
                    high: 1,
                    cases: 10,
                    deaths: 1,
                    cfr: 10,
                    cfrDeaths: 1,
                    cfrCases: 10,
                    K: {
                        median: { detection: 4 },
                        detection: { pct: 50 },
                        notification: { pct: 100 },
                        response: { pct: 0 },
                        full: { pct: 25 },
                    },
                },
            ],
            (k) => `L:${k}`
        )
        expect(rows[0]).toEqual([
            'L:BIO_AWD',
            3,
            2,
            1,
            1,
            10,
            1,
            10,
            1,
            10,
            4,
            50,
            100,
            0,
            25,
        ])
    })
})
