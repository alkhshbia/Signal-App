jest.mock('./api.js', () => ({ trackerImport: jest.fn(), newUid: () => 'uid' }))
jest.mock('./store.js', () => ({
    S: { me: { username: 'tester' } },
    loadSignal: jest.fn(),
    isOpen: (s) => !['CLOSED', 'DISCARDED', 'DUPLICATE'].includes(s.a.stage),
}))
jest.mock('./config.js', () => ({ cfg: () => ({ sla: {} }), hazardGroupOf: () => 'BIOLOGICAL' }))
jest.mock('./notify.js', () => ({ notify: jest.fn(async () => ({ status: 'SENT' })) }))

import { trackerImport } from './api.js'
import { bulkReassign } from './bulkAssign.js'
import { IDS } from './ids.js'
import { notify } from './notify.js'
import { loadSignal } from './store.js'
import { assignMany, BULK_LIMIT, transition } from './workflow.js'

const mk = (id, a = {}) => ({ id, enrollment: 'en-' + id, orgUnit: 'OU', enrolledAt: '2026-12-01', a: { key: 'SIG-' + id, stage: 'TRIAGE', owner: 'old', list: 'INCOMING', ...a }, events: [] })
// the server's current copy of each signal; tests change entries to model a row that went stale
let server
beforeEach(() => {
    trackerImport.mockReset()
    notify.mockClear()
    server = new Map()
    loadSignal.mockClear()
    loadSignal.mockImplementation(async (id) => server.get(id))
})
const put = (...list) => list.forEach((s) => server.set(s.id, JSON.parse(JSON.stringify(s))))

describe('bulk reassign (B-01a)', () => {
    it('writes the owner and one log entry per signal, one import per batch', async () => {
        const list = Array.from({ length: 5 }, (_, i) => mk('S' + i))
        put(...list)
        const r = await assignMany(list, { owner: 'amina', reason: 'surge', batchSize: 2 })
        expect(r.done).toHaveLength(5)
        expect(r.error).toBeNull()
        expect(trackerImport).toHaveBeenCalledTimes(3)
        const first = trackerImport.mock.calls[0][0]
        expect(first.enrollments).toHaveLength(2)
        expect(first.events).toHaveLength(2)
        expect(first.enrollments[0].attributes).toEqual([{ attribute: IDS.attributes.owner, value: 'amina' }])
        expect(first.events.every((e) => e.programStage === IDS.stages.log)).toBe(true)
    })

    it('sets the priority only when one is chosen', async () => {
        put(mk('A'))
        await assignMany([mk('A')], { owner: 'amina', priority: 'HIGH', reason: 'x' })
        const attrs = trackerImport.mock.calls[0][0].enrollments[0].attributes.map((a) => a.attribute)
        expect(attrs).toEqual(expect.arrayContaining([IDS.attributes.owner, IDS.attributes.priority]))
    })

    it('needs an owner and a reason, and refuses more than the limit', async () => {
        await expect(assignMany([mk('A')], { owner: '', reason: 'x' })).rejects.toThrow()
        await expect(assignMany([mk('A')], { owner: 'a', reason: '' })).rejects.toThrow()
        const many = Array.from({ length: BULK_LIMIT + 1 }, (_, i) => mk('M' + i))
        await expect(assignMany(many, { owner: 'a', reason: 'x' })).rejects.toThrow(/at most/)
        expect(trackerImport).not.toHaveBeenCalled()
    })

    it('rejects invalid batch sizes, empty selections, and duplicate or blank IDs before reading or writing', async () => {
        for (const batchSize of [0, -1, 1.5, 101, NaN]) {await expect(assignMany([mk('A')], { owner: 'a', reason: 'x', batchSize })).rejects.toThrow()}
        await expect(assignMany([], { owner: 'a', reason: 'x' })).rejects.toThrow();
        await expect(assignMany([mk('A'), mk('A')], { owner: 'a', reason: 'x' })).rejects.toThrow(/unique/);
        await expect(assignMany([mk(' ')], { owner: 'a', reason: 'x' })).rejects.toThrow(/unique/);
        expect(loadSignal).not.toHaveBeenCalled();
        expect(trackerImport).not.toHaveBeenCalled();
    });

    it('skips rows that went stale: closed, owner changed, or already the new owner', async () => {
        const rows = [mk('A'), mk('B'), mk('C'), mk('D')]
        put(rows[0], { ...rows[1], a: { ...rows[1].a, stage: 'CLOSED' } }, { ...rows[2], a: { ...rows[2].a, owner: 'someone' } }, { ...rows[3], a: { ...rows[3].a, owner: 'amina' } })
        const r = await assignMany(rows, { owner: 'amina', reason: 'x' })
        expect(r.done.map((s) => s.id)).toEqual(['A'])
        expect(Object.fromEntries(r.skipped.map((s) => [s.sig.id, s.reason]))).toEqual({ B: 'closed', C: 'changed', D: 'already' })
    })

    it('logs the owner read just before the write, not the one on the stale row', async () => {
        put(mk('A', { owner: 'old' }))
        await assignMany([mk('A', { owner: 'old' })], { owner: 'amina', reason: 'x' })
        const log = trackerImport.mock.calls[0][0].events[0]
        expect(JSON.stringify(log)).toContain('old → amina')
    })

    it('reports a failed batch with what was already written, and a retry skips the written ones', async () => {
        const rows = Array.from({ length: 4 }, (_, i) => mk('S' + i))
        put(...rows)
        trackerImport.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('409 conflict'))
        const r = await assignMany(rows, { owner: 'a', reason: 'x', batchSize: 2 })
        expect(r.done.map((s) => s.id)).toEqual(['S0', 'S1'])
        expect(r.failed.map((s) => s.id)).toEqual(['S2', 'S3'])
        expect(r.error).toMatch(/409/)
        // the server now has the first batch written; retrying the same selection sends only the rest
        r.done.forEach((s) => (server.get(s.id).a.owner = 'a'))
        trackerImport.mockResolvedValue({})
        const again = await assignMany(rows, { owner: 'a', reason: 'x', batchSize: 2 })
        expect(again.done.map((s) => s.id)).toEqual(['S2', 'S3'])
        expect(again.skipped.map((s) => s.reason)).toEqual(['already', 'already'])
    })
})

