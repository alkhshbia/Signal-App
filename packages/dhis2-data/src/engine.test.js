import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
    ApiError,
    newUid,
    isoNow,
    getDataStoreNamespace,
    findById,
    exists,
    getOrNull,
    initApi,
    get,
    dsGet,
} from './engine.js'

describe('dhis2-data engine', () => {
    it('newUid returns an 11-char DHIS2-style UID', () => {
        const id = newUid()
        assert.equal(id.length, 11)
        assert.match(id[0], /[A-Za-z]/)
        assert.match(id, /^[A-Za-z][A-Za-z0-9]{10}$/)
    })

    it('isoNow returns ISO without timezone suffix beyond seconds', () => {
        const s = isoNow()
        assert.match(s, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/)
    })

    it('ApiError carries status and body', () => {
        const e = new ApiError('boom', 409, { x: 1 })
        assert.equal(e.name, 'ApiError')
        assert.equal(e.status, 409)
        assert.deepEqual(e.body, { x: 1 })
    })

    it('default dataStore namespace is app before init', () => {
        assert.equal(getDataStoreNamespace(), 'app')
    })

    it('findById / exists use filter queries (no /id 404)', async () => {
        const calls = []
        initApi({
            dataEngine: {
                query: async ({ result }) => {
                    calls.push(result)
                    return {
                        result: {
                            dataSets: result.params?.filter?.includes(
                                'id:eq:YES'
                            )
                                ? [{ id: 'YES' }]
                                : [],
                        },
                    }
                },
            },
            config: { baseUrl: 'http://localhost', apiVersion: '40' },
            namespace: 'test',
        })
        assert.deepEqual(await findById('dataSets', 'YES'), { id: 'YES' })
        assert.equal(await exists('dataSets', 'NOPE'), false)
        assert.equal(await findById('dataSets', ''), null)
        assert.ok(
            calls.every((c) => String(c.resource).startsWith('dataSets'))
        )
        assert.ok(
            calls.every((c) =>
                String(c.params?.filter || '').startsWith('id:eq:')
            )
        )
    })

    it('getOrNull returns fallback on 404', async () => {
        initApi({
            dataEngine: {
                query: async () => {
                    const err = new Error('Not Found')
                    err.details = { httpStatusCode: 404 }
                    throw err
                },
            },
            config: { baseUrl: 'http://localhost', apiVersion: '40' },
        })
        assert.equal(await getOrNull('/dataSets/MISSING?fields=id', null), null)
        // get still throws
        await assert.rejects(() => get('/dataSets/MISSING?fields=id'), (e) => {
            assert.equal(e.status, 404)
            return true
        })
    })

    it('dsGet returns fallback without fetching a missing dataStore key', async () => {
        const calls = []
        initApi({
            dataEngine: {
                query: async ({ result }) => {
                    calls.push(result.resource)
                    if (result.resource === 'dataStore/signal-mgmt') {
                        return { result: ['config'] }
                    }
                    const err = new Error('Not Found')
                    err.details = { httpStatusCode: 404 }
                    throw err
                },
            },
            config: { baseUrl: 'http://localhost', apiVersion: '40' },
            namespace: 'signal-mgmt',
        })
        assert.deepEqual(await dsGet('investigations', { bySignal: {} }), {
            bySignal: {},
        })
        assert.deepEqual(calls, ['dataStore/signal-mgmt'])
        assert.equal(
            calls.some((r) => String(r).includes('investigations')),
            false
        )
    })
})
