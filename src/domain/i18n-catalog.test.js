/**
 * Fail when a key-like i18n.t('…') / t('…') call has no en.pot msgid,
 * or when the English msgstr is still the raw key (untranslated).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = process.cwd()
const SRC = join(ROOT, 'src')
const POT = join(ROOT, 'i18n/en.pot')
const ENGLISH_TRANSLATIONS = JSON.parse(
    readFileSync(join(SRC, 'catalogs/en/translations.json'), 'utf8')
)

function parsePot(text) {
    const map = new Map()
    let id = null
    let str = null
    const flush = () => {
        if (id !== null) {
            map.set(id, str ?? '')
        }
        id = null
        str = null
    }
    for (const line of text.split('\n')) {
        const mid = line.match(/^msgid "(.*)"\s*$/)
        const mstr = line.match(/^msgstr "(.*)"\s*$/)
        if (mid) {
            if (id !== null) {
                flush()
            }
            id = mid[1].replace(/\\n/g, '\n').replace(/\\"/g, '"')
        } else if (mstr) {
            str = mstr[1].replace(/\\n/g, '\n').replace(/\\"/g, '"')
        } else if (!line.trim()) {
            flush()
        }
    }
    flush()
    map.delete('')
    return map
}

function walkKeys(dir, keys = new Set()) {
    for (const name of readdirSync(dir)) {
        if (name === 'catalogs' || name === 'locales') {
            continue
        }
        const p = join(dir, name)
        if (statSync(p).isDirectory()) {
            walkKeys(p, keys)
            continue
        }
        if (!/\.(js|jsx)$/.test(name) || name.endsWith('.test.js') || name.endsWith('.test.jsx')) {
            continue
        }
        const text = readFileSync(p, 'utf8')
        for (const m of text.matchAll(
            /\b(?:i18n\.t|t)\(\s*['"]([a-z][a-zA-Z0-9_]*)['"]/g
        )) {
            keys.add(m[1])
        }
        if (/i18n\.t\(\s*`tpl_\$\{/.test(text) || /t\('tpl_' \+/.test(text)) {
            for (const k of [
                'executive',
                'operational',
                'synthesis',
                'performance',
                'ear',
                'signal',
                'qira',
                'bulletin',
            ]) {
                keys.add(`tpl_${k}`)
            }
        }
    }
    return keys
}

describe('i18n catalog coverage', () => {
    const catalog = parsePot(readFileSync(POT, 'utf8'))
    const keys = walkKeys(SRC)

    it('en.pot has translated msgstr for every key-like t() call', () => {
        const missing = []
        const identity = []
        for (const key of [...keys].sort()) {
            // Incomplete concat fragments such as t('tpl_' + kind)
            if (key.endsWith('_')) {
                continue
            }
            if (!catalog.has(key)) {
                missing.push(key)
                continue
            }
            const en = catalog.get(key)
            // Flag only technical keys (camelCase / snake) whose msgstr was left as the key.
            // Plain English words that equal their key (days, latest) are fine.
            const technical = /[A-Z]/.test(key) || key.includes('_')
            if (technical && (!en || en === key)) {
                identity.push(key)
            }
        }
        expect({ missing, identity }).toEqual({ missing: [], identity: [] })
    })

    it.each(['en', 'fr', 'ar'])('compiles every reviewed %s translation', (lang) => {
        const file = lang === 'en' ? 'en.pot' : lang + '.po'
        const reviewed = parsePot(readFileSync(join(ROOT, 'i18n', file), 'utf8'))
        const compiled = JSON.parse(
            readFileSync(join(SRC, 'catalogs', lang, 'translations.json'), 'utf8')
        )
        expect([...reviewed.keys()].sort()).toEqual([...catalog.keys()].sort())
        expect(compiled).toEqual(Object.fromEntries(reviewed))
    })

    it('report narrative keys resolve to sentences, not keys', () => {
        for (const key of [
            'msgReceived',
            'tpl_executive',
            'execTitle',
            'keyMessages',
            'kpiReceived',
            'aiDraft',
            'verificationF',
            'assessmentsByLevel',
            'riskRegister',
            'mapMetric',
        ]) {
            expect(catalog.has(key)).toBe(true)
            expect(catalog.get(key)).not.toBe(key)
            expect(catalog.get(key).length).toBeGreaterThan(2)
        }
        expect(catalog.get('msgReceived')).toMatch(/signals were received/i)
        expect(catalog.get('aiDraft')).toMatch(/Draft with AI/i)
    })

    it('keeps curated English key mappings in the project-owned runtime bundle', () => {
        expect(ENGLISH_TRANSLATIONS).toMatchObject({
            msgReceived:
                '{{n}} signals were received; {{v}} were verified as true events and {{o}} are still open.',
            tpl_executive: 'Executive report',
            aiDraft: 'Draft with AI',
        })
    })
})
