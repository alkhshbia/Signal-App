/**
 * dhis2-i18n-kit — language codes, RTL, document direction for en/fr/ar apps.
 *
 * Pair with `@dhis2/d2-i18n` + platform `i18n extract/generate` for msgids.
 */

export const SUPPORTED_LANGS = [
    { value: 'en', label: 'English', rtl: false },
    { value: 'fr', label: 'Français', rtl: false },
    { value: 'ar', label: 'العربية', rtl: true },
]

export const RTL_LANGS = new Set(
    SUPPORTED_LANGS.filter((l) => l.rtl).map((l) => l.value)
)

/** Normalize `en-GB` / `fr_FR` → `en` / `fr`. */
export function langCode(lang) {
    return String(lang || 'en')
        .split(/[-_]/)[0]
        .toLowerCase() || 'en'
}

export function isRtl(lang) {
    return RTL_LANGS.has(langCode(lang))
}

export function textDirection(lang) {
    return isRtl(lang) ? 'rtl' : 'ltr'
}

/**
 * Apply `lang` + `dir` on `document.documentElement`.
 * @param {string} lang
 * @param {Document} [doc]
 */
export function applyDocumentDirection(lang, doc = globalThis.document) {
    if (!doc || !doc.documentElement) {return}
    const short = langCode(lang)
    doc.documentElement.lang = short
    doc.documentElement.dir = textDirection(short)
}

/**
 * Persist + apply UI language via d2-i18n.
 * @param {object} i18n `@dhis2/d2-i18n` instance
 * @param {string} lang
 * @param {{ storageKey?: string, storage?: Storage }} [opts]
 */
export function setAppLanguage(i18n, lang, opts = {}) {
    const short = langCode(lang)
    if (i18n && typeof i18n.changeLanguage === 'function') {
        i18n.changeLanguage(short)
    }
    applyDocumentDirection(short)
    const key = opts.storageKey || 'app.lang'
    const storage = opts.storage || globalThis.localStorage
    try {
        storage?.setItem(key, short)
    } catch {
        /* private mode */
    }
    return short
}

export function readStoredLanguage(opts = {}) {
    const key = opts.storageKey || 'app.lang'
    const storage = opts.storage || globalThis.localStorage
    try {
        return langCode(storage?.getItem(key) || opts.fallback || 'en')
    } catch {
        return langCode(opts.fallback || 'en')
    }
}
