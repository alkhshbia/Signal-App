jest.mock('./api.js', () => ({
    get: jest.fn(),
    exists: jest.fn(),
}))

jest.mock('dhis2-tracker', () => ({
    ...jest.requireActual('dhis2-tracker'),
    fetchTrackerPages: jest.fn(),
}))

import { fetchTrackerPages } from 'dhis2-tracker'
import { get } from './api.js'
import { isPartialData, loadSignals, S } from './store.js'

describe('loadSignals pagination', () => {
    beforeEach(() => {
        S.programInstalled = true
        S.me = { organisationUnits: [{ id: 'OU123456789' }] }
        S.superuser = false
        S.signals = [{ id: 'stale' }]
        fetchTrackerPages.mockImplementation(async ({ fetchPage }) => {
            await fetchPage(1)
            return {
                records: [{ trackedEntity: 'ENTITY12345' }],
                complete: false,
                pages: 1,
                reason: 'OVERLAPPING_PAGES',
            }
        })
        get.mockResolvedValue({ trackedEntities: [] })
    })

    it('preserves program and OU scope and keeps an incomplete read, labelled partial (B-08)', async () => {
        const loaded = await loadSignals()
        expect(loaded.map((s) => s.id)).toEqual(['ENTITY12345'])
        expect(isPartialData()).toBe(true)
        expect(get).toHaveBeenCalledTimes(1)
        expect(get.mock.calls[0][0]).toMatch(/program=.*ouMode=ACCESSIBLE/)
        expect(get.mock.calls[0][0]).not.toMatch(/orgUnitMode/)
        expect(S.signalsPagination).toEqual({
            complete: false,
            pages: 1,
            reason: 'OVERLAPPING_PAGES',
        })
        expect(S.signalsWarning).toBe('INCOMPLETE_TRACKER_READ:OVERLAPPING_PAGES')
        expect(S.signals.map((s) => s.id)).toEqual(['ENTITY12345'])
    })
})
