import { DASH_TABS, resolveDashboardTab } from './constants.js'

describe('resolveDashboardTab', () => {
    it('accepts every registered dashboard tab id', () => {
        for (const t of DASH_TABS) {
            expect(resolveDashboardTab(t.id)).toBe(t.id)
        }
    })

    it('rejects missing or unknown ids (do not silently show another panel)', () => {
        expect(resolveDashboardTab(undefined)).toBeNull()
        expect(resolveDashboardTab('')).toBeNull()
        expect(resolveDashboardTab('risk-register')).toBeNull()
        expect(resolveDashboardTab('Risk')).toBeNull()
        // Must not alias risk → operational or vice versa
        expect(resolveDashboardTab('risk')).toBe('risk')
        expect(resolveDashboardTab('operational')).toBe('operational')
        expect(resolveDashboardTab('risk')).not.toBe('operational')
    })
})
