jest.mock('./api.js', () => ({ get: jest.fn(), exists: jest.fn() }))
jest.mock('./config.js', () => ({
    ...jest.requireActual('./config.js'),
    cfg: jest.fn(() => ({ dup: { level: 2, days: 7, text: true } })),
}))

import { get } from './api.js'
import { IDS } from './ids.js'
import {
    S,
    candidatePool,
    ensureSignals,
    findDuplicates,
    findDuplicatesAsync,
    loadCandidatePool,
    loadSignals,
    lookupSignalByKey,
    lookupSignalsById,
} from './store.js'

const A = IDS.attributes
const te = (id, attrs) => ({
    trackedEntity: id,
    orgUnit: 'OU123456789',
    attributes: Object.entries(attrs).map(([k, value]) => ({ attribute: A[k], value })),
    enrollments: [{ enrollment: 'E' + id, program: IDS.program, orgUnit: 'OU123456789', enrolledAt: '2026-12-10T08:00:00.000', status: 'ACTIVE' }],
})
const page = (rows, total = rows.length) => ({ trackedEntities: rows, pager: { page: 1, pageCount: 1, total } })
const filters = (u) => new URL('http://x' + u).searchParams.getAll('filter')

describe('server-side loading beyond lists (G-13)', () => {
    beforeEach(() => {
        get.mockReset()
        S.me = { organisationUnits: [{ id: 'OU123456789' }] }
        S.superuser = false
        S.programInstalled = true
        S.signals = []
        S.signalsLoaded = false
        S.signalsPagination = { complete: true, pages: 0, reason: null }
        S.ous = new Map()
    })

    it('reads duplicate candidates with one EQ filter on the hazard group, no OR or null', async () => {
        get.mockResolvedValue(page([te('TE000000001', { hazardGroup: 'BIOLOGICAL', hazard: 'BIO_CHOLERA', stage: 'RAW' })]))
        const { pool, complete } = await loadCandidatePool({ hazard: 'BIO_CHOLERA' })
        expect(complete).toBe(true)
        expect(pool.map((s) => s.id)).toEqual(['TE000000001'])
        const u = get.mock.calls[0][0]
        expect(filters(u)).toEqual([`${A.hazardGroup}:eq:BIOLOGICAL`])
        expect(u).toMatch(/ouMode=ACCESSIBLE/)
        expect(u).not.toMatch(/:(null|!null|in):/)
    })

    it('finds a duplicate without loading every signal', async () => {
        get.mockResolvedValue(page([te('TE000000001', { hazardGroup: 'BIOLOGICAL', hazard: 'BIO_CHOLERA', stage: 'RAW', title: 'Cholera cluster Aden', onset: '2026-12-09' })]))
        const found = await findDuplicatesAsync({ hazard: 'BIO_CHOLERA', orgUnit: 'OU123456789', onset: '2026-12-10', title: 'Cholera cluster Aden' })
        expect(found.map((f) => f.s.id)).toEqual(['TE000000001'])
        expect(get).toHaveBeenCalledTimes(1)
    })

    it('uses the loaded set when it is complete, with no request', async () => {
        S.signalsLoaded = true
        S.signals = [{ id: 'X' }]
        expect(await candidatePool({ hazard: 'BIO_CHOLERA' })).toBe(S.signals)
        expect(get).not.toHaveBeenCalled()
    })

    it('loads every signal when the candidate read is cut short', async () => {
        get.mockImplementation(async (u) => {
            const p = Number(new URL('http://x' + u).searchParams.get('page'))
            return { trackedEntities: Array.from({ length: 500 }, (_, i) => te(`TE${p}${String(i).padStart(7, '0')}`, { hazardGroup: 'BIOLOGICAL', stage: 'CLOSED' })), pager: { page: p, pageCount: 11, total: 5500 } }
        })
        const pool = await candidatePool({ hazard: 'BIO_CHOLERA' })
        expect(S.signalsLoaded).toBe(true)
        expect(pool).toBe(S.signals)
        expect(get.mock.calls[0][0]).toMatch(/order=enrolledAt%3Adesc/)
    })

    it('tries the full load when the server read fails, and does not throw when that fails too', async () => {
        get.mockRejectedValue(new Error('boom'))
        const pool = await candidatePool({ hazard: 'BIO_CHOLERA' })
        expect(pool).toEqual([])
        expect(S.signalsLoaded).toBe(true)
    })

    it('looks a signal up by key with one query, and not at all when the set is complete', async () => {
        get.mockResolvedValue(page([te('TE000000002', { key: 'SIG-2026-0002' })]))
        const s = await lookupSignalByKey(' SIG-2026-0002 ')
        expect(s.id).toBe('TE000000002')
        expect(filters(get.mock.calls[0][0])).toEqual([`${A.key}:eq:SIG-2026-0002`])
        get.mockReset()
        S.signalsLoaded = true
        expect(await lookupSignalByKey('SIG-9')).toBeNull()
        expect(get).not.toHaveBeenCalled()
    })

    it('loads every signal to find a key when the query fails', async () => {
        get.mockImplementation(async (u) => {
            if (u.includes('filter=')) {throw new Error('400')}
            return page([te('TE000000009', { key: 'SIG-9' })])
        })
        const s = await lookupSignalByKey('SIG-9')
        expect(s.id).toBe('TE000000009')
    })

    it('reads linked signals one by one and keeps going when one fails', async () => {
        get.mockImplementation(async (u) => {
            if (u.includes('TE000000003')) {throw new Error('403')}
            return te('TE000000004', { key: 'SIG-4' })
        })
        const m = await lookupSignalsById(['TE000000003', 'TE000000004'])
        expect([...m.keys()]).toEqual(['TE000000004'])
    })

    it('loads the full set once for concurrent callers and flags it loaded', async () => {
        get.mockResolvedValue(page([te('TE000000005', { stage: 'RAW' })]))
        expect(S.signalsLoaded).toBe(false)
        const [a, b] = await Promise.all([ensureSignals(), ensureSignals()])
        expect(a).toBe(b)
        expect(get).toHaveBeenCalledTimes(1)
        expect(S.signalsLoaded).toBe(true)
        await ensureSignals()
        expect(get).toHaveBeenCalledTimes(1)
        await ensureSignals({ force: true })
        expect(get).toHaveBeenCalledTimes(2)
    })

    it('flags the set loaded even when the read fails', async () => {
        get.mockRejectedValue(new Error('down'))
        await loadSignals()
        expect(S.signalsLoaded).toBe(true)
        expect(S.signals).toEqual([])
    })

    it('flags possible duplicates the same as comparing every pair', async () => {
        const mk = (id, hazard, stage, ou, title) => ({ id, orgUnit: ou, enrolledAt: '2026-12-10', a: { hazard, stage, title, onset: '2026-12-10', method: 'EBS' } })
        const pool = [
            mk('A', 'BIO_CHOLERA', 'RAW', 'OU123456789', 'Cholera cluster in Aden district'),
            mk('B', 'BIO_CHOLERA', 'TRIAGE', 'OU123456789', 'Cholera cluster in Aden district'),
            mk('C', 'NAT_FLOOD', 'RAW', 'OU123456789', 'Flood'),
        ]
        const expected = pool.filter((s) => findDuplicates({ id: s.id, hazard: s.a.hazard, orgUnit: s.orgUnit, onset: s.a.onset, title: s.a.title, method: 'EBS' }, pool).length).map((s) => s.id)
        expect(expected).toEqual(['A', 'B'])
        get.mockResolvedValue(page(pool.map((s) => te('TE' + s.id.repeat(10), { hazard: s.a.hazard, hazardGroup: s.a.hazard.startsWith('BIO') ? 'BIOLOGICAL' : 'NATURAL', stage: s.a.stage, title: s.a.title, onset: '2026-12-10' }))))
        await loadSignals()
        expect(S.signals.filter((s) => s.possibleDup).length).toBeGreaterThan(0)
    })
})
