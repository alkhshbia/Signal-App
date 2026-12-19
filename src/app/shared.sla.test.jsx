import { slaClockLabel } from './shared.jsx'

describe('slaClockLabel', () => {
    it('never returns the bare status token ok/warn', () => {
        expect(
            slaClockLabel({ status: 'ok', remainingH: 47 })
        ).not.toMatch(/^(ok|warn)$/i)
        expect(slaClockLabel({ status: 'ok', remainingH: 47 })).toMatch(/\d/)
        expect(
            slaClockLabel({ status: 'overdue', remainingH: -12 })
        ).toMatch(/Overdue/i)
    })

    it('returns empty for none without inventing ok', () => {
        expect(slaClockLabel({ status: 'none' })).toBe('')
        expect(slaClockLabel({ status: 'ok', remainingH: NaN })).toBe('')
    })
})
