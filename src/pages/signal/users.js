import { useEffect, useState } from 'react'
import { get } from '../../domain/api.js'
import { IDS } from '../../domain/ids.js'
import { S } from '../../domain/store.js'

let userCache = null

export async function signalUsers() {
    if (userCache) {return userCache}
    try {
        const ids = Object.values(IDS.userGroups).join(',')
        const r = await get(
            `/users?fields=username,displayName&filter=userGroups.id:in:[${ids}]&paging=false`
        )
        userCache = r.users || []
    } catch {
        userCache = []
    }
    if (S.me && !userCache.find((u) => u.username === S.me.username)) {
        userCache.push({
            username: S.me.username,
            displayName: S.me.displayName,
        })
    }
    return userCache
}

export function useSignalUsers() {
    const [users, setUsers] = useState([])
    useEffect(() => {
        let active = true
        signalUsers().then((list) => {
            if (active) {
                setUsers(list)
            }
        })
        return () => {
            active = false
        }
    }, [])
    return users
}

export function clearUserCache() {
    userCache = null
}
