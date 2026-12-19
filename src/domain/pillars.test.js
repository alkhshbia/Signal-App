import { characterizeRisk, pillarsComplete } from './pillars.js'

describe('characterizeRisk', () => {
    it('takes the max pillar', () => {
        expect(
            characterizeRisk({
                hazard: 'LOW',
                exposure: 'HIGH',
                context: 'MODERATE',
            })
        ).toBe('HIGH')
        expect(pillarsComplete({ hazard: 'LOW' })).toBe(false)
        expect(
            pillarsComplete({
                hazard: 'LOW',
                exposure: 'LOW',
                context: 'LOW',
            })
        ).toBe(true)
    })
})
