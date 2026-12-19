import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { computeQira, parseRule, validateQiraRules } from './index.js'

const qira = {
    domains: [
        { code: 'E', questions: [{ code: 'Q1' }] },
        { code: 'S', questions: [{ code: 'Q2' }] },
        { code: 'P', questions: [{ code: 'S31' }, { code: 'S32' }] },
        { code: 'C', questions: [{ code: 'C41' }, { code: 'C42', inverse: true }] },
    ],
    scoring: [
        { if: 'Q1 && Q2 && SPREAD && CAP', risk: 'VERY_HIGH' },
        { if: 'Q1 && Q2 && SPREAD', risk: 'HIGH' },
        { if: 'Q1 && (Q2 || SPREAD) && CAP', risk: 'HIGH' },
        { if: 'Q1 && (Q2 || SPREAD)', risk: 'MODERATE' },
        { if: 'SPREAD && CAP', risk: 'MODERATE' },
        { if: 'true', risk: 'LOW' },
    ],
}

describe('QIRA rule language (R-05)', () => {
    it('keeps the fixture results', () => {
        const all = { Q1: 'YES', Q2: 'YES', S31: 'YES', C41: 'YES', C42: 'YES' }
        assert.equal(computeQira(all, qira).risk, 'VERY_HIGH')
        assert.equal(computeQira({ Q1: 'YES', Q2: 'YES', S31: 'YES', C41: 'NO', C42: 'YES' }, qira).risk, 'HIGH')
        assert.equal(computeQira({ Q1: 'YES', Q2: 'NO', S31: 'NO', S32: 'NO', C41: 'NO', C42: 'YES' }, qira).risk, 'LOW')
        assert.equal(computeQira({ Q1: 'NO', S31: 'YES', C41: 'YES', C42: 'YES' }, qira).risk, 'MODERATE')
    })

    it('rejects code and unknown tokens', () => {
        const allowed = new Set(['Q1'])
        for (const bad of [
            'Q1 && alert(1)',
            'constructor',
            'Q1; fetch("x")',
            'Q1 + 1',
            '`x`',
            'Q1 &&',
            '(Q1',
            'Q1 Q1',
            '',
        ]) {
            assert.throws(() => parseRule(bad, allowed), /Invalid scoring rule/, bad)
        }
    })

    it('validateQiraRules lists the bad rule by index', () => {
        const bad = { ...qira, scoring: [...qira.scoring, { if: 'process.exit()', risk: 'LOW' }] }
        const problems = validateQiraRules(bad)
        assert.equal(problems.length, 1)
        assert.equal(problems[0].index, 6)
        assert.deepEqual(validateQiraRules(qira), [])
    })

    it('never executes a stored rule containing other tokens', () => {
        globalThis.__pwned = false
        const evil = { ...qira, scoring: [{ if: 'globalThis.__pwned=true', risk: 'HIGH' }] }
        assert.throws(() => computeQira({}, evil))
        assert.equal(globalThis.__pwned, false)
    })
})
