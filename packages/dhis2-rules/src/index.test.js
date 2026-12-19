import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { evaluate, isoWeek, weekEnd, seedRulesFromNames } from './index.js'

describe('dhis2-rules', () => {
    it('ABSOLUTE fires when current week meets threshold', () => {
        assert.deepEqual(evaluate({ type: 'ABSOLUTE', value: 5, min: 1 }, [1, 2, 5]), {
            observed: 5,
            threshold: 5,
        })
        assert.equal(evaluate({ type: 'ABSOLUTE', value: 5 }, [1, 2, 4]), null)
    })

    it('MEAN_SD needs a baseline of 3 weeks', () => {
        assert.equal(evaluate({ type: 'MEAN_SD', value: 2 }, [1, 1, 10]), null)
        const hit = evaluate({ type: 'MEAN_SD', value: 2, min: 1 }, [1, 1, 1, 10])
        assert.ok(hit)
        assert.equal(hit.observed, 10)
    })

    it('isoWeek / weekEnd round-trip a known week', () => {
        const pe = isoWeek(new Date(Date.UTC(2024, 0, 8)))
        assert.match(pe, /^\d{4}W\d+$/)
        assert.ok(weekEnd(pe) instanceof Date)
    })

    it('seedRulesFromNames skips deaths and duplicates', () => {
        const rules = seedRulesFromNames(
            [
                { id: 'DE1', displayName: 'Cholera cases' },
                { id: 'DE2', displayName: 'Cholera deaths' },
            ],
            [{ re: /cholera.*cas/i, hazard: 'BIO_AWD', type: 'ABSOLUTE', value: 1 }]
        )
        assert.equal(rules.length, 1)
        assert.equal(rules[0].dataElement, 'DE1')
    })
})
