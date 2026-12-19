let mockCfg = {}
jest.mock('./config.js', () => ({ cfg: () => mockCfg }))
jest.mock('./api.js', () => ({
    get: jest.fn(async () => ({ routes: [{ id: 'r1', code: 'sig-ai' }] })),
    rawRequest: jest.fn(),
}))

import { aiAvailable, aiCfg, aiExternalProvider } from './ai.js'

describe('AI provider defaults (App Hub review)', () => {
    it('selects no provider and stays off by default', async () => {
        mockCfg = {}
        expect(aiCfg().provider).toBe('')
        expect(aiCfg().enabled).toBe(false)
        expect(await aiAvailable()).toBe(false)
        expect(aiExternalProvider()).toBe('')
    })

    it('is not available when turned on without a provider', async () => {
        mockCfg = { ai: { enabled: true } }
        expect(await aiAvailable()).toBe(false)
    })

    it('flags hosted providers but not local servers', () => {
        mockCfg = { ai: { enabled: true, provider: 'openai' } }
        expect(aiExternalProvider()).toBe('OpenAI')
        mockCfg = { ai: { enabled: true, provider: 'ollama' } }
        expect(aiExternalProvider()).toBe('')
        mockCfg = { ai: { enabled: false, provider: 'openai' } }
        expect(aiExternalProvider()).toBe('')
    })
})
