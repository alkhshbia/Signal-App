jest.mock('./api.js', () => ({ get: jest.fn(), exists: jest.fn() }))
jest.mock('./programProbe.js', () => ({
    probeProgram: jest.fn(async () => ({ status: 'INSTALLED' })),
    PROGRAM_PROBE_STATUS: { INSTALLED: 'INSTALLED' },
}))

import { get } from './api.js'
import { IDS } from './ids.js'
import { S, can, loadSession } from './store.js'

const meWith = (groups, authorities = []) => ({ id: 'u', username: 'u', authorities, userGroups: groups, organisationUnits: [] })

describe('access defaults (B-04, B-05)', () => {
    it('a group whose name looks like "Signal managers" but whose UID is different grants nothing', async () => {
        get.mockResolvedValueOnce(meWith([{ id: 'abcdefghijk', name: 'Signal managers' }]))
        await loadSession()
        expect(S.roles.has('managers')).toBe(false)
        expect(can('reopen')).toBe(false)
    })

    it('the managers group by UID grants scan and reopen but not Configuration', async () => {
        get.mockResolvedValueOnce(meWith([{ id: IDS.userGroups.managers, name: 'x' }]))
        await loadSession()
        expect(can('reopen')).toBe(true)
        expect(can('scan')).toBe(true)
        expect(can('configure')).toBe(false)
    })

    it('the admins group by UID, or the admin authority, grants Configuration', async () => {
        get.mockResolvedValueOnce(meWith([{ id: IDS.userGroups.admins, name: 'x' }]))
        await loadSession()
        expect(can('configure')).toBe(true)
        get.mockResolvedValueOnce(meWith([], ['SIGNAL_MGMT_ADMIN']))
        await loadSession()
        expect(can('configure')).toBe(true)
    })

    it('alerts operators can open the lists and dashboard', async () => {
        get.mockResolvedValueOnce(meWith([{ id: IDS.userGroups.alerts, name: 'x' }]))
        await loadSession()
        expect(can('dashboard')).toBe(true)
    })
})
