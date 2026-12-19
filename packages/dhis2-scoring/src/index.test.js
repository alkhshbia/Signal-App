import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
    computeBasic,
    computeQira,
    compute717,
    daysBetween,
    riskAtLeast,
    median,
} from './index.js'

const localDateInput = (v) => {
    if (!v) {return new Date().toISOString().slice(0, 10)}
    if (v instanceof Date) {return v.toISOString().slice(0, 10)}
    const s = String(v)
    return s.slice(0, 10)
}

describe('dhis2-scoring', () => {
    it('computeBasic maps answer patterns to risk', () => {
        assert.equal(
            computeBasic({
                severity: 'HIGH',
                spread: 'HIGH',
                countermeasures: 'NO',
            }).risk,
            'VERY_HIGH'
        )
        assert.equal(
            computeBasic({
                severity: 'LOW',
                spread: 'LOW',
                countermeasures: 'YES',
            }).risk,
            'LOW'
        )
    })

    it('riskAtLeast uses ordered list', () => {
        const order = ['LOW', 'MODERATE', 'HIGH', 'VERY_HIGH']
        assert.equal(riskAtLeast('HIGH', 'MODERATE', order), true)
        assert.equal(riskAtLeast('LOW', 'HIGH', order), false)
    })

    it('daysBetween counts calendar days', () => {
        assert.equal(
            daysBetween('2024-01-01', '2024-01-08', localDateInput),
            7
        )
    })

    it('compute717 marks met detection within 7 days', () => {
        const r = compute717(
            {
                a: {
                    onset: '2024-01-01',
                    detectedAt: '2024-01-05',
                    notifiedAt: '2024-01-05',
                },
            },
            {},
            { sla: { detectionD: 7, notificationH: 24, responseD: 7 }, localDateInput }
        )
        assert.equal(r.detection_.status, 'met')
        assert.equal(r.detection_.days, 4)
    })

    it('median ignores nulls', () => {
        assert.equal(median([null, 1, 3, 2]), 2)
    })

    it('computeQira evaluates scoring rules', () => {
        const cfg = {
            domains: [
                {
                    code: 'D1',
                    questions: [{ code: 'Q1' }],
                },
            ],
            scoring: [{ if: 'Q1', risk: 'HIGH' }],
            actionTypes: { HIGH: ['INVESTIGATION'] },
            actions: { HIGH: ['Act'] },
        }
        const out = computeQira({ Q1: 'YES' }, cfg)
        assert.equal(out.risk, 'HIGH')
        assert.deepEqual(out.drivers, ['D1'])
    })
})
