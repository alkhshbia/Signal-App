import { renderToString } from 'react-dom/server'
import AlertsPage from './AlertsPage.jsx'
import EventsPage from './EventsPage.jsx'
import IncomingReportsPage from './IncomingReportsPage.jsx'
import QueuesPage from './QueuesPage.jsx'

const mockState = {
    me: { username: 'amina' },
    signals: [],
    users: [],
    ous: new Map(),
}
const mockApp = { signalsLoaded: true }

jest.mock('../app/AppProvider.jsx', () => ({
    useApp: () => ({
        S: mockState,
        version: 1,
        can: () => true,
        refreshSignals: jest.fn(),
        signalsLoaded: mockApp.signalsLoaded,
        ensureSignals: jest.fn(() => Promise.resolve()),
    }),
}))
jest.mock('../domain/config.js', () => {
    const actual = jest.requireActual('../domain/config.js')
    return { ...actual, cfg: () => actual.defaultConfig() }
})
jest.mock('react-router-dom', () => ({
    Link: ({ to, children }) => <a href={String(to)}>{children}</a>,
    useNavigate: () => jest.fn(),
    useSearchParams: () => [new URLSearchParams(), jest.fn()],
    useLocation: () => ({ pathname: '/', search: '' }),
}))
jest.mock('../domain/charts.js', () => ({ loadGeo: jest.fn(() => Promise.resolve()) }))

const html = (el) => renderToString(el)

describe('list pages share the queue tools (L-04)', () => {
    it.each([
        ['Signals', QueuesPage],
        ['Events', EventsPage],
        ['Incoming', IncomingReportsPage],
        ['Alerts', AlertsPage],
    ])('%s page renders the queue chips', (_, Page) => {
        const out = html(<Page />)
        expect(out).toContain('Assigned to me')
        expect(out).toContain('Overdue')
    })

    it('lists offer row selection for bulk actions (B-01a)', () => {
        mockState.signals = [
            { id: 'A1', orgUnit: 'OU', enrolledAt: '2026-12-01T08:00:00', a: { key: 'SIG-A1', stage: 'TRIAGE', list: 'INCOMING' }, events: [] },
        ]
        const out = html(<IncomingReportsPage />)
        mockState.signals = []
        expect(out).toContain('Select all on this page')
        expect(out).toContain('Select SIG-A1')
    })

    it('does not claim empty queues while the full set is still loading (G-13)', () => {
        mockApp.signalsLoaded = false
        try {
            const out = html(<QueuesPage />)
            expect(out).toContain('Loading signals…')
            expect(out).not.toContain('No signals match these filters.')
            expect(out.replace(/<!-- -->/g, '')).toContain('Overdue (…)')
        } finally {
            mockApp.signalsLoaded = true
        }
    })
})
