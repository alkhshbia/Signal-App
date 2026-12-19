jest.mock('./api.js', () => ({ get: jest.fn() }))

import { get } from './api.js'
import { PROGRAM_PROBE_STATUS as STATUS } from './programProbe.js'
import { loadSession, S } from './store.js'

describe('loadSession program probes', () => {
    beforeEach(() => {
        get.mockReset()
        get.mockImplementation(async (path) => {
            if (path.startsWith('/me?')) {
                return { id: 'user1234567', authorities: [], userGroups: [] }
            }
            if (path.includes('mmrtjwGq9pg')) {
                throw Object.assign(new Error('forbidden'), { status: 403 })
            }
            return { programs: [{ id: 'KYk3OLY4a7r' }] }
        })
    })

    it('keeps program probes independent when one request is denied', async () => {
        await loadSession()
        expect(S.programProbes).toEqual({
            signal: { status: STATUS.DENIED, id: 'mmrtjwGq9pg', message: 'forbidden' },
            cases: { status: STATUS.INSTALLED, id: 'KYk3OLY4a7r' },
        })
        expect(S.programInstalled).toBe(false)
        expect(get.mock.calls.filter(([path]) => path.startsWith('/programs?'))).toHaveLength(2)
    })
})
