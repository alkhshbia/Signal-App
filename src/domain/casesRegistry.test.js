import { trackerImport } from 'dhis2-tracker'
import {
    addCase,
    casesProgramMismatchMessage,
    filterCases,
    caseStatusLabel,
    caseOutcomeLabel,
    loadCasesProgramOrgUnits,
    loadCases,
    loadCasesSnapshot,
    getCasesPagination,
} from './casesRegistry.js'
import { listProgramOrgUnitIds } from './programOrgUnits.js'

jest.mock('dhis2-tracker', () => ({
    attrList: jest.fn(),
    attachEvents: jest.fn((sig) => sig),
    dvList: jest.fn(),
    toSignal: jest.fn(),
    trackerImport: jest.fn(),
    fetchTrackerPages: jest.fn(),
}))

jest.mock('./api.js', () => ({
    get: jest.fn(),
    newUid: () => 'uidTEST00001',
    exists: jest.fn(),
}))

jest.mock('./store.js', () => ({
    S: { me: { organisationUnits: [{ id: 'ou1' }] } },
    ouName: (id) => (id ? `OU:${id}` : ''),
    trackerPath: (p) => p,
}))

jest.mock('./programOrgUnits.js', () => ({
    listProgramOrgUnitIds: jest.fn(),
}))

jest.mock('./programProbe.js', () => ({
    probeProgram: jest.fn(),
    PROGRAM_PROBE_STATUS: { INSTALLED: 'INSTALLED' },
}))

describe('casesRegistry', () => {
    it('distinguishes an empty complete snapshot from an incomplete one', async () => {
        const { probeProgram } = jest.requireMock('./programProbe.js')
        const { fetchTrackerPages } = jest.requireMock('dhis2-tracker')
        probeProgram.mockResolvedValue({ status: 'INSTALLED' })
        fetchTrackerPages.mockResolvedValueOnce({
            records: [{ trackedEntity: 'synthetic01' }],
            complete: false,
            pages: 1,
            reason: 'TOTAL_MISMATCH',
        })
        await expect(loadCasesSnapshot()).resolves.toEqual({
            cases: [],
            status: 'PARTIAL',
            reason: 'TOTAL_MISMATCH',
        })
        fetchTrackerPages.mockResolvedValueOnce({
            records: [],
            complete: true,
            pages: 1,
            reason: null,
        })
        await expect(loadCasesSnapshot()).resolves.toEqual({
            cases: [],
            status: 'EMPTY',
            reason: null,
        })
        fetchTrackerPages.mockResolvedValueOnce({
            records: [],
            complete: false,
            pages: 0,
            reason: 'REQUEST_FAILED',
        })
        await expect(loadCasesSnapshot()).resolves.toEqual({
            cases: [],
            status: 'FAILED',
            reason: 'REQUEST_FAILED',
        })
    })

    it('does not return truncated cases as an authoritative complete read', async () => {
        const { fetchTrackerPages } = jest.requireMock('dhis2-tracker')
        fetchTrackerPages.mockResolvedValue({
            records: [{ trackedEntity: 'synthetic01' }],
            complete: false,
            pages: 40,
            reason: 'PAGE_LIMIT',
        })
        await expect(loadCases()).resolves.toEqual([])
        expect(getCasesPagination()).toEqual({
            complete: false,
            pages: 40,
            reason: 'PAGE_LIMIT',
        })
    })

    it('filterCases matches hazard/status/search', () => {
        const cases = [
            {
                id: 'CASE-2024-0001',
                signalKey: 'SIG-A',
                hazard: 'BIO_AWD',
                location: 'Metropolis',
                status: 'CONFIRMED',
                outcome: 'RECOVERED',
            },
            {
                id: 'CASE-2024-0002',
                signalKey: 'SIG-B',
                hazard: 'BIO_MEASLES',
                location: 'Coast',
                status: 'SUSPECTED',
                outcome: 'UNKNOWN',
            },
        ]
        expect(filterCases(cases, { hazard: 'BIO_AWD' })).toHaveLength(1)
        expect(filterCases(cases, { status: 'SUSPECTED' })[0].id).toBe(
            'CASE-2024-0002'
        )
        expect(filterCases(cases, { q: 'metro' })).toHaveLength(1)
    })

    it('labels status and outcome via option sets', () => {
        expect(caseStatusLabel('CONFIRMED')).toBe('Confirmed')
        expect(caseOutcomeLabel('HOSPITALIZED')).toBe('Hospitalized')
    })

    it('names the facility when the org unit is not on the Cases program', () => {
        expect(casesProgramMismatchMessage('ou1')).toMatch(/OU:ou1/)
        expect(casesProgramMismatchMessage('ou1')).toMatch(
            /Setup must assign that org unit to the Cases program/
        )
    })

    it('does not post when the org unit is not assigned to the Cases program', async () => {
        listProgramOrgUnitIds.mockResolvedValue(['otherOU'])
        await loadCasesProgramOrgUnits({ force: true })
        trackerImport.mockClear()
        await expect(
            addCase({ orgUnit: 'kWq7tyy9Vzw', onset: '2026-12-10' })
        ).rejects.toThrow(/not assigned to the Cases program/)
        expect(trackerImport).not.toHaveBeenCalled()
    })

    it('posts the tracker payload once when the org unit is assigned', async () => {
        listProgramOrgUnitIds.mockResolvedValue(['kWq7tyy9Vzw'])
        await loadCasesProgramOrgUnits({ force: true })
        trackerImport.mockResolvedValue({ status: 'OK' })
        trackerImport.mockClear()
        await addCase({ orgUnit: 'kWq7tyy9Vzw', onset: '2026-12-10' })
        expect(trackerImport).toHaveBeenCalledTimes(1)
        const payload = trackerImport.mock.calls[0][0]
        const enr = payload.trackedEntities[0].enrollments[0]
        expect(enr.orgUnit).toBe('kWq7tyy9Vzw')
        expect(enr.events[0].orgUnit).toBe('kWq7tyy9Vzw')
    })
})
