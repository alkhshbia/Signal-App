jest.mock('./api.js', () => ({
    dsGet: jest.fn(),
    dsSet: jest.fn(),
}))

import { dsGet, dsSet } from './api.js'
import { loadDeletionRecovery, recordDeletionRecovery } from './recovery.js'

describe('deletion recovery markers', () => {
    beforeEach(() => {
        dsGet.mockReset()
        dsSet.mockReset()
    })

    it('persists a safe marker and removes raw error detail', async () => {
        dsGet.mockResolvedValue([])
        const marker = await recordDeletionRecovery({
            signalId: 'sig-1',
            signalKey: 'SIG-XX-1',
            eventId: 'event-1',
            logEventId: 'log-1',
            deleteError: new Error('provider secret token=abc'),
            compensationError: new Error('tracker timeout'),
        })
        expect(marker).toMatchObject({
            id: 'sig-1:event-1',
            status: 'OPEN',
            signalId: 'sig-1',
            eventId: 'event-1',
            logEventId: 'log-1',
        })
        expect(dsSet).toHaveBeenCalledWith('workflow-deletion-recovery', [marker])
        expect(JSON.stringify(marker)).not.toContain('abc')
        expect(marker.deleteError).toContain('token=[redacted]')
    })

    it('returns only open markers for the requested signal', async () => {
        dsGet.mockResolvedValue([
            { id: 'open', signalId: 'sig-1', status: 'OPEN' },
            { id: 'closed', signalId: 'sig-1', status: 'RESOLVED' },
            { id: 'other', signalId: 'sig-2', status: 'OPEN' },
        ])
        await expect(loadDeletionRecovery('sig-1')).resolves.toEqual([{ id: 'open', signalId: 'sig-1', status: 'OPEN' }])
    })
})
