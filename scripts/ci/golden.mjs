import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { chainHome, reportMethod, isEventRecord } from '../../src/domain/workflowChain.js'
import { compute717 } from '../../packages/dhis2-scoring/src/index.js'
import { rowsToCsv, parseCsv } from '../../packages/dhis2-report/src/csv.js'

test('one synthetic report retains its identity across queue transitions', () => {
    const record = { id: 'Synthetic01', a: { method: 'IBS' } }
    for (const [stage, path, event] of [
        ['RAW', '/incoming', false],
        ['TRIAGE', '/incoming', false],
        ['VERIFICATION', '/queues', false],
        ['RISK_ASSESSMENT', '/events', true],
        ['EARLY_ACTION', '/events', true],
        ['MONITORING', '/events', true],
        ['CLOSED', '/events', true],
        ['DUPLICATE', '/incoming', false],
        ['DISCARDED', '/incoming', false],
    ]) {
        record.a.stage = stage
        assert.equal(chainHome(record).to, path, stage)
        assert.equal(isEventRecord(record), event, stage)
        assert.equal(reportMethod(record), 'IBS')
        assert.equal(record.id, 'Synthetic01')
    }
    assert.equal(reportMethod({}), 'EBS')
})

test('historical detection is excluded from the current 7-1-7 result', () => {
    for (const [historical, status] of [['true', 'historical'], ['false', 'met']]) {
        const a = { historical, onset: '2024-01-01', detectedAt: '2024-01-05', notifiedAt: '2024-01-05' }
        const result = compute717({ a }, {}, {
            today: '2024-01-06',
            localDateInput: value => value.slice(0, 10),
        })
        assert.deepEqual(result.detection_, { days: 4, target: 7, status })
    }
})

test('multilingual export preserves codes and escaped labels', () => {
    const rows = [['code', 'en', 'fr', 'ar'], ['HIGH', 'High, risk', 'Élevé', 'مرتفع']]
    assert.deepEqual(parseCsv(rowsToCsv(rows)), rows)
})

test('existing entry points retain their redirect targets', () => {
    const source = readFileSync('src/App.jsx', 'utf8').replace(/\s+/g, ' ')
    for (const path of ['raw', 'triage', 'triage-ibs', 'ihr']) {
        const to = path === 'ihr' ? '/events' : '/incoming'
        assert.ok(source.includes(`path="${path}" element={<Navigate to="${to}" replace`), path)
    }
})
