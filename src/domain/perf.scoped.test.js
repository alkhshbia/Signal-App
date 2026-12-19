jest.mock('./config.js', () => ({
    cfg: () => ({ sla: {}, cfrMinCases: 1 }),
}))

import { loadPerfData, groupPerf, overdueCorrectives, peopleStats, scoped } from './perf.js'
import { S } from './store.js'

jest.mock('./s717.js', () => ({
    ...jest.requireActual('./s717.js'),
    loadStageEvents: jest.fn(async (stage) => [{ stage }]),
}))

describe('shared performance metrics', () => {
    it.each([
        [{}, true, true],
        [{ includeLogs: false, includeRisks: false }, false, false],
        [{ includeLogs: false, force: true }, false, true],
        [{ includeRisks: false, force: true }, true, false],
    ])('loads only requested stages for %p', async (options, logs, risks) => {
        const { loadStageEvents } = await import('./s717.js')
        loadStageEvents.mockClear()
        const result = await loadPerfData(options)
        expect(loadStageEvents).toHaveBeenCalledTimes(3 + Number(logs) + Number(risks))
        expect(result.logs).toEqual(logs ? [{ stage: 'log' }] : [])
        expect(result.risks).toEqual(risks ? [{ stage: 'risk' }] : [])
        for (const [, opts] of loadStageEvents.mock.calls) {
            expect(opts.force).toBe(options.force)
        }
    })
    it('aggregates multiple hazards into the Dashboard hazard-group chart groups', () => {
        const sigs = [
            { a: { hazardGroup: 'BIO', hazard: 'BIO_AWD', cases: '4' } },
            { a: { hazardGroup: 'BIO', hazard: 'BIO_MEASLES', cases: '2' } },
            { a: { hazardGroup: 'CHEM', hazard: 'CHEM_AIR', cases: '3' } },
        ]
        const byGroup = groupPerf([], sigs, (signal) => signal.a.hazardGroup)
        expect(byGroup.map(({ key, n, cases }) => ({ key, n, cases }))).toEqual([
            { key: 'BIO', n: 2, cases: 6 },
            { key: 'CHEM', n: 1, cases: 3 },
        ])
    })

    it('groups received signals by hazard group with hand-computed figures', () => {
        const sigs = [
            { a: { hazardGroup: 'BIO', cases: '4', deaths: '1', verifiedAt: '2026-01-01' } },
            { a: { hazardGroup: 'BIO', cases: '2', deaths: '0', verifiedAt: '2026-01-02' } },
            { a: { hazardGroup: 'CHEM', cases: '9', deaths: '2', historical: 'true' } },
            { a: { hazardGroup: 'BIO', stage: 'DUPLICATE', cases: '5' } },
        ]
        const rows = groupPerf([], sigs, (signal) => signal.a.hazardGroup)
        expect(rows.map(({ key, n, cases, deaths }) => ({ key, n, cases, deaths }))).toEqual([
            { key: 'BIO', n: 2, cases: 11, deaths: 1 },
            { key: 'CHEM', n: 0, cases: 9, deaths: 2 },
        ])
        expect(rows[0]).toMatchObject({ cfr: 16.7, cfrCases: 6, cfrDeaths: 1 })
        expect(rows[1]).toMatchObject({ cfr: null, cfrCases: null, cfrDeaths: null })
        const belowMinimum = groupPerf([], [
            { a: { hazardGroup: 'BIO', cases: 2, deaths: 1, verifiedAt: '2026-01-01' } },
        ], (signal) => signal.a.hazardGroup, 3)[0]
        expect(belowMinimum).toMatchObject({ cfr: null, cfrCases: null, cfrDeaths: null })
    })

    it('uses parsed timestamps for workflow duration medians', () => {
        const stats = peopleStats(
            {
                ids: new Set(['s1']),
                sigs: [],
            },
            [
                {
                    trackedEntity: 's1',
                    createdAt: '2026-01-01T00:00:00Z',
                    v: { logUser: 'worker', logAction: 'CREATED', logTo: 'RAW' },
                },
                {
                    trackedEntity: 's1',
                    createdAt: '2026-01-01T01:00:00-05:00',
                    v: { logUser: 'worker', logAction: 'TRIAGE_ADVANCE', logFrom: 'RAW', logTo: 'TRIAGE' },
                },
            ]
        )

        expect(stats[0].mTriage).toBe(6)
    })

    it('returns overdue incomplete corrective actions for the supplied day', () => {
        const cas = [
            { event: 'late', v: { caStatus: 'IN_PROGRESS', caEnd: '2026-01-04' } },
            { event: 'today', v: { caStatus: 'IN_PROGRESS', caEnd: '2026-01-05' } },
            { event: 'done', v: { caStatus: 'COMPLETED', caEnd: '2026-01-01' } },
        ]

        expect(overdueCorrectives(cas, new Date('2026-01-05T12:00:00'))).toEqual([
            cas[0],
        ])
    })
})

