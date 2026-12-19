// Turn an SVG string into a DOM node without innerHTML (spec G-09): parsed as XML, then scripts,
// foreign content, event handlers and non-local links are removed.
const BLOCKED = new Set([
    'script',
    'foreignobject',
    'iframe',
    'object',
    'embed',
    'use',
    'animate',
    'set',
    'handler',
    'listener',
    'style',
    'animatetransform',
    'animatemotion',
    'mpath',
    'discard',
])

const stripUnsafeAttributes = (el) => {
    for (const at of [...el.attributes]) {
        const n = at.name.toLowerCase()
        const v = at.value.trim().toLowerCase()
        if (
            n.startsWith('on') ||
            n === 'style' ||
            ((n === 'href' || n === 'xlink:href' || n.endsWith(':href')) &&
                !v.startsWith('#'))
        ) {
            el.removeAttribute(at.name)
        }
    }
}

export function safeSvgNode(str, doc = globalThis.document) {
    if (!str || typeof DOMParser === 'undefined') {return null}
    const parsed = new DOMParser().parseFromString(String(str), 'image/svg+xml')
    const root = parsed.documentElement
    if (!root || root.nodeName.toLowerCase() !== 'svg' || parsed.getElementsByTagName('parsererror').length) {return null}
    const walk = (node) => {
        for (const ch of [...node.children]) {
            const name = (ch.localName || ch.nodeName).toLowerCase()
            if (BLOCKED.has(name)) {
                ch.remove()
                continue
            }
            stripUnsafeAttributes(ch)
            walk(ch)
        }
    }
    stripUnsafeAttributes(root)
    walk(root)
    return doc ? doc.importNode(root, true) : root
}
