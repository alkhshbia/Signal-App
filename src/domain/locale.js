// Language and time zone at boot and after a configuration save (spec G-07, L-03).
import i18n from '@dhis2/d2-i18n'
import { SUPPORTED_LANGS, langCode, setAppLanguage } from 'dhis2-i18n-kit'
import { setTimeZone } from './time.js'

export const LANG_STORAGE_KEY = 'sig.lang'
export const languageStorageKey = (userId) => (userId ? `${LANG_STORAGE_KEY}.${userId}` : LANG_STORAGE_KEY)

/**
 * React already escapes text it renders, so i18next must not escape interpolated values a
 * second time (that showed "Close &#x2F; Complete" on the signal header). No i18n string is
 * written into the page as HTML.
 */
export function disableDoubleEscaping(instance = i18n) {
    if (instance && instance.options) {
        instance.options.interpolation = { ...(instance.options.interpolation || {}), escapeValue: false }
    }
    // i18next copies the option into its interpolator at init time.
    const interp = instance && instance.services && instance.services.interpolator
    if (interp) {
        interp.escapeValue = false
    }
}
disableDoubleEscaping()
const SUPPORTED = new Set(SUPPORTED_LANGS.map((l) => l.value))

/**
 * Language order: the user's own choice in the app, then the DHIS2 user locale,
 * then the configured default, then English. Unsupported values are skipped.
 */
export function pickLanguage({ stored, userLocale, configured } = {}) {
    for (const v of [stored, userLocale, configured]) {
        if (v && SUPPORTED.has(langCode(v))) {
            return langCode(v)
        }
    }
    return 'en'
}

export function readUserChoice(storage = globalThis.localStorage, userId) {
    try {
        return storage?.getItem(languageStorageKey(userId)) || ''
    } catch {
        return ''
    }
}

/** Time zone used until an administrator sets one: the browser's, else UTC. */
export function browserTimeZone() {
    try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
    } catch {
        return 'UTC'
    }
}

/** Apply the configured time zone and the resolved language. Returns the language. */
export function applyLocaleSettings({ config, me, storage } = {}) {
    disableDoubleEscaping()
    setTimeZone((config && config.timeZone) || browserTimeZone())
    const lang = pickLanguage({
        stored: readUserChoice(storage, me?.id),
        userLocale: me?.settings?.keyUiLocale,
        configured: config?.defaultLang,
    })
    if (langCode(i18n.language) !== lang && typeof i18n.changeLanguage === 'function') {
        i18n.changeLanguage(lang)
    }
    if (globalThis.document?.documentElement) {
        globalThis.document.documentElement.lang = lang
        globalThis.document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
    }
    return lang
}

/** The user picked a language in the app header: remember it and apply it. */
export function chooseLanguage(lang, { userId, storage } = {}) {
    return setAppLanguage(i18n, lang, {
        storageKey: languageStorageKey(userId),
        storage,
    })
}
