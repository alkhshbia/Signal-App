// G-08: the browser calls only the DHIS2 server (plus the declared tile server), and never writes routes.
const fs = require('fs')
const path = require('path')

jest.mock('./api.js', () => ({ rawRequest: jest.fn(), get: jest.fn(async () => ({ routes: [] })) }))
jest.mock('./config.js', () => ({
    cfg: () => ({ enrichSources: [{ id: 'pubmed', mode: 'direct' }] }),
}))

const ROOT = path.join(__dirname, '..')
function files(dir) {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        const p = path.join(dir, e.name)
        if (e.isDirectory()) {return files(p)}
        return /\.(js|jsx)$/.test(e.name) && !/\.test\./.test(e.name) ? [p] : []
    })
}
const sources = files(ROOT).map((p) => [path.relative(ROOT, p), fs.readFileSync(p, 'utf8')])

describe('external calls (G-08)', () => {
    it('no code fetches an absolute URL from the browser', () => {
        const bad = sources.filter(([, t]) => /\bfetch\(\s*[`'"]https?:/.test(t)).map(([f]) => f)
        expect(bad).toEqual([])
    })

    it('no code creates, edits or deletes a DHIS2 route', () => {
        const bad = sources
            .filter(([, t]) => /\b(post|put|patch|del|remove)\(\s*[`'"]\/routes/.test(t))
            .map(([f]) => f)
        expect(bad).toEqual([])
    })

    it('no screen has a password or API key field', () => {
        const bad = sources.filter(([f, t]) => f.endsWith('.jsx') && /type="password"/.test(t)).map(([f]) => f)
        expect(bad).toEqual([])
    })

    it('every source runs through a route, even when a saved config says direct', () => {
        const { sources: list, routeSpec } = require('./enrich.js')
        expect(list().every((s) => s.mode === 'route')).toBe(true)
        const pub = list().find((s) => s.id === 'pubmed')
        expect(routeSpec(pub)).toMatchObject({ code: 'sig-src-pubmed', url: 'https://eutils.ncbi.nlm.nih.gov/**' })
    })

    it('never runs a disabled source route', async () => {
        const { get, rawRequest } = require('./api.js')
        const { sources: list, routeFetch } = require('./enrich.js')
        get.mockResolvedValueOnce({ routes: [{ id: 'Disabled001', disabled: true }] })
        rawRequest.mockClear()
        await expect(routeFetch(list().find((s) => s.id === 'pubmed'), 'https://eutils.ncbi.nlm.nih.gov/')).rejects.toThrow(/disabled/)
        expect(rawRequest).not.toHaveBeenCalled()
    })

    it('source calls send the Range header and check the reply (2.40 route runner)', async () => {
        const { rawRequest, get } = require('./api.js')
        if (!AbortSignal.timeout) {AbortSignal.timeout = () => undefined}
        const enrich = require('./enrich.js')
        const src = enrich.sources().find((s) => s.id === 'ont')
        get.mockResolvedValue({ routes: [{ id: 'RouteUid001', code: 'sig-src-ont', url: 'https://outbreaknewstoday.com/**' }] })
        rawRequest.mockResolvedValue('<rss><channel></channel></rss>')
        await enrich.routeFetch(src, 'https://outbreaknewstoday.com/feed/')
        expect(rawRequest.mock.calls.at(-1)[3].headers).toEqual({ Range: 'bytes=0-' })
        rawRequest.mockResolvedValue('\ufffd\ufffd\ufffd\ufffdab')
        await expect(enrich.routeFetch(src, 'https://outbreaknewstoday.com/feed/')).rejects.toThrow(/sig-src-ont.*garbled/)
    })
})
