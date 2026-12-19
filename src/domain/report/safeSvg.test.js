import { safeSvgNode } from './safeSvg.js'

describe('safeSvgNode (G-09)', () => {
    it('keeps chart markup and drops scripts, handlers and external links', () => {
        const node = safeSvgNode(
            '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(2)</script><rect width="5" onclick="alert(3)"/><a href="javascript:alert(4)"><text>ok</text></a><foreignObject><img src="x" onerror="alert(5)"/></foreignObject></svg>'
        )
        const html = node.outerHTML
        expect(html).toContain('<rect')
        expect(html).toContain('ok')
        expect(html).not.toMatch(/alert|script|onload|onclick|foreignObject|javascript/i)
    })

    it('drops style, animation elements, and style attributes on root and children', () => {
        const node = safeSvgNode(
            '<svg xmlns="http://www.w3.org/2000/svg" style="background:url(https://evil.example/a)"><style>@import url(https://evil.example/b);</style><rect width="5" style="fill:url(https://evil.example/c)"><animateTransform attributeName="transform" type="rotate"/><animateMotion path="M0,0 L10,10"><mpath href="#p"/></animateMotion><discard begin="1s"/></rect></svg>'
        )
        const html = node.outerHTML
        expect(html).toContain('<rect')
        expect(html).not.toMatch(
            /<style|@import|style=|animateTransform|animateMotion|mpath|discard|evil\.example/i
        )
    })

    it('refuses something that is not an SVG', () => {
        expect(safeSvgNode('<img src=x onerror=alert(1)>')).toBeNull()
        expect(safeSvgNode('')).toBeNull()
    })
})
