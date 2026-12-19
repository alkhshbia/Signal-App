/** Immutable-ish nested path setter for admin draft config. */
export function setPath(obj, path, value) {
    const parts = path.split('.')
    const root = Array.isArray(obj) ? [...obj] : { ...obj }
    let cur = root
    let src = obj
    for (let i = 0; i < parts.length - 1; i++) {
        const p = parts[i]
        const nextSrc = src?.[p]
        const clone = Array.isArray(nextSrc)
            ? [...nextSrc]
            : { ...(nextSrc || {}) }
        cur[p] = clone
        cur = clone
        src = nextSrc
    }
    cur[parts[parts.length - 1]] = value
    return root
}

/** Labels match the Configuration tab strip. */
export const ADMIN_TABS = [
    { id: 'general', label: 'General' },
    { id: 'hazards', label: 'Hazards & sectors' },
    { id: 'sla', label: 'Timeliness' },
    { id: 'definitions', label: 'Signal definitions' },
    { id: 'ibs', label: 'Threshold rules (IBS)' },
    { id: 'risk', label: 'Risk tools' },
    { id: 's717', label: '7-1-7' },
    { id: 'contacts', label: 'Contacts' },
    { id: 'templates', label: 'Email templates' },
    { id: 'rules', label: 'Notification rules' },
    { id: 'ai', label: 'AI' },
    { id: 'sources', label: 'Sources' },
    { id: 'eios', label: 'EIOS' },
    { id: 'users', label: 'Users & roles' },
    { id: 'history', label: 'History' },
]
