jest.mock('./store.js', () => ({
    ouAncestor: (id) => id,
}))

import {
    alertPerformance,
    dailyCaseTable,
    partnerPerformance,
    sourceCounts,
} from './whoPack.js'

describe('alertPerformance', () => {
    it('counts raised, verified, discard, risk assessment', () => {
        const weekStart = '2026-12-14'
        const sigs = [
            {
                enrolledAt: '2026-12-15',
                a: {
                    detectedAt: '2026-12-15',
                    decision: 'EARLY_ACTION',
                    verifiedAt: '2026-12-15',
                    assessedAt: '2026-12-16',
                    risk: 'HIGH',
                    stage: 'EARLY_ACTION',
                },
            },
            {
                enrolledAt: '2026-12-15',
                a: {
                    detectedAt: '2026-12-15',
                    stage: 'DISCARDED',
                    risk: 'LOW',
                },
            },
            {
                enrolledAt: '2026-12-16',
                a: {
                    detectedAt: '2026-12-16',
                    stage: 'RISK_ASSESSMENT',
                    verifiedAt: '2026-12-16',
                    risk: 'MODERATE',
                },
            },
        ]
        const p = alertPerformance(sigs, weekStart)
        expect(p.raised).toBe(1)
        expect(p.verifiedPct).toBe(100)
        expect(p.risk.HIGH).toBe(1)
        expect(p.risk.MODERATE).toBe(1)
        expect(p.inRiskAssessmentPct).toBeGreaterThan(0)
    })
})

describe('sourceCounts and partners', () => {
    it('splits the three named sources', () => {
        const c = sourceCounts(
            [
                {
                    enrolledAt: '2026-12-15',
                    a: { method: 'IBS', detectedAt: '2026-12-15' },
                },
                {
                    enrolledAt: '2026-12-15',
                    a: {
                        method: 'EBS',
                        detectedAt: '2026-12-15',
                        deaths: '2',
                    },
                },
            ],
            '2026-12-14'
        )
        expect(c.indicator).toBe(1)
        expect(c.eventBased).toBe(1)
        expect(c.mortality).toBe(1)
    })

    it('keeps partners with zero reports', () => {
        const rows = partnerPerformance(
            [
                { id: 'p1', name: 'Partner A' },
                { id: 'p2', name: 'Partner B' },
            ],
            {
                sites: [
                    {
                        id: 'ou1',
                        partnerId: 'p1',
                        active: true,
                    },
                ],
                weeks: [
                    {
                        weekStart: '2026-12-14',
                        siteId: 'ou1',
                        status: 'REPORTED',
                        onTime: true,
                    },
                ],
            },
            '2026-12-14'
        )
        const b = rows.find((r) => r.partnerId === 'p2')
        expect(b).toBeTruthy()
        expect(b.facilities).toBe(0)
        expect(b.reported).toBe(0)
    })
})

describe('dailyCaseTable', () => {
    it('splits suspected confirmed probable and CFR', () => {
        const { rows, asOf } = dailyCaseTable(
            [
                {
                    orgUnit: 'REG1',
                    status: 'CONFIRMED',
                    outcome: 'DIED',
                    enrolledAt: '2026-12-16',
                },
                {
                    orgUnit: 'REG1',
                    status: 'CONFIRMED',
                    outcome: 'RECOVERED',
                    enrolledAt: '2026-12-15',
                },
                {
                    orgUnit: 'REG1',
                    status: 'SUSPECTED',
                    outcome: 'UNKNOWN',
                    enrolledAt: '2026-12-14',
                },
            ],
            { level: 2 }
        )
        expect(asOf).toBe('2026-12-16')
        expect(rows[0].confirmed).toBe(2)
        expect(rows[0].deathsConfirmed).toBe(1)
        expect(rows[0].cfrConfirmed).toBe(50)
        expect(rows[0].recovered).toBe(1)
        expect(rows[0].suspected).toBe(1)
    })
})
