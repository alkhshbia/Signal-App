import assert from 'node:assert/strict'
import test from 'node:test'
import { metadataReadiness } from './metadata-readiness.mjs'

test('counts only explicit metadata access and required-data indicators', () => {
    assert.deepEqual(metadataReadiness({
        programs: [{ accessLevel: 'OPEN' }, { accessLevel: 'PROTECTED' }],
        trackedEntityAttributes: [{ confidential: true }, { confidential: false }],
        programStages: [{ id: 'stage1', programStageDataElements: [{ compulsory: true }, { compulsory: false }] }],
        programRules: [{ id: 'rule1' }],
    }), {
        openPrograms: 1,
        confidentialAttributes: 1,
        compulsoryStageDataElements: 1,
        programRules: 1,
        scope: 'Bundled public/metadata.json only. Indicators do not certify effective server permissions or workflow validation.',
    })
})

test('rejects incomplete synthetic metadata instead of reporting misleading zeros', () => {
    assert.throws(() => metadataReadiness({ programs: [], trackedEntityAttributes: [] }), /programStages/)
    assert.throws(() => metadataReadiness({
        programs: [], trackedEntityAttributes: [], programStages: [{ id: 'broken' }],
    }), /no data-element list/)
})


test('rejects malformed program rules rather than reporting a misleading zero', () => {
    assert.throws(() => metadataReadiness({
        programs: [], trackedEntityAttributes: [], programStages: [], programRules: {},
    }), /programRules.*array/)
})
