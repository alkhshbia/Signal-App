import {
    filterTrendSignals,
    signalsOverTime,
    signalsByHazardGroup,
    signalsByRegion,
    loadTrendsPrefs,
    saveTrendsPrefs,
} from './trends.js'

const mockApiGet = jest.fn()
const mockApiPost = jest.fn()
const mockApiPut = jest.fn()
jest.mock('./api.js', () => ({
    get: (...args) => mockApiGet(...args),
    post: (...args) => mockApiPost(...args),
    put: (...args) => mockApiPut(...args),
    ApiError: class ApiError extends Error { constructor(message, status) { super(message); this.status = status } },
    NS: 'signal-mgmt',
}))

jest.mock('./store.js', () => ({
    ouAncestor: (id, level) => (level === 2 ? `R-${id}` : id),
    ouName: (id) => id,
}))

jest.mock('./config.js', () => ({
    hazardGroupOf: (h) =>
        String(h || '').startsWith('BIO') ? 'BIOLOGICAL' : 'UNKNOWN',
}))

jest.mock('./options.js', () => ({
    optLabel: (_set, code) => code,
}))

describe('trends domain', () => {
    const signals = [
        {
            id: '1',
            orgUnit: 'a',
            enrolledAt: '2024-06-15T00:00:00Z',
            a: { hazard: 'BIO_AWD', source: 'HOTLINE', detectedAt: '2024-06-15' },
        },
        {
            id: '2',
            orgUnit: 'b',
            enrolledAt: '2024-06-20T00:00:00Z',
            a: {
                hazard: 'BIO_MEASLES',
                source: 'FACILITY',
                detectedAt: '2024-06-20',
            },
        },
        {
            id: '3',
            orgUnit: 'a',
            enrolledAt: '2024-07-01T00:00:00Z',
            a: { hazard: 'CHE_SPILL', detectedAt: '2024-07-01' },
        },
    ]

    beforeEach(() => jest.clearAllMocks())

    it('loads preferences from the authenticated user dataStore only', async () => {
        mockApiGet.mockResolvedValueOnce({ hazard: 'H1' })
        await expect(loadTrendsPrefs()).resolves.toEqual({ hazard: 'H1' })
        expect(mockApiGet).toHaveBeenCalledWith('/userDataStore/signal-mgmt/trends-prefs')
    })

    it.each([null, [], 'invalid', 42])('rejects malformed preference payload %p without treating it as missing', async (payload) => {
        mockApiGet.mockResolvedValueOnce(payload)
        await expect(loadTrendsPrefs()).rejects.toThrow(/unexpected response/)
        expect(mockApiPost).not.toHaveBeenCalled()
        expect(mockApiPut).not.toHaveBeenCalled()
    })

    it('uses an empty preference when the user key is absent', async () => {
        const missing = new (jest.requireMock('./api.js').ApiError)('missing', 404)
        mockApiGet.mockRejectedValueOnce(missing)
        await expect(loadTrendsPrefs()).resolves.toEqual({})
    })

    it.each([
        ['denied', new (jest.requireMock('./api.js').ApiError)('denied', 403)],
        ['network failure', new Error('network failure')],
    ])('does not save defaults after a %s preference read failure', async (_label, error) => {
        mockApiGet.mockRejectedValueOnce(error)
        await expect(loadTrendsPrefs()).rejects.toBe(error)
        expect(mockApiPost).not.toHaveBeenCalled()
        expect(mockApiPut).not.toHaveBeenCalled()
    })

    it('creates and updates preferences in the authenticated user dataStore', async () => {
        mockApiGet.mockResolvedValueOnce([])
        await saveTrendsPrefs({ hazard: 'H1' })
        expect(mockApiPost).toHaveBeenCalledWith('/userDataStore/signal-mgmt/trends-prefs', expect.objectContaining({ hazard: 'H1' }))
        mockApiGet.mockResolvedValueOnce(['trends-prefs'])
        await saveTrendsPrefs({ hazard: 'H2' })
        expect(mockApiPut).toHaveBeenCalledWith('/userDataStore/signal-mgmt/trends-prefs', expect.objectContaining({ hazard: 'H2' }))
    })

    it('never writes when the user preference key listing is malformed', async () => {
        mockApiGet.mockResolvedValueOnce({ keys: ['trends-prefs'] })
        await expect(saveTrendsPrefs({ hazard: 'H1' })).rejects.toThrow(/unexpected response/)
        expect(mockApiPost).not.toHaveBeenCalled()
        expect(mockApiPut).not.toHaveBeenCalled()
    })

    it('signalsOverTime groups by month', () => {
        const pts = signalsOverTime(signals)
        expect(pts.find((p) => p.key === '2024-06')?.value).toBe(2)
        expect(pts.find((p) => p.key === '2024-07')?.value).toBe(1)
    })

    it('signalsByHazardGroup aggregates', () => {
        const rows = signalsByHazardGroup(signals)
        const bio = rows.find((r) => r.key === 'BIOLOGICAL')
        expect(bio.value).toBe(2)
    })

    it('signalsByRegion returns map and list', () => {
        const { values, list } = signalsByRegion(signals)
        expect(values.get('R-a')).toBe(2)
        expect(list[0].value).toBeGreaterThanOrEqual(list[list.length - 1].value)
    })

    it('filterTrendSignals applies hazard and source', () => {
        expect(
            filterTrendSignals(signals, { hazard: 'BIO_AWD' })
        ).toHaveLength(1)
        expect(
            filterTrendSignals(signals, { source: 'HOTLINE' })
        ).toHaveLength(1)
        expect(
            filterTrendSignals(signals, {
                from: '2024-07-01',
                to: '2024-07-31',
            })
        ).toHaveLength(1)
    })
})
