import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
    invertIdMap,
    toSignal,
    attrList,
    dvList,
    resolveTrackerOuScope,
    withTrackerOuScope,
    fetchTrackerPages,
} from './index.js'

describe('dhis2-tracker', () => {
    it('invertIdMap swaps keys and values', () => {
        assert.deepEqual(invertIdMap({ a: 'UID1' }), { UID1: 'a' })
    })

    it('toSignal flattens attributes by id map', () => {
        const sig = toSignal(
            {
                trackedEntity: 'TE1',
                orgUnit: 'OU1',
                attributes: [{ attribute: 'A1', value: 'SIG-1' }],
                enrollments: [
                    {
                        enrollment: 'EN1',
                        program: 'P1',
                        orgUnit: 'OU1',
                        enrolledAt: '2024-01-01',
                        status: 'ACTIVE',
                    },
                ],
            },
            { program: 'P1', attributes: { key: 'A1' } }
        )
        assert.equal(sig.id, 'TE1')
        assert.equal(sig.a.key, 'SIG-1')
        assert.equal(sig.enrollment, 'EN1')
    })

    it('attrList / dvList skip unknown keys and empty DVs', () => {
        assert.deepEqual(attrList({ key: 'X', skip: 1 }, { key: 'A1' }), [
            { attribute: 'A1', value: 'X' },
        ])
        assert.deepEqual(dvList({ report: 'hi', empty: '' }, { report: 'D1' }), [
            { dataElement: 'D1', value: 'hi' },
        ])
    })

    it('resolveTrackerOuScope uses ACCESSIBLE when user has OUs', () => {
        const scope = resolveTrackerOuScope({
            me: { organisationUnits: [{ id: 'OU1' }] },
        })
        assert.equal(scope.ok, true)
        assert.equal(scope.params.ouMode, 'ACCESSIBLE')
        assert.match(scope.query, /ouMode=ACCESSIBLE/)
        assert.doesNotMatch(scope.query, /orgUnitMode/)
    })

    it('resolveTrackerOuScope prefers teiSearchOrganisationUnits', () => {
        const scope = resolveTrackerOuScope({
            me: {
                organisationUnits: [{ id: 'CAP' }],
                teiSearchOrganisationUnits: [{ id: 'SEARCH' }],
            },
        })
        assert.deepEqual(scope.orgUnitIds, ['SEARCH'])
    })

    it('resolveTrackerOuScope falls back to ALL for superusers without OUs', () => {
        const scope = resolveTrackerOuScope({ me: {}, superuser: true })
        assert.equal(scope.ok, true)
        assert.equal(scope.params.ouMode, 'ALL')
    })

    it('resolveTrackerOuScope skips when no OUs and not superuser', () => {
        const scope = resolveTrackerOuScope({ me: {}, superuser: false })
        assert.equal(scope.ok, false)
        assert.equal(scope.skip, true)
        assert.equal(scope.reason, 'NO_ORG_UNITS')
    })

    it('withTrackerOuScope appends query params', () => {
        const { path, scope } = withTrackerOuScope(
            '/tracker/trackedEntities?program=P1',
            { me: { organisationUnits: [{ id: 'OU1' }] } }
        )
        assert.ok(path.includes('ouMode=ACCESSIBLE'))
        assert.ok(path.startsWith('/tracker/trackedEntities?program=P1&'))
        assert.equal(scope.ok, true)
    })

    it('fetchTrackerPages follows server paging and retains every row', async () => {
        const requested = []
        const result = await fetchTrackerPages({
            pageSize: 2,
            fetchPage: async (page) => {
                requested.push(page)
                return {
                    trackedEntities: page === 1 ? [{ trackedEntity: 'A' }] : [{ trackedEntity: 'B' }],
                    pager: { page, pageCount: 2, pageSize: 1, total: 2 },
                }
            },
        })
        assert.deepEqual(requested, [1, 2])
        assert.equal(result.complete, true)
        assert.deepEqual(result.records.map((row) => row.trackedEntity), ['A', 'B'])
    })

    it('keeps program and accessible OU scope on every requested page', async () => {
        const { path } = withTrackerOuScope(
            '/tracker/trackedEntities?program=PROGRAM12345&pageSize=1',
            { me: { organisationUnits: [{ id: 'OU123456789' }] } }
        )
        const paths = []
        const result = await fetchTrackerPages({
            pageSize: 1,
            fetchPage: async (page) => {
                paths.push(`${path}&page=${page}`)
                return {
                    trackedEntities: [{ trackedEntity: `ENTITY${page}12345` }],
                    pager: { page, pageCount: 2, total: 2 },
                }
            },
        })
        assert.equal(result.complete, true)
        assert.equal(paths.length, 2)
        for (const [index, requestedPath] of paths.entries()) {
            assert.match(requestedPath, /program=PROGRAM12345/)
            assert.match(requestedPath, /ouMode=ACCESSIBLE/)
            assert.doesNotMatch(requestedPath, /orgUnitMode/)
            assert.match(requestedPath, new RegExp(`page=${index + 1}$`))
        }
    })

    it('fetchTrackerPages reports repeated pages, changed totals, missing IDs and aborts', async () => {
        const repeated = await fetchTrackerPages({
            pageSize: 1,
            fetchPage: async () => ({ trackedEntities: [{ trackedEntity: 'A' }], pager: { pageCount: 3 } }),
        })
        assert.equal(repeated.reason, 'REPEATED_PAGE')
        let call = 0
        const changed = await fetchTrackerPages({
            pageSize: 1,
            fetchPage: async (page) => ({
                trackedEntities: [{ trackedEntity: String(page) }],
                pager: { page, pageCount: 2, total: ++call },
            }),
        })
        assert.equal(changed.reason, 'TOTAL_CHANGED')
        const missing = await fetchTrackerPages({ pageSize: 1, fetchPage: async () => ({ trackedEntities: [{}] }) })
        assert.equal(missing.reason, 'MISSING_ID')
        const controller = new AbortController()
        controller.abort()
        const aborted = await fetchTrackerPages({ pageSize: 1, signal: controller.signal, fetchPage: async () => assert.fail() })
        assert.equal(aborted.reason, 'ABORTED')
        const failed = await fetchTrackerPages({
            pageSize: 1,
            fetchPage: async (page) => {
                if (page === 2) {throw new Error('synthetic network failure')}
                return { trackedEntities: [{ trackedEntity: 'A' }] }
            },
        })
        assert.equal(failed.reason, 'REQUEST_FAILED')
        assert.equal(failed.complete, false)
    })

    it('rejects missing page collections and partially overlapping pages', async () => {
        const missing = await fetchTrackerPages({
            pageSize: 1,
            fetchPage: async () => ({ pager: { page: 1, pageCount: 1, total: 0 } }),
        })
        assert.equal(missing.reason, 'INVALID_PAGE')
        const partialOverlap = await fetchTrackerPages({
            pageSize: 2,
            fetchPage: async (page) => ({
                trackedEntities: page === 1
                    ? [{ trackedEntity: 'A' }, { trackedEntity: 'B' }]
                    : [{ trackedEntity: 'B' }, { trackedEntity: 'C' }],
                pager: { page, pageCount: 2, total: 4 },
            }),
        })
        assert.equal(partialOverlap.reason, 'OVERLAPPING_PAGES')
        assert.equal(partialOverlap.complete, false)
    })
})
