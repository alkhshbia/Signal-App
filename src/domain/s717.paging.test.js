import { get } from './api.js'
import { loadStageEvents, clearStageCache } from './s717.js'
jest.mock('./api.js', () => ({ get: jest.fn() }))
jest.mock('./config.js', () => ({ cfg: () => ({}) }))
jest.mock('./ids.js', () => ({ IDS: { program: 'program', stages: { s717: 'stage' } } }))
jest.mock('./language.js', () => ({ currentLanguage: () => 'en' }))
jest.mock('./store.js', () => ({ DE_KEY: {}, STAGE_KEY: {}, trackerPath: (path) => path }))
jest.mock('./time.js', () => ({ localDateInput: jest.fn(), parseUtc: jest.fn() }))

describe('loadStageEvents paging', () => {
    beforeEach(() => { jest.clearAllMocks(); clearStageCache() })

    it('reads beyond 31 pages and preserves multiple events per signal', async () => {
        get.mockImplementation(async (url) => {
            const page = Number(url.split('&page=')[1])
            return { page, pageCount: 32, total: 32, events: [{ event: 'e' + page, trackedEntity: 'same' }] }
        })
        const rows = await loadStageEvents('s717')
        expect(rows).toHaveLength(32)
        expect(rows[31].event).toBe('e32')
        expect(await loadStageEvents('s717')).toBe(rows)
        expect(get).toHaveBeenCalledTimes(32)
    })

    it('rejects repeated pages and retries without a partial cache', async () => {
        get.mockResolvedValue({ pager: { pageCount: 2 }, events: [{ event: 'e1' }] })
        await expect(loadStageEvents('s717')).rejects.toThrow('REPEATED_PAGE')
        get.mockResolvedValue({ instances: [] })
        await expect(loadStageEvents('s717')).resolves.toEqual([])
    })

    it('rejects malformed pages and event values', async () => {
        get.mockResolvedValueOnce({}).mockResolvedValueOnce({ events: [{ event: 'e1', dataValues: 'invalid' }] })
        await expect(loadStageEvents('s717')).rejects.toThrow('INVALID_PAGE')
        await expect(loadStageEvents('s717')).rejects.toThrow('Malformed Tracker stage event')
    })
})