describe('scoped caStatus filter', () => {
    it('includes the enrollment-date fallback at inclusive date boundaries', () => {
        const data = { recBySig: new Map(), bes: [], cas: [], risks: [], logs: [] }
        const signal = {
            id: 'fallback', orgUnit: 'ou', enrolledAt: '2026-03-10',
            a: { hazardGroup: '', hazard: '', method: '', verifiedAt: '', detectedAt: '', historical: 'false', stage: 'MONITORING' },
        }
        const result = scoped(data, {
            region: '', hazardGroup: '', hazard: '', method: '', status: 'all',
            verification: 'all', from: '2026-03-10', to: '2026-03-10', interval: '', caStatus: '',
        }, [signal])
        expect(result.sigs).toEqual([signal])
    })

    it('filters corrective actions by caStatus when set', () => {
        const data = {
            recBySig: new Map(),
            bes: [],
            cas: [
                { trackedEntity: 's1', v: { caStatus: 'COMPLETED' } },
                { trackedEntity: 's1', v: { caStatus: 'IN_PROGRESS' } },
                { trackedEntity: 's2', v: { caStatus: 'COMPLETED' } },
            ],
            risks: [],
            logs: [],
        }
        const signals = [
            {
                id: 's1',
                orgUnit: 'ou1',
                a: {
                    hazardGroup: '',
                    hazard: '',
                    method: '',
                    verifiedAt: '',
                    detectedAt: '2024-01-01',
                    historical: 'false',
                    stage: 'MONITORING',
                },
                enrolledAt: '2024-01-01',
            },
            {
                id: 's2',
                orgUnit: 'ou1',
                a: {
                    hazardGroup: '',
                    hazard: '',
                    method: '',
                    verifiedAt: '',
                    detectedAt: '2024-01-01',
                    historical: 'false',
                    stage: 'CLOSED',
                },
                enrolledAt: '2024-01-01',
            },
        ]

        const base = {
            region: '',
            hazardGroup: '',
            hazard: '',
            method: '',
            status: 'all',
            verification: 'all',
            from: '',
            to: '',
            interval: '',
        }

        const all = scoped(data, { ...base, caStatus: '' }, signals)
        expect(all.cas).toHaveLength(3)

        const completed = scoped(
            data,
            { ...base, caStatus: 'COMPLETED' },
            signals
        )
        expect(completed.cas).toHaveLength(2)
        expect(completed.cas.every((c) => c.v.caStatus === 'COMPLETED')).toBe(
            true
        )
    })
})

const signal = ({ id, orgUnit, group, hazard, detectedAt, verifiedAt = '' }) => ({
    id,
    orgUnit,
    enrolledAt: '2026-01-01',
    a: {
        key: id,
        hazardGroup: group,
        hazard,
        method: 'COMMUNITY',
        verifiedAt,
        detectedAt,
        historical: 'false',
        stage: 'MONITORING',
    },
})

describe('combined dashboard filter fixtures', () => {
    const original = S.ous
    beforeAll(() => {
        S.ous = new Map(['a', 'b'].map((id) => [
            'district-' + id, { path: '/root/region-' + id + '/district-' + id },
        ]))
    })
    afterAll(() => { S.ous = original })

    it('applies inclusive date, location, hazard group, hazard and verification filters together', () => {
        const signals = [
            signal({ id: 'match-start', orgUnit: 'district-a', group: 'BIO', hazard: 'BIO_AWD', detectedAt: '2026-03-10', verifiedAt: '2026-03-10' }),
            signal({ id: 'match-end', orgUnit: 'district-a', group: 'BIO', hazard: 'BIO_AWD', detectedAt: '2026-03-20', verifiedAt: '2026-03-12' }),
            signal({ id: 'wrong-location', orgUnit: 'district-b', group: 'BIO', hazard: 'BIO_AWD', detectedAt: '2026-03-15', verifiedAt: '2026-03-15' }),
            signal({ id: 'wrong-group', orgUnit: 'district-a', group: 'CHEM', hazard: 'BIO_AWD', detectedAt: '2026-03-15', verifiedAt: '2026-03-15' }),
            signal({ id: 'wrong-hazard', orgUnit: 'district-a', group: 'BIO', hazard: 'BIO_OTHER', detectedAt: '2026-03-15', verifiedAt: '2026-03-15' }),
            signal({ id: 'outside-date', orgUnit: 'district-a', group: 'BIO', hazard: 'BIO_AWD', detectedAt: '2026-03-21', verifiedAt: '2026-03-15' }),
            signal({ id: 'unverified', orgUnit: 'district-a', group: 'BIO', hazard: 'BIO_AWD', detectedAt: '2026-03-15' }),
        ]
        const result = scoped(
            { recBySig: new Map(), bes: [], cas: [], risks: [], logs: [] },
            {
                region: 'region-a', hazardGroup: 'BIO', hazard: 'BIO_AWD', method: '',
                status: 'all', verification: 'verified', from: '2026-03-10', to: '2026-03-20',
                interval: '', caStatus: '',
            },
            signals,
        )
        expect(result.sigs.map(({ id }) => id)).toEqual(['match-start', 'match-end'])
    })
})
