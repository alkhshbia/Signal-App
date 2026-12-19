jest.mock('./api.js', () => ({ get: jest.fn(), exists: jest.fn() }))
jest.mock('./config.js', () => ({
    ...jest.requireActual('./config.js'),
    cfg: jest.fn(() => ({})),
}))

import { get } from './api.js'
import { cfg } from './config.js'
import { IDS } from './ids.js'
import { escapeFilterValue, listPageQuery, querySignalPage, S, serverListsReady } from './store.js'

const A = IDS.attributes
const filters = (u) => new URL('http://x' + u).searchParams.getAll('filter')

describe('server-side list paging (G-13)', () => {
    beforeEach(() => {
        get.mockReset()
        S.me = { organisationUnits: [{ id: 'OU123456789' }] }
        S.superuser = false
    })

    it('stays off until the list field has been filled', () => {
        cfg.mockReturnValue({})
        expect(serverListsReady()).toBe(false)
        cfg.mockReturnValue({ listField: { filledAt: '2026-12-17T10:00:00Z' } })
        expect(serverListsReady()).toBe(true)
    })

    it('uses only LIKE and EQ filters, order and totalPages (valid on 2.40, 2.41 and newer)', () => {
        const u = listPageQuery({ list: 'ALERT', filters: { stage: 'EARLY_ACTION', risk: 'HIGH', method: 'EBS' }, sort: 'received', dir: -1, page: 2, pageSize: 25 })
        expect(filters(u)).toEqual([`${A.list}:like:ALERT`, `${A.stage}:eq:EARLY_ACTION`, `${A.risk}:eq:HIGH`, `${A.method}:eq:EBS`])
        expect(u).toMatch(/page=2&pageSize=25&totalPages=true/)
        expect(u).toMatch(/order=enrolledAt%3Adesc/)
        expect(u).not.toMatch(/:(null|!null|in):/)
        expect(listPageQuery({ list: 'EVENT', sort: 'key', dir: 1 })).toMatch(new RegExp(`order=${A.key}%3Aasc`))
        expect(escapeFilterValue('a:b,c/d')).toBe('a/:b/,c//d')
    })

    it('adds the enrollment date range', () => {
        const u = listPageQuery({ list: 'ALERT', filters: { from: '2026-12-01', to: '2026-12-10' } })
        expect(u).toMatch(/enrollmentEnrolledAfter=2026-12-01/)
        expect(u).toMatch(/enrollmentEnrolledBefore=2026-12-10T23%3A59%3A59.999/)
    })

    it('leaves to the browser what the server would answer differently', () => {
        // search also covers place and owner; origin is derived for older IBS and manual signals;
        // RAW also matches an empty stage; sector and region are not stored attributes
        for (const f of [{ q: 'cholera' }, { q: 'SIG-12' }, { origin: 'IBS' }, { origin: 'MANUAL' }, { stage: 'RAW' }, { sector: 'HEALTH' }, { region: 'OU1' }]) {
            expect(listPageQuery({ list: 'EVENT', filters: f })).toBeNull()
        }
        // risk sorts by severity, hazard by label; empty stage/owner values may order differently
        for (const sort of ['risk', 'hazard', 'stage', 'owner', 'location', 'sla', 'no-such-sort']) {
            expect(listPageQuery({ list: 'EVENT', sort })).toBeNull()
        }
        expect(listPageQuery({ list: '' })).toBeNull()
    })

    it('reads the 2.41+ response shape', async () => {
        get.mockResolvedValue({ trackedEntities: [{ trackedEntity: 'TE000000001', attributes: [] }], pager: { page: 3, total: 120, pageCount: 3 } })
        const r = await querySignalPage({ list: 'EVENT', page: 3 })
        expect(r.rows.map((s) => s.id)).toEqual(['TE000000001'])
        expect(r).toMatchObject({ total: 120, page: 3, pageCount: 3 })
        expect(get.mock.calls[0][0]).toMatch(/orgUnitMode=ACCESSIBLE|ouMode=ACCESSIBLE/)
    })

    it('reads the 2.40 response shape', async () => {
        get.mockResolvedValue({ instances: [{ trackedEntity: 'TE000000002', attributes: [] }], page: 1, total: 51, pageCount: 2 })
        const r = await querySignalPage({ list: 'EVENT' })
        expect(r.rows.map((s) => s.id)).toEqual(['TE000000002'])
        expect(r).toMatchObject({ total: 51, page: 1, pageCount: 2 })
    })

    it('returns null (browser fallback) without calling the server when the query cannot run there', async () => {
        expect(await querySignalPage({ list: 'EVENT', filters: { sector: 'X' } })).toBeNull()
        expect(get).not.toHaveBeenCalled()
    })
})
