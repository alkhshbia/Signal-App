jest.mock('react-router-dom', () => ({ NavLink: () => null, Outlet: () => null, useLocation: () => ({}) }))

import { visibleNavGroups } from './Layout.jsx'

const paths = (groups) => groups.flatMap((g) => g.items.map((i) => i.to))

describe('menu by role (B-07)', () => {
    it('a viewer sees lists and analysis but not Configuration', () => {
        const p = paths(visibleNavGroups((a) => a === 'dashboard'))
        expect(p).toContain('/incoming')
        expect(p).toContain('/dashboard')
        expect(p).not.toContain('/admin')
        expect(p).toEqual(expect.arrayContaining(['/setup', '/help']))
    })

    it('a user with no role still sees Setup and Help', () => {
        expect(paths(visibleNavGroups(() => false))).toEqual(['/setup', '/help'])
    })

    it('an admin sees Configuration', () => {
        expect(paths(visibleNavGroups(() => true))).toContain('/admin')
    })
})
