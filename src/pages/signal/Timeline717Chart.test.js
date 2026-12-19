jest.mock('../../domain/config.js', () => ({
    cfg: () => ({ sla: { detectionD: 7, notificationH: 24, responseD: 7 } }),
}))

import {
    build717ChartModel,
    buildAxisTicks,
    formatAxisDate,
    formatEraGroup,
    layoutMarkerLabels,
} from './Timeline717Chart.jsx'

describe('formatEraGroup', () => {
    it('uses en-dash for consecutive ERAs', () => {
        expect(formatEraGroup([1, 2, 3])).toBe('ERA 1–3')
        expect(formatEraGroup([1, 2, 4])).toBe('ERA 1, 2, 4')
    })
})

describe('formatAxisDate', () => {
    it('formats calendar axis labels', () => {
        expect(formatAxisDate('2026-12-06')).toBe('6 Dec')
        expect(formatAxisDate('2027-01-03')).toBe('3 Jan')
    })
})

describe('buildAxisTicks', () => {
    it('returns calendar labels with D+ secondary', () => {
        const ticks = buildAxisTicks('2026-11-01', 60)
        expect(ticks[0]).toMatchObject({
            day: 0,
            label: '1 Nov',
            dPlus: 'D0',
        })
        expect(ticks.some((t) => t.day === 60)).toBe(true)
        expect(ticks.every((t) => t.label && t.dPlus)).toBe(true)
    })
})

describe('build717ChartModel', () => {
    it('uses human window captions (never hex) and groups same-day ERAs', () => {
        const model = build717ChartModel(
            {
                a: {
                    onset: '2026-11-01',
                    detectedAt: '2026-11-05',
                    notifiedAt: '2026-11-06',
                },
                events: [
                    {
                        stage: 's717',
                        v: {
                            era1Status: 'DONE',
                            era1Date: '2026-11-11',
                            era2Status: 'DONE',
                            era2Date: '2026-11-11',
                            era3Status: 'DONE',
                            era3Date: '2026-11-11',
                        },
                    },
                ],
            },
            '2026-11-17'
        )
        for (const w of model.windows) {
            expect(w.title).toMatch(/Detection|Notification|Response/)
            expect(w.title).not.toMatch(/^#/)
            expect(w.caption).not.toMatch(/^#/)
            expect(w.ink).toMatch(/^#/)
        }
        const era = model.markers.find((m) => m.kind === 'era')
        expect(era.label).toBe('ERA 1–3')
        expect(model.markers.find((m) => m.id === 'detection').color).toBe(
            '#be123c'
        )
        expect(model.axis[0].label).toMatch(/Nov/)
    })

    it('scales a two-month-old signal past D16 with calendar ticks', () => {
        const model = build717ChartModel(
            {
                a: {
                    onset: '2026-10-01',
                    detectedAt: '2026-10-05',
                    notifiedAt: '2026-10-06',
                },
                events: [
                    {
                        stage: 's717',
                        v: {
                            era1Status: 'DONE',
                            era1Date: '2026-10-10',
                        },
                    },
                ],
            },
            '2026-12-01'
        )
        expect(model.maxDay).toBeGreaterThanOrEqual(60)
        expect(model.maxDay).toBeGreaterThan(16)
        expect(model.axis.some((t) => /Dec|Nov|Oct/.test(t.label))).toBe(true)
        expect(model.axis.every((t) => /^D\d+$/.test(t.dPlus))).toBe(true)
    })
})

describe('layoutMarkerLabels', () => {
    it('staggers lanes and tip-only when very close', () => {
        const laid = layoutMarkerLabels(
            [
                { id: 'a', cx: 100, label: 'A', short: 'A' },
                { id: 'b', cx: 110, label: 'B', short: 'B' },
                { id: 'c', cx: 125, label: 'C', short: 'C' },
                { id: 'd', cx: 300, label: 'D', short: 'D' },
            ],
            { minGap: 72, tipOnlyGap: 40, lanes: 3 }
        )
        expect(laid.every((m) => m.side === 'below')).toBe(true)
        expect(laid.some((m) => m.labelMode === 'tip')).toBe(true)
        expect(laid.find((m) => m.id === 'd').labelMode).not.toBe('tip')
    })
})
