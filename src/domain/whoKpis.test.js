import { computeWhoKpis, weeklyEpiSummary } from './whoKpis.js'

describe('computeWhoKpis', () => {
    it('scores 48h verification and risk assessment', () => {
        const k = computeWhoKpis([
            {
                enrolledAt: '2026-11-01T08:00:00.000Z',
                a: {
                    verifiedAt: '2026-11-02T08:00:00.000Z',
                    assessedAt: '2026-11-03T08:00:00.000Z',
                },
            },
            {
                enrolledAt: '2026-11-01T08:00:00.000Z',
                a: {
                    verifiedAt: '2026-11-05T08:00:00.000Z',
                },
            },
        ])
        expect(k.verified48h.n).toBe(2)
        expect(k.verified48h.met).toBe(1)
        expect(k.riskAssessed48h.n).toBe(1)
        expect(k.riskAssessed48h.met).toBe(1)
    })
})

describe('weeklyEpiSummary', () => {
    it('counts signals in the week window', () => {
        const s = weeklyEpiSummary(
            [
                {
                    enrolledAt: '2026-12-14T10:00:00.000Z',
                    a: { stage: 'RAW' },
                },
                {
                    enrolledAt: '2026-11-01T10:00:00.000Z',
                    a: { stage: 'RAW' },
                },
            ],
            '2026-12-16'
        )
        expect(s.signals).toBe(1)
        expect(s.weekEnd).toBe('2026-12-16')
    })
})
