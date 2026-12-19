/**
 * dhis2-permissions — resolve roles from groups + authorities; gate actions.
 *
 * @example
 * import { resolveRoles, can } from 'dhis2-permissions'
 * const { roles, superuser } = resolveRoles({ me, groupIds, ... })
 * if (can('configure', { roles, superuser, roleFor })) { … }
 */

/**
 * @param {object} opts
 * @param {object} opts.me `/me` payload with authorities + userGroups
 * @param {Record<string,string>} [opts.groupIds] roleKey → userGroup UID
 * @param {Record<string,RegExp>} [opts.groupNamePatterns] roleKey → name regex pending admin review
 * @param {Record<string,string[]>} [opts.authRoles] authority → role keys
 * @param {string} [opts.superuserAuthority='ALL']
 */
export function resolveRoles({
    me,
    groupIds = {},
    groupNamePatterns = {},
    authRoles = {},
    superuserAuthority = 'ALL',
} = {}) {
    const auth = new Set(me?.authorities || [])
    const groups = new Set(
        (me?.userGroups || [])
            .map((group) => group?.id)
            .filter(isDhis2Uid)
    )
    const roles = new Set()
    const superuser = auth.has(superuserAuthority)

    for (const [k, id] of Object.entries(groupIds)) {
        if (isDhis2Uid(id) && (superuser || groups.has(id))) {roles.add(k)}
    }
    for (const g of me?.userGroups || []) {
        for (const [k, re] of Object.entries(groupNamePatterns)) {
            if (re.test(g.name || '')) {roles.add(k)}
        }
    }
    for (const [authority, list] of Object.entries(authRoles)) {
        if (auth.has(authority)) {list.forEach((r) => roles.add(r))}
    }

    return {
        roles,
        superuser,
        authorities: auth,
        canSendEmail: superuser || auth.has('F_SEND_EMAIL'),
    }
}

/** DHIS2 metadata UIDs are 11-character alphanumeric identifiers. */
function isDhis2Uid(value) {
    return typeof value === 'string' && /^[A-Za-z0-9]{11}$/.test(value)
}

/**
 * Read-only preview of explicit group UID mappings and display-name matches.
 * Name matches are surfaced as candidates only; this function never resolves
 * roles or changes authorization behavior.
 */
export function previewGroupMappings({
    userGroups = [],
    groupIds = {},
    groupNamePatterns = {},
} = {}) {
    return userGroups.map((group) => {
        const id = group?.id
        const uidRoles = isDhis2Uid(id)
            ? Object.entries(groupIds)
                .filter(([, mappedId]) => mappedId === id)
                .map(([role]) => role)
            : []
        const nameCandidates = Object.entries(groupNamePatterns)
            .filter(([, pattern]) => {
                if (!(pattern instanceof RegExp)) {return false}
                return new RegExp(pattern.source, pattern.flags).test(group?.name || '')
            })
            .map(([role]) => role)
        return {
            id: typeof id === 'string' ? id : null,
            name: typeof group?.name === 'string' ? group.name : '',
            validUid: isDhis2Uid(id),
            uidRoles,
            nameCandidates,
            unmapped: uidRoles.length === 0 && nameCandidates.length === 0,
        }
    })
}

/**
 * @param {string} action
 * @param {object} ctx
 * @param {Set<string>} ctx.roles
 * @param {boolean} [ctx.superuser]
 * @param {boolean} [ctx.programInstalled] Required for configure/create actions.
 * @param {Record<string,string[]>} ctx.roleFor action → allowed role keys
 */
export function can(action, ctx = {}) {
    if (
        ['configure', 'create'].includes(action) &&
        ctx.programInstalled !== true
    ) {
        return false
    }
    if (ctx.superuser) {return true}
    const roles = ctx.roles instanceof Set ? ctx.roles : new Set()
    return (ctx.roleFor?.[action] || []).some((role) => roles.has(role))
}
