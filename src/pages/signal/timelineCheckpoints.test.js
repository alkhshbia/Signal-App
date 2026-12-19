jest.mock('../../domain/config.js', () => ({
    cfg: () => ({ sla: { detectionD: 7, notificationH: 24, responseD: 7 } }),
}))

import { buildCheckpointTimeline } from './timelineCheckpoints.js'

describe('buildCheckpointTimeline', () => {
    it('orders dated EWAR checkpoints and stacks same-day pills', () => {
        const model = buildCheckpointTimeline(
            {
                enrolledAt: '2026-11-03T08:00:00.000',
                a: {
                    onset: '2026-11-02',
                    detectedAt: '2026-11-03',
                    triagedAt: '2026-11-04',
                    verifiedAt: '2026-11-05',
                    assessedAt: '2026-11-06',
                    stage: 'EARLY_ACTION',
                    decision: 'EARLY_ACTION',
                    stageEnteredAt: '2026-11-07T10:00:00.000',
                    notifiedAt: '2026-11-07',
                    responseStartAt: '2026-11-08',
                },
                events: [
                    {
                        stage: 's717',
                        v: {
                            era1Status: 'DONE',
                            era1Date: '2026-11-08',
                            era2Status: 'DONE',
                            era2Date: '2026-11-08',
                        },
                    },
                ],
            },
            '2026-11-20'
        )

        expect(model.items.length).toBeGreaterThan(4)
        expect(model.items[0].date <= model.items[model.items.length - 1].date).toBe(
            true
        )
        expect(model.ticks.some((t) => t.label)).toBe(true)
        expect(model.todayOffset).not.toBeNull()
        // Two ERAs on same day → stacked lanes
        const eras = model.laid.filter((m) => m.kind === 'era')
        expect(eras.length).toBe(2)
        expect(eras[0].date).toBe(eras[1].date)
        expect(new Set(eras.map((e) => e.lane)).size).toBe(2)
        expect(model.maxStack).toBeGreaterThanOrEqual(2)
    })

    it('uses a real calendar span covering today', () => {
        const model = buildCheckpointTimeline(
            {
                a: {
                    detectedAt: '2026-11-02',
                    stage: 'RAW',
                },
            },
            '2026-12-01'
        )
        expect(model.start <= '2026-11-02').toBe(true)
        expect(model.end >= '2026-12-01').toBe(true)
        expect(model.span).toBeGreaterThan(20)
    })
})
