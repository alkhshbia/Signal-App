import fs from 'fs'
import path from 'path'

const root = path.join(__dirname, '..')

const MENU = [
    ['Incoming reports', 'incoming', 'pages/IncomingReportsPage.jsx'],
    ['Signals', 'queues', 'pages/QueuesPage.jsx'],
    ['Events', 'events', 'pages/EventsPage.jsx'],
    ['Alerts', 'alerts', 'pages/AlertsPage.jsx'],
    ['Cases', 'cases', 'pages/CasesPage.jsx'],
    ['Daily cases', 'daily-cases', 'pages/DailyCasesPage.jsx'],
    ['Dashboard', 'dashboard', 'pages/DashboardPage.jsx'],
    ['Trend Analysis', 'trends', 'pages/TrendsPage.jsx'],
    ['Reports', 'reports', 'pages/ReportsPage.jsx'],
    ['Climate', 'climate', 'features/climate/ClimateModulePage.jsx'],
    ['IBS thresholds', 'ibs', 'pages/IbsLibraryPage.jsx'],
    ['Definitions', 'definitions', 'pages/DefinitionsPage.jsx'],
    ['Reporting sites', 'reporting-sites', 'pages/ReportingSitesPage.jsx'],
    ['Partners', 'partners', 'pages/PartnersPage.jsx'],
    ['Communications', 'comms', 'pages/CommsPage.jsx'],
    ['Products', 'products', 'pages/ProductsPage.jsx'],
    ['System M&E', 'system-me', 'pages/SystemMePage.jsx'],
    ['Configuration', 'admin', 'pages/AdminPage.jsx'],
    ['Setup', 'setup', 'pages/SetupPage.jsx'],
    ['Help', 'help', 'pages/HelpPage.jsx'],
]

describe('left menu matches working routes and headings', () => {
    const layout = fs.readFileSync(path.join(root, 'app/Layout.jsx'), 'utf8')
    const app = fs.readFileSync(path.join(root, 'App.jsx'), 'utf8')

    it('groups the menu by the surveillance chain', () => {
        expect(layout).toContain("i18n.t('Surveillance chain')")
        expect(layout).toContain("i18n.t('Case records')")
        expect(layout).toContain("i18n.t('Analysis and reports')")
        expect(layout).toContain("i18n.t('Setup')")
        expect(layout).not.toContain("i18n.t('New signal')")
        expect(layout).not.toContain("i18n.t('Raw signals')")
        expect(layout).not.toContain("i18n.t('EBS triage')")
        expect(layout).not.toContain("i18n.t('IBS triage')")
        expect(layout).not.toContain("to: '/ihr'")
        expect(layout).not.toContain("i18n.t('Investigation')")
    })

    it.each(MENU)('%s opens #%s with a matching heading', (label, route, file) => {
        expect(layout).toContain(`to: '/${route}'`)
        expect(layout).toContain(`i18n.t('${label}')`)
        const routeNeedle =
            route === 'dashboard'
                ? 'path="dashboard/:tab?"'
                : route === 'admin'
                  ? 'path="admin/:tab?"'
                  : `path="${route}"`
        expect(app).toContain(routeNeedle)
        const page = fs.readFileSync(path.join(root, file), 'utf8')
        expect(page).toContain(`i18n.t('${label}')`)
    })

    it('keeps old intake routes and opens a new report from Incoming reports', () => {
        expect(app).toContain('path="new"')
        expect(app).toContain('path="raw"')
        expect(app).toContain('to="/incoming"')
        expect(app).toContain('to="/events"')
        const incoming = fs.readFileSync(
            path.join(root, 'pages/IncomingReportsPage.jsx'),
            'utf8'
        )
        expect(incoming).toContain("i18n.t('New report')")
        expect(incoming).toContain('to="/new"')
        const intake = fs.readFileSync(
            path.join(root, 'pages/IntakePage.jsx'),
            'utf8'
        )
        // B-03: a new report opens the new record
        expect(intake).toContain('navigate(`/signal/${sig.id}`)')
    })
})
