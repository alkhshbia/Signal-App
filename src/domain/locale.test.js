import i18n from '@dhis2/d2-i18n'
import { applyLocaleSettings, languageStorageKey, pickLanguage, readUserChoice } from './locale.js'
import { fmtDate, getTimeZone, localDateInput } from './time.js'

describe('language and time zone (G-07, L-03)', () => {
    it('language order: user choice, DHIS2 locale, configured default, English', () => {
        expect(pickLanguage({ stored: 'ar', userLocale: 'fr', configured: 'en' })).toBe('ar')
        expect(pickLanguage({ stored: '', userLocale: 'fr_FR', configured: 'ar' })).toBe('fr')
        expect(pickLanguage({ userLocale: 'pt', configured: 'ar' })).toBe('ar')
        expect(pickLanguage({ userLocale: 'pt', configured: 'xx' })).toBe('en')
        expect(pickLanguage()).toBe('en')
    })

    it('applies the configured time zone so a late-evening UTC detection counts on the next local day', () => {
        const storage = { getItem: () => '' }
        applyLocaleSettings({ config: { timeZone: 'Asia/Aden', defaultLang: 'en' }, me: {}, storage })
        expect(getTimeZone()).toBe('Asia/Aden')
        expect(localDateInput('2026-12-10T23:30:00')).toBe('2026-12-11')
        applyLocaleSettings({ config: { timeZone: 'America/Bogota' }, me: {}, storage })
        expect(localDateInput('2026-12-11T02:00:00')).toBe('2026-12-10')
        applyLocaleSettings({ config: { timeZone: 'UTC' }, me: {}, storage })
        expect(fmtDate('2026-12-10T23:30:00')).toMatch(/10/)
    })

    it('does not HTML-escape interpolated values (React escapes them)', () => {
        applyLocaleSettings({ config: {}, me: {}, storage: { getItem: () => '' } })
        expect(i18n.t('Next ({{step}}):', { step: 'Close / Complete' })).toBe('Next (Close / Complete):')
    })

    it('namespaces the temporary browser fallback by authenticated user', () => {
        const values = { [languageStorageKey('user-a')]: 'fr', [languageStorageKey('user-b')]: 'ar' }
        const storage = { getItem: (key) => values[key] || '' }
        expect(readUserChoice(storage, 'user-a')).toBe('fr')
        expect(readUserChoice(storage, 'user-b')).toBe('ar')
        expect(readUserChoice(storage, 'user-c')).toBe('')
    })
})
