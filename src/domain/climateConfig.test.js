import { defaultConfig, validateConfig } from './config.js'

describe('Climate configuration', () => {
    it('has no country or provider assumption in defaults', () => {
        const climate = defaultConfig().climate
        expect(defaultConfig().countryCode).toBe('')
        expect(climate.enabled).toBe(false)
        expect(climate.approvedRouteId).toBe('')
        expect(climate.earthEngineProjectRef).toBe('')
    })

    it('rejects unsafe route/project references and invalid policy values', () => {
        const errors = validateConfig({
            ...defaultConfig(),
            climate: {
                ...defaultConfig().climate,
                approvedRouteId: 'route id',
                earthEngineProjectRef: 'project/secret',
                sourcePolicy: 'direct-browser',
                alertEligibilityPolicy: 'automatic',
            },
        })
        expect(errors.join(' ')).toMatch(/route ID|project reference|source policy|Alert eligibility policy/)
    })
})
