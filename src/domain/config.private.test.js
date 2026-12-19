// App Hub review: contacts and typed rule addresses are kept out of the shared config key.
const mockStore = new Map()
const mockPosts = []
let mockDenyPrivate = false
jest.mock('./api.js', () => ({
    NS: 'signal-mgmt',
    dsGet: jest.fn(async (k, fb) => {
        if (k === 'contacts' && mockDenyPrivate) {
            const e = new Error('forbidden')
            e.status = 403
            throw e
        }
        return mockStore.has(k)
            ? JSON.parse(JSON.stringify(mockStore.get(k)))
            : fb
    }),
    dsSet: jest.fn(async (k, v) => {
        mockStore.set(k, JSON.parse(JSON.stringify(v)))
    }),
    get: jest.fn(async (path) =>
        path.endsWith('/contacts/metaData') ? { id: 'keyUid12345' } : {}
    ),
    post: jest.fn(async (path, body) => {
        mockPosts.push({ path, body })
        return {}
    }),
    withDataStoreLock: jest.fn(async (name, fn) => ({
        ran: true,
        value: await fn(),
    })),
}))

import { cfg, loadConfig, saveConfig } from './config.js'
import { IDS } from './ids.js'

const legacy = () => ({
    rev: 4,
    updatedAt: 'a',
    contacts: [{ id: 'c1', name: 'Focal point', email: 'focal@example.org' }],
    rules: [
        {
            id: 'r_new',
            enabled: true,
            trigger: 'CREATED',
            templateId: 'tpl_new',
            emails: 'typed@example.org',
        },
    ],
})

describe('contacts are stored apart from the shared config', () => {
    beforeEach(() => {
        mockStore.clear()
        mockPosts.length = 0
        mockDenyPrivate = false
    })

    it('moves contacts and typed addresses out of config and its history on save', async () => {
        mockStore.set('config', legacy())
        mockStore.set('config-history', [legacy()])
        await loadConfig()
        expect(cfg().contacts).toHaveLength(1)
        await saveConfig(JSON.parse(JSON.stringify(cfg())), 'admin')

        const shared = JSON.stringify([
            mockStore.get('config'),
            mockStore.get('config-history'),
        ])
        expect(shared).not.toMatch(/example\.org/)
        expect(mockStore.get('contacts').contacts[0].email).toBe(
            'focal@example.org'
        )
        expect(mockStore.get('contacts').ruleEmails.r_new).toBe(
            'typed@example.org'
        )
        // The app still sees them after the save and after a reload.
        expect(cfg().contacts).toHaveLength(1)
        await loadConfig()
        expect(cfg().contacts[0].email).toBe('focal@example.org')
        expect(cfg().rules[0].emails).toBe('typed@example.org')
    })

    it('limits the contacts key to the SIG notification groups, with no public access', async () => {
        await loadConfig()
        const saved = await saveConfig(
            JSON.parse(JSON.stringify(cfg())),
            'admin'
        )
        expect(saved._privateSharing).toBe('ok')
        expect(mockPosts).toHaveLength(1)
        expect(mockPosts[0].path).toBe('/sharing?type=dataStore&id=keyUid12345')
        const obj = mockPosts[0].body.object
        expect(obj.publicAccess).toBe('--------')
        expect(obj.userGroupAccesses.map((g) => g.id).sort()).toEqual(
            [
                IDS.userGroups.triage,
                IDS.userGroups.assessors,
                IDS.userGroups.managers,
                IDS.userGroups.admins,
            ].sort()
        )
        expect(obj.userGroupAccesses.map((g) => g.id)).not.toContain(
            IDS.userGroups.reporters
        )
    })

    it('a user who cannot read the contacts key sees none and never overwrites them', async () => {
        mockStore.set('config', { rev: 1, updatedAt: 'a' })
        mockStore.set('contacts', {
            contacts: [{ id: 'c1', email: 'focal@example.org' }],
            ruleEmails: {},
        })
        mockDenyPrivate = true
        await loadConfig()
        expect(cfg().contacts).toEqual([])
        await saveConfig(JSON.parse(JSON.stringify(cfg())), 'manager')
        expect(mockStore.get('contacts').contacts).toHaveLength(1)
        expect(mockPosts).toHaveLength(0)
    })
})
