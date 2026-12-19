import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
    langCode,
    isRtl,
    textDirection,
    SUPPORTED_LANGS,
    setAppLanguage,
} from './index.js'

describe('dhis2-i18n-kit', () => {
    it('normalizes locale tags', () => {
        assert.equal(langCode('en-GB'), 'en')
        assert.equal(langCode('fr_FR'), 'fr')
        assert.equal(langCode('ar'), 'ar')
    })

    it('marks Arabic as RTL', () => {
        assert.equal(isRtl('ar'), true)
        assert.equal(textDirection('ar'), 'rtl')
        assert.equal(textDirection('en'), 'ltr')
    })

    it('lists en/fr/ar', () => {
        assert.deepEqual(
            SUPPORTED_LANGS.map((l) => l.value),
            ['en', 'fr', 'ar']
        )
    })

    it('setAppLanguage calls changeLanguage', () => {
        let seen = ''
        setAppLanguage(
            { changeLanguage: (l) => { seen = l } },
            'ar-SA',
            { storage: { setItem() {}, getItem() { return null } } }
        )
        assert.equal(seen, 'ar')
    })
})
