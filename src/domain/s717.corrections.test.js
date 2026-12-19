import { milestoneCorrection, milestoneCorrectionLog, validateMilestones } from './s717.js'

describe('milestone corrections', () => {
    it('preserves old and new values in a linked correction log', () => {
        const correction = milestoneCorrection(
            { msDetectionNarr: 'Updated basis', notifDistrict: '2026-12-19' },
            { msDetectionNarr: 'Initial basis', notifDistrict: '' },
            'Corrected after administrator review'
        )
        expect(correction).toEqual({
            reason: 'Corrected after administrator review',
            changes: [
                { field: 'msDetectionNarr', oldValue: 'Initial basis', newValue: 'Updated basis' },
                { field: 'notifDistrict', oldValue: '', newValue: '2026-12-19' },
            ],
        })
        expect(milestoneCorrectionLog(correction)).toContain('MILESTONE_CORRECTION')
        expect(milestoneCorrectionLog(correction)).toContain('Initial basis')
        expect(milestoneCorrectionLog(correction)).toContain('Updated basis')
    })

    it('requires a reason only when a saved value changes', () => {
        expect(milestoneCorrection({ value: 'same' }, { value: 'same' }, '')).toBeNull()
        expect(() => milestoneCorrection({ value: 'new' }, { value: 'old' }, ' ')).toThrow(/reason/)
    })

    it('rejects prohibited milestone chronology', () => {
        expect(validateMilestones({ emergence: '2026-12-20', detection: '2026-12-19', notification: '2026-12-21' })).toEqual(
            expect.arrayContaining(['chronology:detectionBeforeemergence'])
        )
        expect(validateMilestones({ emergence: '2026-12-18', detection: '2026-12-19', notification: '2026-12-20' })).not.toEqual(
            expect.arrayContaining(['chronology:detectionBeforeemergence', 'chronology:notificationBeforedetection'])
        )
    })
})
