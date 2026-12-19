# dhis2-i18n-kit

Locale helpers for DHIS2 App Platform apps targeting **English, French, and Arabic** (RTL).

Works alongside `@dhis2/d2-i18n` — this package does not ship message catalogs.

## Usage

```js
import {
  SUPPORTED_LANGS,
  setAppLanguage,
  readStoredLanguage,
  isRtl,
  textDirection,
} from 'dhis2-i18n-kit'
import i18n from '@dhis2/d2-i18n'

const lang = readStoredLanguage({ storageKey: 'sig.lang', fallback: i18n.language })
setAppLanguage(i18n, lang, { storageKey: 'sig.lang' })

<div dir={textDirection(lang)}>{…}</div>
```
