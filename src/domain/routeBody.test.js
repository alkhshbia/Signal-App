import { TextDecoder as NodeTextDecoder } from 'node:util'
import { checkRouteText, looksBinary, ROUTE_REQUEST_HEADERS } from './routeBody.js'

// First bytes of the Bing News reply as the DHIS2 2.40.1 route runner returned it on 2026-12-17 (upstream zstd,
// turned into text by the runner): the compressed data is already replaced by U+FFFD.
const LIVE_GARBLED = new NodeTextDecoder().decode(
    new Uint8Array([
        27, 115, 34, 17, 213, 172, 30, 0, 52, 82, 22, 239, 191, 189, 239, 191, 189, 239, 191, 189, 239, 191, 189, 239, 191, 189, 89,
        85, 239, 191, 189, 239, 191, 189, 122, 17, 126, 28, 105, 239, 191, 189, 61, 239, 191, 189, 239, 191, 189, 127, 239, 191, 189,
        239, 191, 189, 33, 239, 191, 189, 2, 239, 191, 189, 78, 239, 191, 189, 239, 191, 189, 15, 58, 239, 191, 189, 4, 85, 53, 239,
        191, 189, 239, 191, 189, 102, 85, 239, 191, 189, 104,
    ])
)
const RSS = '<?xml version="1.0"?><rss><channel><item><title>Cholera – Sana’a</title></item></channel></rss>'

describe('route replies (2.40 route runner)', () => {
    it('asks the upstream for the whole body, which it then sends uncompressed', () => {
        expect(ROUTE_REQUEST_HEADERS).toEqual({ Range: 'bytes=0-' })
    })
    it('passes a readable reply through', () => {
        expect(checkRouteText(RSS, 'sig-src-ont')).toBe(RSS)
        expect(checkRouteText('', 'sig-src-ont')).toBe('')
    })
    it('refuses the real garbled reply with a clear message naming the route', () => {
        expect(looksBinary(LIVE_GARBLED)).toBe(true)
        expect(() => checkRouteText(LIVE_GARBLED, 'sig-src-bing')).toThrow(/sig-src-bing.*garbled/)
    })
    it('tells text from binary', () => {
        expect(looksBinary(RSS)).toBe(false)
        expect(looksBinary('\u0001\u0002\ufffd\ufffdab')).toBe(true)
    })
})
