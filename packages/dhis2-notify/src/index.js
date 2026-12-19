/**
 * dhis2-notify — template render, email + inbox send, SMTP check.
 * Requires `initApi` from dhis2-data.
 */

import { get, post, rawRequest } from 'dhis2-data'
export {
    sanitizeHtml,
    isHtml,
    textToHtml,
    htmlToText,
    emailHtml,
} from './richtext.js'

const escH = (v) =>
    String(v ?? '').replace(
        /[&<>"]/g,
        (c) =>
            ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])
    )

/**
 * Replace `{{ placeholders }}` in a template string.
 * @param {string} text
 * @param {Record<string, unknown>} vars
 * @param {{ html?: boolean }} [opts]
 */
export function renderTemplate(text, vars, { html = false } = {}) {
    return String(text || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k) => {
        if (vars[k] === undefined) {
            return m
        }
        if (!html) {
            return vars[k]
        }
        if (k === 'link') {
            const raw = String(vars[k] ?? '').trim()
            if (/^https?:\/\//i.test(raw)) {
                return `<a href="${escH(raw)}">${escH(vars[k])}</a>`
            }
        }
        return escH(vars[k])
    })
}

export const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Collect unique valid emails from a mixed list. */
export function collectEmails(...lists) {
    const out = new Set()
    for (const list of lists) {
        for (const e of list || []) {
            const s = String(e || '')
                .trim()
                .toLowerCase()
            if (emailRe.test(s)) {out.add(s)}
        }
    }
    return [...out]
}

/**
 * Send via DHIS2 `/email/notification` (form-urlencoded body).
 */
export async function sendEmail(emails, subject, message) {
    if (!emails.length) {return { sent: 0 }}
    const body = new URLSearchParams()
    emails.forEach((e) => body.append('recipients', e))
    body.set('subject', subject)
    body.set('message', message)
    await rawRequest('POST', '/email/notification', body, {
        contentType: 'application/x-www-form-urlencoded',
        headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Accept: 'application/json',
        },
    })
    return { sent: emails.length }
}

/** DHIS2 message conversation (inbox). */
export async function sendInbox(users, subject, text) {
    if (!users.length) {return}
    await post('/messageConversations', {
        subject: String(subject).slice(0, 255),
        text,
        users: users.map((u) => ({ id: u.id })),
    })
}

export async function smtpConfigured() {
    try {
        const s = await get('/systemSettings?key=keyEmailHostName')
        return !!(s && s.keyEmailHostName)
    } catch {
        return null
    }
}

/**
 * Fetch users of a user group by UID.
 */
export async function usersOfGroup(groupId) {
    try {
        const g = await get(
            `/userGroups/${groupId}?fields=users[id,username,displayName,email]`
        )
        return g.users || []
    } catch {
        return []
    }
}

/**
 * Lookup users by username list.
 */
export async function usersByName(names) {
    if (!names.length) {return []}
    try {
        const r = await get(
            `/users?fields=id,username,displayName,email&filter=username:in:[${names
                .map(encodeURIComponent)
                .join(',')}]&paging=false`
        )
        return r.users || []
    } catch {
        return []
    }
}
