jest.mock('react-router-dom', () => ({}))

import { buildMapPopup, buildMapTooltip } from './SignalQueue.jsx'

describe('SignalQueue map popup/tooltip XSS hardening', () => {
    it('renders signal popup links and labels as inert text nodes', () => {
        const xssId = '"><img src=x onerror=alert(1)>'
        const xssKey = '<script>alert("key")</script>'
        const xssHazard = '<svg onload=alert("hazard")>'
        const xssStage = '<iframe src="javascript:alert(1)"></iframe>'

        const node = buildMapPopup(
            [
                {
                    id: xssId,
                    a: { key: xssKey, hazard: 'H', stage: 'S' },
                },
            ],
            {
                optLabelFn: (set) => (set === 'hazard' ? xssHazard : xssStage),
            }
        )

        expect(node.querySelector('script')).toBeNull()
        expect(node.querySelector('img')).toBeNull()
        expect(node.querySelector('svg')).toBeNull()
        expect(node.querySelector('iframe')).toBeNull()

        const link = node.querySelector('a')
        expect(link).not.toBeNull()
        expect(link.getAttribute('href')).toBe(
            `#/signal/${encodeURIComponent(xssId)}`
        )
        expect(link.textContent).toBe(xssKey)
        expect(node.textContent).toContain(xssHazard)
        expect(node.textContent).toContain(xssStage)
    })

    it('truncates popup list at 10 items and appends +N overflow row', () => {
        const items = Array.from({ length: 12 }, (_, i) => ({
            id: `sig-${i}`,
            a: { key: `SIG-${i}`, hazard: 'CHOLERA', stage: 'RAW' },
        }))
        const node = buildMapPopup(items, { optLabelFn: (_, v) => v })
        expect(node.querySelectorAll('a')).toHaveLength(10)
        expect(node.lastChild.textContent).toBe('+2')
    })

    it('renders tooltip organisation unit name as inert text', () => {
        const xssOu = '<img src=x onerror=alert(3)>'
        const node = buildMapTooltip([{ orgUnit: 'ou1' }, { orgUnit: 'ou1' }], {
            ouNameFn: () => xssOu,
        })
        expect(node.querySelector('img')).toBeNull()
        expect(node.textContent).toBe(`2 · ${xssOu}`)
    })
})
