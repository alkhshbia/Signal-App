import { isTestSurveillanceRecord } from './testRecords.js'

describe('test surveillance records', () => {
    it('recognizes the dummy marker and leaves ordinary titles alone', () => {
        expect(
            isTestSurveillanceRecord(
                '[DUMMY / NOT REAL] TEST 1 - Cluster de diarrhée'
            )
        ).toBe(true)
        expect(
            isTestSurveillanceRecord({
                a: { title: 'Cluster of diarrhoea in Juban' },
            })
        ).toBe(false)
    })
})
