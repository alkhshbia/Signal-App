/**
 * Generic DHIS2 REST helpers on top of @dhis2/app-runtime DataEngine.
 * Safe to reuse from any App Platform app — pass your dataStore namespace in initApi.
 *
 * Special content types (form-urlencoded, JSON Patch) use credentialed fetch on the
 * platform base URL when DataEngine cannot represent them cleanly.
 */

export class ApiError extends Error {
    constructor(message, status, body) {
        super(message)
        this.name = 'ApiError'
        this.status = status
        this.body = body
    }
}

let engine = null
let dataStoreNamespace = 'app'
/** Cached dataStore key list so a missing key is not fetched (avoids a 404). */
let dataStoreKeys = null

/** Updated in initApi — strings so `API + '/path'` and template literals work. */
export let CONTEXT = ''
export let API = '/api'
export let APP_URL = ''

/**
 * @param {object} options
 * @param {import('@dhis2/app-runtime').DataEngine} options.dataEngine
 * @param {{ baseUrl?: string, apiVersion?: string|number }} options.config
 * @param {string} [options.namespace] dataStore namespace (default: 'app')
 */
export function initApi({ dataEngine, config, namespace = 'app' }) {
    engine = dataEngine
    dataStoreNamespace = namespace || 'app'
    dataStoreKeys = null
    const base = (config && config.baseUrl) || ''
    const apiVersion = (config && config.apiVersion) || ''
    CONTEXT = base || (typeof window !== 'undefined' ? window.location.origin : '')
    API = apiVersion
        ? `${CONTEXT.replace(/\/$/, '')}/api/${apiVersion}`
        : `${CONTEXT.replace(/\/$/, '')}/api`
    if (typeof window !== 'undefined') {
        APP_URL = window.location.href.split('#')[0]
    }
}

export function getDataStoreNamespace() {
    return dataStoreNamespace
}

function ensureEngine() {
    if (!engine) {
        throw new ApiError(
            'DHIS2 DataEngine is not initialised. Call initApi() from your app shell after useDataEngine().',
            0
        )
    }
}

function parsePath(path) {
    let raw = path
    if (path.startsWith('http')) {
        raw = path.replace(/^https?:\/\/[^/]+\/api(?:\/\d+)?/, '')
    } else if (API && path.startsWith(API)) {
        raw = path.slice(API.length)
    }
    const cleaned = raw.startsWith('/') ? raw.slice(1) : raw
    const q = cleaned.indexOf('?')
    const resource = q === -1 ? cleaned : cleaned.slice(0, q)
    const params = {}
    if (q !== -1) {
        const sp = new URLSearchParams(cleaned.slice(q + 1))
        for (const [k, v] of sp.entries()) {
            if (params[k] === undefined) {
                params[k] = v
            } else if (Array.isArray(params[k])) {
                params[k].push(v)
            } else {
                params[k] = [params[k], v]
            }
        }
    }
    return { resource, params }
}

function toApiError(e) {
    const status =
        e?.details?.httpStatusCode || e?.httpStatusCode || e?.status || 0
    const message = e?.details?.message || e?.message || 'Request failed'
    return new ApiError(message, status, e?.details || e)
}

async function engineGet(path) {
    ensureEngine()
    const { resource, params } = parsePath(path)
    try {
        const res = await engine.query({
            result: {
                resource,
                params: Object.keys(params).length ? params : undefined,
            },
        })
        return res.result
    } catch (e) {
        throw toApiError(e)
    }
}

async function engineMutate(type, path, data) {
    ensureEngine()
    const { resource, params } = parsePath(path)
    try {
        return await engine.mutate({
            resource,
            type,
            data,
            params: Object.keys(params).length ? params : undefined,
        })
    } catch (e) {
        throw toApiError(e)
    }
}

/** Credentialed fetch for content types DataEngine does not cover well. */
export async function rawRequest(method, path, body, opts = {}) {
    const url = path.startsWith('http')
        ? path
        : path.startsWith(API)
          ? path
          : API + (path.startsWith('/') ? path : '/' + path)
    const headers = { Accept: 'application/json', ...(opts.headers || {}) }
    let payload = body
    if (
        body !== undefined &&
        !(body instanceof FormData) &&
        !(body instanceof URLSearchParams) &&
        typeof body !== 'string'
    ) {
        headers['Content-Type'] = opts.contentType || 'application/json'
        payload = JSON.stringify(body)
    } else if (typeof body === 'string' && opts.contentType) {
        headers['Content-Type'] = opts.contentType
    } else if (body instanceof URLSearchParams && !headers['Content-Type']) {
        headers['Content-Type'] = 'application/x-www-form-urlencoded'
    }
    let res
    try {
        res = await fetch(url, {
            method,
            headers,
            body: payload,
            credentials: 'include',
            signal: opts.signal,
        })
    } catch {
        throw new ApiError(
            'Network error: the server could not be reached. Your input is kept; try again.',
            0
        )
    }
    const text = await res.text()
    let data = null
    try {
        data = text ? JSON.parse(text) : null
    } catch {
        data = text
    }
    if (!res.ok) {
        const msg =
            (data && (data.message || data.description)) ||
            res.statusText ||
            'Request failed'
        throw new ApiError(msg, res.status, data)
    }
    return data
}

