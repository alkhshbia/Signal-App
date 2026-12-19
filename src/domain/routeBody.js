// DHIS2 2.40 route runner: when the upstream site answers with a compressed reply (br, zstd, gzip), the runner turns the
// compressed bytes into text before it reaches the browser, so the data is already lost (U+FFFD replacement characters)
// and cannot be decoded here. The route's own Accept-Encoding header does not change this, because the runner passes
// the browser's header on. A Range request makes these sites send the reply uncompressed, so source calls send it.

/** Header sent on every source call through a route (asks the upstream for the whole body, uncompressed). */
export const ROUTE_REQUEST_HEADERS = Object.freeze({ Range: 'bytes=0-' })

/** True when text is mostly unreadable: replacement or control characters. */
export function looksBinary(text) {
    const s = String(text || '').slice(0, 2000)
    if (!s) {
        return false
    }
    let bad = 0
    for (const ch of s) {
        const c = ch.charCodeAt(0)
        if (c === 0xfffd || (c < 32 && c !== 9 && c !== 10 && c !== 13)) {
            bad++
        }
    }
    return bad / s.length > 0.05
}

/** Return the reply text, or throw a clear error when it came back garbled. */
export function checkRouteText(text, routeCode = '') {
    const s = typeof text === 'string' ? text : JSON.stringify(text)
    if (looksBinary(s)) {
        throw new Error(
            `the reply from route ${routeCode || '(source)'} is garbled: this DHIS2 server passed a compressed reply on as text. ` +
                'Choose another source, or ask a DHIS2 administrator whether this server can be updated.'
        )
    }
    return s
}
