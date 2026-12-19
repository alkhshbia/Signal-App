jest.mock('./api.js', () => ({ trackerImport: jest.fn(), newUid: () => 'uid' }))
jest.mock('./store.js', () => ({ S: { me: { username: 'tester' } }, loadSignal: jest.fn() }))
jest.mock('./config.js', () => ({ cfg: () => ({ sla: {} }), hazardGroupOf: () => 'BIOLOGICAL' }))

import { trackerImport } from './api.js'
import { IDS } from './ids.js'
import { fillListField, listFieldChanges } from './workflow.js'

const mk = (id, a) => ({ id, enrollment: 'en-' + id, orgUnit: 'OU', enrolledAt: '2026-12-01', a: { key: 'SIG-' + id, ...a }, events: [] })

describe('list field fill (G-13)', () => {
    beforeEach(() => trackerImport.mockReset())

    it('only picks signals whose stored list differs from the computed one', () => {
        const done = mk('A', { stage: 'TRIAGE', list: 'INCOMING' })
        const stale = mk('B', { stage: 'CLOSED', verifiedAt: '2026-12-02', list: 'INCOMING' })
        const empty = mk('C', { stage: 'RAW' })
        expect(listFieldChanges([done, stale, empty]).map((s) => s.id)).toEqual(['B', 'C'])
    })

    it('writes in batches, one import per batch, with the list attribute set', async () => {
        const all = Array.from({ length: 5 }, (_, i) => mk('S' + i, { stage: 'RAW' }))
        const progress = []
        const r = await fillListField(all, { batchSize: 2, onProgress: (d, n) => progress.push([d, n]) })
        expect(trackerImport).toHaveBeenCalledTimes(3)
        expect(progress).toEqual([[2, 5], [4, 5], [5, 5]])
        expect(r).toEqual({ written: 5, total: 5 })
        const en = trackerImport.mock.calls[0][0].enrollments[0]
        expect(en.attributes).toEqual(expect.arrayContaining([{ attribute: IDS.attributes.list, value: 'INCOMING' }]))
    })

    it('stops at a failed batch, leaving earlier batches written', async () => {
        trackerImport.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('409'))
        const all = Array.from({ length: 4 }, (_, i) => mk('S' + i, { stage: 'RAW' }))
        await expect(fillListField(all, { batchSize: 2 })).rejects.toThrow('409')
        expect(trackerImport).toHaveBeenCalledTimes(2)
    })
})