export const get = (p) => engineGet(p)
export const post = (p, b, o) => {
    if (
        o?.contentType ||
        b instanceof FormData ||
        b instanceof URLSearchParams
    ) {
        return rawRequest('POST', p, b, o)
    }
    return engineMutate('create', p, b)
}
export const put = (p, b, o) => {
    if (
        o?.contentType ||
        b instanceof FormData ||
        b instanceof URLSearchParams
    ) {
        return rawRequest('PUT', p, b, o)
    }
    return engineMutate('update', p, b)
}
export const del = (p) => engineMutate('delete', p)
export const patch = (p, b, contentType = 'application/json-patch+json') =>
    rawRequest('PATCH', p, typeof b === 'string' ? b : JSON.stringify(b), {
        contentType,
        headers: { 'Content-Type': contentType },
    })

/**
 * Quiet existence probe via collection filter (no 404 console noise).
 * Prefer this over `GET /{collection}/{id}` for readiness / optional metadata.
 *
 * @param {string} collection e.g. `dataSets`, `programs`, `userGroups`
 * @param {string} id DHIS2 UID
 * @param {{ fields?: string }} [opts]
 * @returns {Promise<object|null>} first match or null
 */
export async function findById(collection, id, { fields = 'id' } = {}) {
    if (!collection || !id) {
        return null
    }
    const res = await get(
        `/${collection}?filter=id:eq:${encodeURIComponent(id)}&fields=${fields}&paging=false`
    )
    const list = res?.[collection] || res?.objects || []
    return list[0] || null
}

/** @returns {Promise<boolean>} */
export async function exists(collection, id) {
    return !!(await findById(collection, id, { fields: 'id' }))
}

/**
 * Like `get(/collection/id)` but returns `fallback` on 404 without rethrowing.
 * Prefer `findById` for probes (avoids DataEngine 404 logging entirely).
 */
export async function getOrNull(path, fallback = null) {
    try {
        return await get(path)
    } catch (e) {
        if (e && (e.status === 404 || e.status === 409)) {
            return fallback
        }
        throw e
    }
}

async function listDataStoreKeys() {
    if (dataStoreKeys) {
        return dataStoreKeys
    }
    try {
        const keys = await get(`/dataStore/${dataStoreNamespace}`)
        dataStoreKeys = Array.isArray(keys) ? keys : []
    } catch (e) {
        if (e && e.status === 404) {
            dataStoreKeys = []
        } else {
            throw e
        }
    }
    return dataStoreKeys
}

/** DataStore helpers — namespace from initApi({ namespace }). */
export async function dsGet(key, fallback = null) {
    const keys = await listDataStoreKeys()
    if (!keys.includes(key)) {
        return fallback
    }
    try {
        return await get(`/dataStore/${dataStoreNamespace}/${key}`)
    } catch (e) {
        if (e.status === 404) {
            dataStoreKeys = (dataStoreKeys || []).filter((k) => k !== key)
            return fallback
        }
        throw e
    }
}

export async function dsSet(key, value) {
    const keys = await listDataStoreKeys()
    if (!keys.includes(key)) {
        const created = await post(`/dataStore/${dataStoreNamespace}/${key}`, value)
        dataStoreKeys = [...keys, key]
        return created
    }
    try {
        return await put(`/dataStore/${dataStoreNamespace}/${key}`, value)
    } catch (e) {
        if (e.status === 404) {
            const created = await post(`/dataStore/${dataStoreNamespace}/${key}`, value)
            dataStoreKeys = [...(dataStoreKeys || []), key]
            return created
        }
        throw e
    }
}

/** DHIS2 tracker UID (11 chars). */
export function newUid() {
    const L = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
    const A = L + '0123456789'
    const r = crypto.getRandomValues(new Uint8Array(11))
    let s = L[r[0] % 52]
    for (let i = 1; i < 11; i++) {
        s += A[r[i] % 62]
    }
    return s
}

export function isoNow() {
    return new Date().toISOString().slice(0, 19)
}

/**
 * Create a dataStore key only if it does not exist yet (POST answers 409 when it does).
 * Returns true when this call created it.
 */
export async function dsCreate(key, value) {
    try {
        await post(`/dataStore/${dataStoreNamespace}/${key}`, value)
        dataStoreKeys = [...new Set([...(dataStoreKeys || []), key])]
        return true
    } catch (e) {
        if (e && e.status === 409) {
            return false
        }
        throw e
    }
}

/** Delete a dataStore key; a missing key is not an error. */
export async function dsDelete(key) {
    try {
        await del(`/dataStore/${dataStoreNamespace}/${key}`)
    } catch (e) {
        if (!e || e.status !== 404) {
            throw e
        }
    }
    dataStoreKeys = (dataStoreKeys || []).filter((k) => k !== key)
}

/**
 * Run fn while holding a dataStore lock key, so two browsers never run the same
 * read-modify-write at once. The key is created atomically (POST); a lock older than
 * ttlMs is treated as abandoned and removed. Returns { ran, value }.
 */
export async function withDataStoreLock(name, fn, { ttlMs = 120000, owner = '', now = () => Date.now() } = {}) {
    const key = `lock-${name}`
    const token = { owner, at: new Date(now()).toISOString(), token: newUid() }
    let got = await dsCreate(key, token)
    if (!got) {
        let held = null
        try {
            held = await get(`/dataStore/${dataStoreNamespace}/${key}`)
        } catch (e) {
            if (!e || e.status !== 404) {
                throw e
            }
        }
        const age = held && held.at ? now() - Date.parse(held.at) : Infinity
        if (!(age < ttlMs)) {
            await dsDelete(key)
            got = await dsCreate(key, token)
        }
    }
    if (!got) {
        return { ran: false, value: undefined }
    }
    try {
        return { ran: true, value: await fn() }
    } finally {
        await dsDelete(key).catch(() => {})
    }
}
