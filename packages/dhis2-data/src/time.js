// Time helpers: stored in UTC, shown in the configured zone.
import i18n from '@dhis2/d2-i18n'

let TZ = 'UTC'

export function setTimeZone(tz) {
    try {
        new Intl.DateTimeFormat('en', { timeZone: tz })
        TZ = tz
    } catch {
        TZ = 'UTC'
    }
}

export function getTimeZone() {
    return TZ
}

export function parseUtc(v) {
    if (!v) return null
    if (v instanceof Date) return v
    let s = String(v)
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) s += 'T00:00:00'
    if (!/[zZ]|[+-]\d{2}:?\d{2}$/.test(s)) s += 'Z'
    const d = new Date(s)
    return isNaN(d) ? null : d
}

export function utcStamp(d = new Date()) {
    return d.toISOString().slice(0, 23)
}

export function fmtDate(v) {
    const d = parseUtc(v)
    if (!d) return ''
    const lang = (i18n.language || 'en').split(/[-_]/)[0] || 'en'
    return new Intl.DateTimeFormat(lang, {
        timeZone: TZ,
        year: 'numeric',
        month: 'short',
        day: '2-digit',
    }).format(d)
}

export function fmtDateTime(v) {
    const d = parseUtc(v)
    if (!d) return ''
    const lang = (i18n.language || 'en').split(/[-_]/)[0] || 'en'
    return new Intl.DateTimeFormat(lang, {
        timeZone: TZ,
        year: 'numeric',
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
    }).format(d)
}

export function localDateInput(v) {
    // yyyy-mm-dd in display zone
    const d = parseUtc(v) || new Date()
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: TZ,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(d)
}

export function addDays(ymd, n) {
    if (!ymd) {
        return null
    }
    const d = new Date(`${ymd}T12:00:00`)
    d.setDate(d.getDate() + n)
    return localDateInput(d)
}

/** Monday of the ISO week containing ymd. */
export function weekStartOf(ymd = localDateInput(new Date())) {
    const d = new Date(`${String(ymd).slice(0, 10)}T12:00:00`)
    const day = d.getDay() // 0 Sun … 6 Sat
    const diff = day === 0 ? -6 : 1 - day
    d.setDate(d.getDate() + diff)
    return localDateInput(d)
}

export function fmtDuration(hours) {
    if (hours === null || hours === undefined || isNaN(hours)) return ''
    const neg = hours < 0
    const a = Math.abs(hours)
    const s =
        a >= 48
            ? `${Math.round(a / 24)} ${i18n.t('days')}`
            : a >= 1
              ? `${Math.round(a)} ${i18n.t('h')}`
              : `${Math.round(a * 60)} ${i18n.t('min')}`
    return neg ? '-' + s : s
}
