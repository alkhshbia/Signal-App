const mockStore = new Map()
jest.mock('./api.js', () => ({
    dsGet: jest.fn(async (k, fb) => (mockStore.has(k) ? JSON.parse(JSON.stringify(mockStore.get(k))) : fb)),
    dsSet: jest.fn(async (k, v) => {
        mockStore.set(k, JSON.parse(JSON.stringify(v)))
    }),
    withDataStoreLock: jest.fn(async (name, fn) => ({ ran: true, value: await fn() })),
}))

import { loadConfig, saveConfig, cfg, defaultConfig, effectiveQira, qiraProblems } from './config.js'
import { computeQira } from './risk.js'

describe('saveConfig version check (R-06)', () => {
    beforeEach(() => mockStore.clear())

    it('two admins editing the same version: the second save is refused, nothing is overwritten', async () => {
        mockStore.set('config', { rev: 1, countryCode: 'YE', updatedAt: 'a', updatedBy: 'x' })
        await loadConfig()
        const draftA = JSON.parse(JSON.stringify(cfg()))
        const draftB = JSON.parse(JSON.stringify(cfg()))
        draftA.countryCode = 'AA'
        draftB.countryCode = 'BB'
        await saveConfig(draftA, 'alice')
        await expect(saveConfig(draftB, 'bob')).rejects.toThrow(/changed by alice/)
        expect(mockStore.get('config').countryCode).toBe('AA')
        expect(mockStore.get('config').rev).toBe(2)
        expect(mockStore.get('config-history')[0].countryCode).toBe('YE')
    })

    it('refuses an invalid configuration before writing', async () => {
        await loadConfig()
        const draft = JSON.parse(JSON.stringify(cfg()))
        draft.timeZone = 'Not/AZone'
        await expect(saveConfig(draft, 'alice')).rejects.toThrow(/time zone/)
        expect(mockStore.has('config')).toBe(false)
    })

    it('saves a config without a counter (pre-2.2.0) using its save time', async () => {
        mockStore.set('config', { countryCode: 'YE', updatedAt: 'old' })
        await loadConfig()
        const draft = JSON.parse(JSON.stringify(cfg()))
        await saveConfig(draft, 'alice')
        expect(mockStore.get('config').rev).toBe(1)
    })

    it('a stored QIRA rule the parser refuses: scoring uses the defaults, the stored rules survive other saves', async () => {
        const qira = JSON.parse(JSON.stringify(defaultConfig().risk.qira))
        qira.scoring = [{ if: 'alert(1)', risk: 'HIGH' }]
        mockStore.set('config', { rev: 3, risk: { qira } })
        await loadConfig()
        expect(qiraProblems()).toHaveLength(1)
        expect(cfg().risk.qira.scoring).toEqual(qira.scoring)
        expect(effectiveQira().scoring).toEqual(defaultConfig().risk.qira.scoring)
        expect(() => computeQira({})).not.toThrow()

        // An unrelated save (e.g. the IBS scan timestamp) keeps the stored rules untouched.
        const draft = JSON.parse(JSON.stringify(cfg()))
        draft.lastScan = { at: 'now', result: {} }
        await saveConfig(draft, 'manager')
        expect(mockStore.get('config').risk.qira.scoring).toEqual(qira.scoring)
        expect(mockStore.get('config')._qiraProblems).toBeUndefined()

        // Editing the rules into another invalid rule is still refused.
        await loadConfig()
        const edited = JSON.parse(JSON.stringify(cfg()))
        edited.risk.qira.scoring = [{ if: 'fetch(x)', risk: 'LOW' }]
        await expect(saveConfig(edited, 'admin')).rejects.toThrow(/QIRA rule 1/)
    })
})
