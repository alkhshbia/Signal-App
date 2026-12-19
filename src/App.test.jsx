describe('Signal management package', () => {
    it('declares the expected app identity in d2.config', () => {
        const config = require('../d2.config.js')
        expect(config.name).toBe('signal-management')
        expect(config.dataStoreNamespace).toBe('signal-mgmt')
        expect(config.minDHIS2Version).toBe('2.40')
        expect(config.customAuthorities).toContain('SIGNAL_MGMT_ADMIN')
        expect(config.entryPoints.app).toMatch(/App\.jsx$/)
    })

    it('exposes DataEngine helpers via domain api', async () => {
        const api = await import('./domain/api.js')
        expect(typeof api.initApi).toBe('function')
        expect(typeof api.dsGet).toBe('function')
        expect(typeof api.trackerImport).toBe('function')
        expect(api.NS).toBe('signal-mgmt')
    })

    it('exports the shared dhis2-app-kit surface', async () => {
        const kit = await import('dhis2-app-kit')
        expect(typeof kit.initApi).toBe('function')
        expect(typeof kit.useToast).toBe('function')
        expect(typeof kit.PageHeader).toBe('function')
        expect(typeof kit.LoadingMask).toBe('function')
        expect(typeof kit.EmptyState).toBe('function')
        expect(typeof kit.compute717).toBe('function')
        expect(typeof kit.evaluate).toBe('function')
        expect(typeof kit.resolveRoles).toBe('function')
        expect(typeof kit.resolveTrackerOuScope).toBe('function')
        expect(typeof kit.withTrackerOuScope).toBe('function')
        expect(typeof kit.exists).toBe('function')
        expect(typeof kit.findById).toBe('function')
        expect(typeof kit.getOrNull).toBe('function')
    })

    it('app version is 2.2.1', () => {
        const pkg = require('../package.json')
        expect(pkg.version).toBe('2.2.1')
    })

    it('declares Cases program and Alerts user group UIDs', () => {
        const { IDS } = require('./domain/ids.js')
        expect(IDS.cases.program).toBe('KYk3OLY4a7r')
        expect(IDS.cases.des.outcome).toBeTruthy()
        expect(IDS.cases.des.labResult).toBeTruthy()
        expect(IDS.cases.des.classification).toBeTruthy()
        expect(IDS.userGroups.alerts).toBe('Xh7Eh4LWmcK')
    })

    it('resolves all seven application roles through explicit group UIDs', async () => {
        const { IDS } = require('./domain/ids.js')
        const { resolveRoles } = await import('dhis2-permissions')
        const userGroups = Object.values(IDS.userGroups).map((id) => ({ id }))
        const { roles } = resolveRoles({
            me: { userGroups },
            groupIds: IDS.userGroups,
        })
        expect(Object.keys(IDS.userGroups)).toHaveLength(7)
        expect(
            Object.values(IDS.userGroups).every((id) =>
                /^[A-Za-z0-9]{11}$/.test(id)
            )
        ).toBe(true)
        expect([...roles].sort()).toEqual(Object.keys(IDS.userGroups).sort())
    })
})
