jest.mock('./store.js', () => ({
    ouAncestor: (id, level) => {
        if (!id) {
            return null
        }
        // fake path: region is first 4 chars
        return String(id).slice(0, 4) + String(level)
    },
}))
jest.mock('./api.js', () => ({
    get: async () => ({ organisationUnits: [] }),
}))

import {
    attackRateByPlace,
    casesByPlace,
    countByPlace,
} from './maps.js'

const sigs = [
    {
        orgUnit: 'REGA-d1',
        a: { hazard: 'BIO_AWD', cases: '10' },
    },
    {
        orgUnit: 'REGA-d2',
        a: { hazard: 'BIO_MEASLES', cases: '4' },
    },
    {
        orgUnit: 'REGB-d1',
        a: { hazard: 'BIO_AWD', cases: '20' },
    },
]

describe('countByPlace / casesByPlace', () => {
    it('counts signals and cases by ancestor', () => {
        const counts = countByPlace(sigs, 2)
        expect(counts.get('REGA2')).toBe(2)
        expect(counts.get('REGB2')).toBe(1)
        const awd = countByPlace(sigs, 2, { hazard: 'BIO_AWD' })
        expect(awd.get('REGA2')).toBe(1)
        expect(awd.get('REGB2')).toBe(1)
        const cases = casesByPlace(sigs, 2, { hazard: 'BIO_AWD' })
        expect(cases.get('REGA2')).toBe(10)
        expect(cases.get('REGB2')).toBe(20)
    })

    it('keeps reported zero distinct from missing or invalid case counts', () => {
        const rows = [
            { orgUnit: 'REGA-d1', a: { cases: '0' } },
            { orgUnit: 'REGA-d2', a: {} },
            { orgUnit: 'REGB-d1', a: { cases: 'not-a-number' } },
        ]
        const counts = casesByPlace(rows, 2)
        expect(counts.get('REGA2')).toBe(0)
        expect(counts.has('REGB2')).toBe(false)
    })
})

describe('attackRateByPlace', () => {
    it('uses cases when population is missing', () => {
        const r = attackRateByPlace(sigs, 2, new Map())
        expect(r.mode).toBe('cases')
        expect(r.hasPopulation).toBe(false)
        expect(r.values.get('REGA2')).toBe(14)
    })

    it('computes cases per 100,000 when population exists', () => {
        const pop = new Map([
            ['REGA2', 100000],
            ['REGB2', 50000],
        ])
        const r = attackRateByPlace(sigs, 2, pop)
        expect(r.mode).toBe('rate')
        expect(r.values.get('REGA2')).toBe(14)
        expect(r.values.get('REGB2')).toBe(40)
    })

    it('omits rates where the population denominator is missing', () => {
        const r = attackRateByPlace(
            [
                { orgUnit: 'REGA-d1', a: { cases: '3' } },
                { orgUnit: 'REGB-d1', a: { cases: '5' } },
            ],
            2,
            new Map([['REGA2', 100000]])
        )
        expect(r.mode).toBe('rate')
        expect(r.values.get('REGA2')).toBe(3)
        expect(r.values.has('REGB2')).toBe(false)
    })

    it('rejects infinite population values as unavailable denominators', () => {
        const r = attackRateByPlace(
            [{ orgUnit: 'REGA-d1', a: { cases: '3' } }],
            2,
            new Map([['REGA2', Infinity]])
        )
        expect(r.mode).toBe('cases')
        expect(r.hasPopulation).toBe(false)
    })
})
