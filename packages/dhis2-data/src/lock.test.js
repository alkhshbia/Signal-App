import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { dsCreate, initApi, withDataStoreLock } from './engine.js'

/** In-memory dataStore behind a fake DataEngine. */
function fakeServer() {
    const store = new Map()
    const err = (status) => Object.assign(new Error('x'), { details: { httpStatusCode: status } })
    initApi({
        dataEngine: {
            query: async ({ result }) => {
                const key = result.resource.split('/').slice(2).join('/')
                if (!key) {return { result: [...store.keys()] }}
                if (!store.has(key)) {throw err(404)}
                return { result: store.get(key) }
            },
            mutate: async ({ resource, type, data }) => {
                const key = resource.split('/').slice(2).join('/')
                if (type === 'create') {
                    if (store.has(key)) {throw err(409)}
                    store.set(key, data)
                } else if (type === 'update') {
                    store.set(key, data)
                } else if (type === 'delete') {
                    if (!store.has(key)) {throw err(404)}
                    store.delete(key)
                }
                return {}
            },
        },
        config: { baseUrl: 'http://localhost', apiVersion: '40' },
        namespace: 'ns',
    })
    return store
}

describe('withDataStoreLock', () => {
    it('dsCreate refuses an existing key', async () => {
        fakeServer()
        assert.equal(await dsCreate('k', 1), true)
        assert.equal(await dsCreate('k', 2), false)
    })

    it('only one of two concurrent holders runs, and the lock is released', async () => {
        const store = fakeServer()
        let runs = 0
        const slow = () => new Promise((r) => setTimeout(() => r(++runs), 20))
        const [a, b] = await Promise.all([
            withDataStoreLock('job', slow),
            withDataStoreLock('job', slow),
        ])
        assert.equal(runs, 1)
        assert.equal([a.ran, b.ran].filter(Boolean).length, 1)
        assert.equal(store.has('lock-job'), false)
    })

    it('takes over an abandoned lock older than the ttl', async () => {
        const store = fakeServer()
        store.set('lock-job', { at: new Date(0).toISOString() })
        const r = await withDataStoreLock('job', async () => 'done', { ttlMs: 1000 })
        assert.deepEqual(r, { ran: true, value: 'done' })
    })

    it('respects a fresh lock held by someone else', async () => {
        const store = fakeServer()
        store.set('lock-job', { at: new Date().toISOString() })
        const r = await withDataStoreLock('job', async () => 'done')
        assert.equal(r.ran, false)
        assert.equal(store.has('lock-job'), true)
    })

    it('releases the lock when the job throws', async () => {
        const store = fakeServer()
        await assert.rejects(withDataStoreLock('job', async () => { throw new Error('boom') }))
        assert.equal(store.has('lock-job'), false)
    })
})
