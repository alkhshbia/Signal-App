jest.mock('./api.js', () => {
    let n = 0
    return { trackerImport: jest.fn(), newUid: () => 'uid' + ++n }
})
jest.mock('./store.js', () => ({
    S: { me: { username: 'tester' } },
    loadSignal: jest.fn(async (id) => ({ id })),
}))
jest.mock('./config.js', () => ({ cfg: () => ({ sla: {} }), hazardGroupOf: () => 'BIOLOGICAL' }))
jest.mock('./recovery.js', () => ({ recordDeletionRecovery: jest.fn(async ({ signalId, eventId }) => ({ id: `${signalId}:${eventId}` })) }))

import { trackerImport } from './api.js'
import { IDS } from './ids.js'
import { recordDeletionRecovery } from './recovery.js'
import { deleteEvent, linkSignals, logPart, newEventPart, transition } from './workflow.js'

const mk = (id, extra = {}) => ({ id, enrollment: 'en-' + id, orgUnit: 'OU', enrolledAt: '2026-12-01', a: { key: 'SIG-' + id, stage: 'TRIAGE', ...extra }, events: [] })

describe('one action, one import (R-07)', () => {
    beforeEach(() => trackerImport.mockReset())

    it('linking sends the relationship and the log in one import', async () => {
        await linkSignals(mk('A'), mk('B'), 'relatedTo')
        expect(trackerImport).toHaveBeenCalledTimes(1)
        const p = trackerImport.mock.calls[0][0]
        expect(p.relationships).toHaveLength(1)
        expect(p.events).toHaveLength(1)
        expect(p.events[0].programStage).toBe(IDS.stages.log)
    })

    it('a signal cannot be linked to itself', async () => {
        const a = mk('A')
        await expect(linkSignals(a, a)).rejects.toThrow(/itself/)
        expect(trackerImport).not.toHaveBeenCalled()
    })

    it('marking a duplicate updates both signals and links them in one import', async () => {
        const dup = mk('D')
        const orig = mk('O', { sourceCount: '1' })
        await transition(dup, {
            to: 'DUPLICATE',
            stageEvent: { stage: 'triage', values: { triageDiscard: 'DUPLICATE' } },
            attrs: { duplicateOf: 'SIG-O' },
            action: 'TRIAGE_DUPLICATE',
            relationships: [{ relationship: 'r' }],
            others: [{ sig: orig, attrs: { sourceCount: 2 }, events: [newEventPart(orig, 'sourceReport', { srcFromSignal: 'SIG-D' }), logPart(orig, 'DUPLICATE_MERGED', 'SIG-D')] }],
        })
        expect(trackerImport).toHaveBeenCalledTimes(1)
        const p = trackerImport.mock.calls[0][0]
        expect(p.enrollments.map((e) => e.enrollment)).toEqual(['en-D', 'en-O'])
        expect(p.events.map((e) => e.enrollment)).toEqual(['en-D', 'en-D', 'en-O', 'en-O'])
        expect(p.relationships).toHaveLength(1)
    })

    it('only the attributes that change are sent', async () => {
        await transition(mk('A', { title: 'x', owner: 'u', list: 'INCOMING' }), { to: 'TRIAGE', attrs: { priority: 'HIGH' }, action: 'UPDATE' })
        const attrs = trackerImport.mock.calls[0][0].enrollments[0].attributes
        expect(attrs).toEqual([{ attribute: IDS.attributes.priority, value: 'HIGH' }])
    })

    it('a stage change rewrites the list field in the same import (G-13)', async () => {
        await transition(mk('A', { list: 'INCOMING' }), { to: 'VERIFICATION', action: 'UPDATE' })
        expect(trackerImport).toHaveBeenCalledTimes(1)
        const attrs = trackerImport.mock.calls[0][0].enrollments[0].attributes
        expect(attrs).toEqual(expect.arrayContaining([{ attribute: IDS.attributes.list, value: 'AWAITING' }]))
    })

    it('a failed delete removes the log entry it wrote, leaving no half-done change', async () => {
        trackerImport
            .mockResolvedValueOnce({}) // log
            .mockRejectedValueOnce(new Error('409')) // delete
            .mockResolvedValueOnce({}) // compensation
        await expect(deleteEvent(mk('A'), { event: 'EV1' }, 'BOTTLENECK_DELETE', 'why')).rejects.toThrow('409')
        const [logCall, delCall, undoCall] = trackerImport.mock.calls
        const logId = logCall[0].events[0].event
        expect(delCall[0].events[0].event).toBe('EV1')
        expect(undoCall[0].events[0].event).toBe(logId)
        expect(undoCall[1]).toEqual({ strategy: 'DELETE' })
    })

    it('surfaces and records manual recovery when log compensation also fails', async () => {
        trackerImport
            .mockResolvedValueOnce({}) // log
            .mockRejectedValueOnce(new Error('409')) // delete
            .mockRejectedValueOnce(new Error('503')) // compensation
        const error = await deleteEvent(mk('A'), { event: 'EV1' }, 'BOTTLENECK_DELETE', 'why').catch((e) => e)
        expect(error).toMatchObject({ recovery: { status: 'MANUAL_RECOVERY_REQUIRED', markerId: 'A:EV1' } })
        expect(recordDeletionRecovery).toHaveBeenCalledWith(expect.objectContaining({
            signalId: 'A',
            eventId: 'EV1',
            deleteError: expect.any(Error),
            compensationError: expect.any(Error),
        }))
    })
})