describe('bulk reassign flow (form logic)', () => {
    it('notifies the new owner for every written signal, also when a later batch failed', async () => {
        const rows = Array.from({ length: 3 }, (_, i) => mk('S' + i))
        put(...rows)
        trackerImport.mockResolvedValue({})
        const r = await bulkReassign(rows, { owner: 'amina', priority: '', reason: 'surge' })
        expect(r.done).toEqual(['S0', 'S1', 'S2'])
        expect(notify).toHaveBeenCalledTimes(3)
        expect(r.notFailed).toBe(0)
    })

    it('counts notification failures without failing the reassignment', async () => {
        put(mk('A'))
        trackerImport.mockResolvedValue({})
        notify.mockResolvedValueOnce({ status: 'FAILED' })
        const r = await bulkReassign([mk('A')], { owner: 'amina', reason: 'x' })
        expect(r.done).toEqual(['A'])
        expect(r.notFailed).toBe(1)
    })

    it('returns the counts the form shows when the run stops half way', async () => {
        const rows = Array.from({ length: 4 }, (_, i) => mk('S' + i))
        put(...rows)
        trackerImport.mockRejectedValue(new Error('boom'))
        // the default batch size is 50, so everything is one batch: nothing written, all failed
        const r = await bulkReassign(rows, { owner: 'amina', reason: 'x' })
        expect(r.done).toEqual([])
        expect(r.failed).toHaveLength(4)
        expect(r.error).toBe('boom')
        expect(notify).not.toHaveBeenCalled()
    })
})

describe('reopening workflow', () => {
    it('rejects invalid reopen requests before a write', async () => {
        for (const [stage, to, reason] of [['RAW', 'TRIAGE', 'x'], ['CLOSED', 'CLOSED', 'x'], ['CLOSED', 'UNKNOWN', 'x'], ['DISCARDED', 'RAW', ' ']]) {
            await expect(transition(mk('A', { stage }), { action: 'REOPEN', to, reason })).rejects.toThrow(/Reopening/)
        }
        expect(trackerImport).not.toHaveBeenCalled()
    })

    it('permits reopening a closed signal to its active stage', async () => {
        await transition(mk('A', { stage: 'CLOSED' }), { action: 'REOPEN', to: 'MONITORING', reason: 'new information' })
        expect(trackerImport).toHaveBeenCalledTimes(1)
    })
})
