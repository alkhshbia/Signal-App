// B-08: every signal-data export must go through exportGuard, so a partial read can never be exported.
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const ALLOWED = new Set([
    'domain/exportGuard.js',
    // Contacts are configuration, not signal data.
    'pages/admin/ContactsTab.jsx',
])
const EXPORTERS = /import\s*\{[^}]*\b(downloadCsv|downloadCsvText|blocksToPdf|downloadBlob)\b[^}]*\}\s*from\s*'dhis2-report'/

function files(dir) {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        const p = path.join(dir, e.name)
        if (e.isDirectory()) {return files(p)}
        return /\.(js|jsx)$/.test(e.name) && !/\.test\./.test(e.name) ? [p] : []
    })
}

describe('export guard coverage (B-08)', () => {
    it('no page imports a download function straight from dhis2-report', () => {
        const offenders = files(ROOT)
            .map((p) => path.relative(ROOT, p).split(path.sep).join('/'))
            .filter((rel) => !ALLOWED.has(rel))
            .filter((rel) => EXPORTERS.test(fs.readFileSync(path.join(ROOT, rel), 'utf8')))
        expect(offenders).toEqual([])
    })
})
