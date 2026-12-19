jest.mock('./api.js', () => ({ get: jest.fn(), findById: jest.fn(), rawRequest: jest.fn() }))

import { findById, get } from './api.js'
import { seedRules } from './ibs.js'

describe('seedRules without a data set (generic install)', () => {
    it('creates nothing and asks the server nothing when no data set is set', async () => {
        expect(await seedRules('')).toEqual([])
        expect(await seedRules(undefined)).toEqual([])
        expect(findById).not.toHaveBeenCalled()
        expect(get).not.toHaveBeenCalled()
    })
})
