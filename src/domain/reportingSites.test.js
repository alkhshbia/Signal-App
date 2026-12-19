import {
    computeSiteKpis,
    descendantsAtLevel,
    enrollOrgUnits,
    normalizeReportingState,
    searchOrgUnits,
    upsertSite,
    upsertWeekSubmission,
    weekStartOf,
} from './reportingSites.js'

describe('weekStartOf', () => {
    it('returns Monday of the week', () => {
        expect(weekStartOf('2026-12-16')).toBe('2026-12-14')
    })
})

describe('computeSiteKpis', () => {
    it('computes coverage, completeness, timeliness, zero compliance', () => {
        let state = { sites: [], weeks: [] }
        state = upsertSite(state, {
            id: 's1',
            name: 'Clinic A',
            active: true,
        })
        state = upsertSite(state, {
            id: 's2',
            name: 'Clinic B',
            active: true,
        })
        state = upsertSite(state, {
            id: 's3',
            name: 'Clinic C',
            active: true,
        })
        state = upsertWeekSubmission(state, {
            weekStart: '2026-12-14',
            siteId: 's1',
            status: 'REPORTED',
            onTime: true,
        })
        state = upsertWeekSubmission(state, {
            weekStart: '2026-12-14',
            siteId: 's2',
            status: 'ZERO',
            onTime: true,
        })
        // s3 missing
        const k = computeSiteKpis(state, '2026-12-14')
        expect(k.enrolled).toBe(3)
        expect(k.reported).toBe(1)
        expect(k.zero).toBe(1)
        expect(k.missing).toBe(1)
        expect(k.coveragePct).toBe(66.7)
        expect(k.timelinessPct).toBe(66.7)
        expect(k.zeroCompliancePct).toBe(33.3)
    })

    it('keys weekly KPIs by organisation unit id', () => {
        let state = enrollOrgUnits(
            { sites: [], weeks: [] },
            [
                { id: 'FAC00000001', displayName: 'Clinic A', level: 4, path: '/NAT/REG/DIS/FAC00000001' },
                { id: 'FAC00000002', displayName: 'Clinic B', level: 4, path: '/NAT/REG/DIS/FAC00000002' },
            ]
        )
        state = upsertWeekSubmission(state, {
            weekStart: '2026-12-14',
            siteId: 'FAC00000001',
            status: 'REPORTED',
            onTime: true,
        })
        const k = computeSiteKpis(state, '2026-12-14')
        expect(k.enrolled).toBe(2)
        expect(k.reported).toBe(1)
        expect(k.missing).toBe(1)
        expect(state.sites[0].orgUnitId).toBe('FAC00000001')
    })
})

const ous = [
    { id: 'NAT00000001', displayName: 'Country', level: 1, path: '/NAT00000001' },
    { id: 'REG00000001', displayName: 'North', level: 2, path: '/NAT00000001/REG00000001' },
    { id: 'DIS00000001', displayName: 'District A', level: 3, path: '/NAT00000001/REG00000001/DIS00000001' },
    { id: 'FAC00000001', displayName: 'Clinic A', level: 4, path: '/NAT00000001/REG00000001/DIS00000001/FAC00000001' },
    { id: 'FAC00000002', displayName: 'Clinic B', level: 4, path: '/NAT00000001/REG00000001/DIS00000001/FAC00000002' },
    { id: 'FAC00000003', displayName: 'Other clinic', level: 4, path: '/NAT00000001/REG00000001/DIS00000002/FAC00000003' },
]

describe('org unit enrollment helpers', () => {
    it('drops free-text sites that are not org units', () => {
        const n = normalizeReportingState({
            sites: [
                { id: 'abc', name: 'Typed clinic' },
                {
                    id: 'FAC00000001',
                    orgUnitId: 'FAC00000001',
                    name: 'Clinic A',
                    active: true,
                },
            ],
            weeks: [
                { weekStart: '2026-12-14', siteId: 'abc', status: 'REPORTED' },
                {
                    weekStart: '2026-12-14',
                    siteId: 'FAC00000001',
                    status: 'ZERO',
                },
            ],
        })
        expect(n.sites).toHaveLength(1)
        expect(n.sites[0].orgUnitId).toBe('FAC00000001')
        expect(n.weeks).toHaveLength(1)
        expect(n.weeks[0].siteId).toBe('FAC00000001')
    })

    it('lists facilities under a district', () => {
        const fac = descendantsAtLevel(ous, 'DIS00000001', 4)
        expect(fac.map((o) => o.id).sort()).toEqual([
            'FAC00000001',
            'FAC00000002',
        ])
    })

    it('searches org units by name', () => {
        expect(searchOrgUnits(ous, 'clinic a').map((o) => o.id)).toEqual([
            'FAC00000001',
        ])
    })
})
