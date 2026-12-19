import { deriveAlerts, filterAlerts, alertKey, statusLabel } from './alerts.js'

jest.mock('./store.js', () => ({
    ouName: (id) => id || '',
}))

describe('alerts domain (WHO Alert phase)', () => {
    it('alertKey joins kind and signal id', () => {
        expect(alertKey('ph', 'abc')).toBe('ph:abc')
    })

    it('derives public-health alerts, not SLA or IBS signals', () => {
        const signals = [
            {
                id: 's-sla',
                orgUnit: 'ou1',
                enrolledAt: '2025-05-01T00:00:00Z',
                a: {
                    key: 'SIG-1',
                    stage: 'TRIAGE',
                    detectedAt: '2025-05-01',
                },
            },
            {
                id: 's-ibs',
                orgUnit: 'ou2',
                enrolledAt: '2025-05-02T00:00:00Z',
                a: {
                    key: 'SIG-2',
                    stage: 'RAW',
                    method: 'IBS',
                    cases: 12,
                    detectedAt: '2025-05-02',
                },
            },
            {
                id: 's-alert',
                orgUnit: 'ou3',
                enrolledAt: '2025-05-03T00:00:00Z',
                a: {
                    key: 'SIG-3',
                    stage: 'EARLY_ACTION',
                    decision: 'EARLY_ACTION',
                    notifiedAt: '2025-05-04',
                    risk: 'HIGH',
                    detectedAt: '2025-05-03',
                    stageEnteredAt: '2025-05-04',
                },
            },
            {
                id: 's-monitor',
                orgUnit: 'ou4',
                enrolledAt: '2025-05-05T00:00:00Z',
                a: {
                    key: 'SIG-4',
                    stage: 'MONITORING',
                    assessedAt: '2025-05-06',
                    detectedAt: '2025-05-05',
                    stageEnteredAt: '2025-05-06',
                },
            },
        ]
        const { alerts } = deriveAlerts(signals, { seq: 10 })
        expect(alerts).toHaveLength(1)
        expect(alerts[0].kind).toBe('ph')
        expect(alerts[0].signalId).toBe('s-alert')
        expect(alerts[0].status).toBe('ISSUED')
        expect(alerts[0].priority).toBe('HIGH')
        expect(alerts[0].rule).toMatch(/risk assessment/)
        expect(alerts.some((a) => a.kind === 'sla')).toBe(false)
        expect(alerts.some((a) => a.kind === 'ibs')).toBe(false)
    })

    it('filterAlerts respects status and priority', () => {
        const list = [
            { id: 'A1', status: 'ISSUED', priority: 'HIGH', createdAt: '2025-05-10' },
            {
                id: 'A2',
                status: 'RESPONSE',
                priority: 'MEDIUM',
                createdAt: '2025-05-11',
            },
        ]
        expect(filterAlerts(list, { status: 'ISSUED' })).toHaveLength(1)
        expect(filterAlerts(list, { priority: 'MEDIUM' })[0].id).toBe('A2')
        expect(
            filterAlerts(list, { from: '2025-05-11', to: '2025-05-11' })
        ).toHaveLength(1)
    })

    it('applies overrides for status', () => {
        const signals = [
            {
                id: 's1',
                orgUnit: 'ou1',
                enrolledAt: '2025-01-01T00:00:00Z',
                a: {
                    key: 'SIG-1',
                    stage: 'EARLY_ACTION',
                    decision: 'EARLY_ACTION',
                    notifiedAt: '2025-01-02',
                    detectedAt: '2025-01-01',
                    stageEnteredAt: '2025-01-02',
                },
            },
        ]
        const { alerts } = deriveAlerts(signals, {
            overrides: {
                'ph:s1': { id: 'ALERT-2025-0001', status: 'COMPLETE' },
            },
            seq: 1,
        })
        expect(alerts[0].status).toBe('COMPLETE')
        expect(alerts[0].id).toBe('ALERT-2025-0001')
    })

    it('statusLabel maps lifecycle terms', () => {
        expect(statusLabel('ISSUED')).toBe('Alert issued')
        expect(statusLabel('AAR')).toBe('AAR')
    })
})
