import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { resolveRoles, can, previewGroupMappings } from './index.js'

describe('dhis2-permissions', () => {
    it('resolveRoles merges group UIDs, name patterns, and authorities', () => {
        const { roles, superuser } = resolveRoles({
            me: {
                authorities: ['SIGNAL_MGMT_VIEWER'],
                userGroups: [{ id: 'ABCDEFGHIJK', name: 'Signal Managers' }],
            },
            groupIds: { triage: 'LMNOPQRSTUV' },
            groupNamePatterns: { managers: /managers/i },
            authRoles: { SIGNAL_MGMT_VIEWER: ['viewers'] },
        })
        assert.equal(superuser, false)
        assert.ok(roles.has('managers'))
        assert.ok(roles.has('viewers'))
        assert.equal(roles.has('triage'), false)
    })

    it('can respects superuser, roleFor, and installation scope', () => {
        const roleFor = { configure: ['admins'], create: ['reporters'] }
        assert.equal(
            can('configure', {
                roles: new Set(['reporters']),
                roleFor,
                programInstalled: true,
            }),
            false
        )
        assert.equal(can('configure', { roles: new Set(['admins']), roleFor }), false)
        assert.equal(can('create', { roles: new Set(['reporters']), roleFor }), false)
        assert.equal(
            can('create', {
                roles: new Set(['reporters']),
                roleFor,
                programInstalled: true,
            }),
            true
        )
        assert.equal(
            can('configure', {
                roles: new Set(),
                superuser: true,
                roleFor,
                programInstalled: true,
            }),
            true
        )
        assert.equal(
            can('configure', {
                roles: new Set(),
                superuser: true,
                roleFor,
                programInstalled: false,
            }),
            false
        )
        assert.equal(
            can('configure', {
                roles: new Set(),
                roleFor,
                programInstalled: true,
                softGate: () => true,
            }),
            false
        )
    })

    it('ignores malformed user-group UIDs and mappings', () => {
        const { roles } = resolveRoles({
            me: {
                userGroups: [
                    { id: 'ABCDEFGHIJK', name: 'Other' },
                    { id: 'not-a-uid', name: 'Signal Managers' },
                ],
            },
            groupIds: { viewers: 'ABCDEFGHIJK', reporters: 'bad-id' },
        })
        assert.equal(roles.has('viewers'), true)
        assert.equal(roles.has('reporters'), false)
    })

    it('previews UID mappings and name candidates without changing inputs', () => {
        const groups = [
            { id: 'ABCDEFGHIJK', name: 'Health Managers' },
            { id: 'LMNOPQRSTUV', name: 'Other group' },
            { id: 'bad-id', name: 'No match' },
        ]
        const before = structuredClone(groups)
        const globalPattern = /managers/gi
        globalPattern.lastIndex = 3
        const result = previewGroupMappings({
            userGroups: groups,
            groupIds: { triage: 'ABCDEFGHIJK', reports: 'ABCDEFGHIJK' },
            groupNamePatterns: { nameMatchedManagers: globalPattern, unmatched: /never/ },
        })
        assert.deepEqual(result, [
            { id: 'ABCDEFGHIJK', name: 'Health Managers', validUid: true,
                uidRoles: ['triage', 'reports'], nameCandidates: ['nameMatchedManagers'], unmapped: false },
            { id: 'LMNOPQRSTUV', name: 'Other group', validUid: true,
                uidRoles: [], nameCandidates: [], unmapped: true },
            { id: 'bad-id', name: 'No match', validUid: false,
                uidRoles: [], nameCandidates: [], unmapped: true },
        ])
        assert.deepEqual(groups, before)
        assert.equal(globalPattern.lastIndex, 3)
    })
})
