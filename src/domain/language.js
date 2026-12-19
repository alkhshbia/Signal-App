import i18n from '@dhis2/d2-i18n'
import { langCode } from 'dhis2-i18n-kit'

/** Read on demand so language changes apply without reloading the app. */
export function currentLanguage() {
    return langCode(i18n.language)
}
