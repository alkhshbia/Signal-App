import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { escapeCsvCell, rowsToCsv, parseCsv, downloadCsvText } from './csv.js'

describe('dhis2-report csv', () => {
    it('escapes quotes and commas', () => {
        assert.equal(escapeCsvCell('a,b'), '"a,b"')
        assert.equal(escapeCsvCell('say "hi"'), '"say ""hi"""')
    })

    it('neutralizes formula-triggering prefixes before CSV quoting', () => {
        assert.equal(escapeCsvCell('=1+1'), "'=1+1")
        assert.equal(escapeCsvCell('+1+1'), "'+1+1")
        assert.equal(escapeCsvCell('-1+1'), "'-1+1")
        assert.equal(escapeCsvCell('@SUM(A1)'), "'@SUM(A1)")
        assert.equal(escapeCsvCell('\t=1+1'), "'\t=1+1")
        assert.equal(escapeCsvCell('\r=1+1'), "\"'\r=1+1\"")
        assert.equal(escapeCsvCell('=SUM(A1,A2)'), "\"'=SUM(A1,A2)\"")
        assert.equal(escapeCsvCell('=CMD|"calc"'), "\"'=CMD|\"\"calc\"\"\"")
        assert.equal(escapeCsvCell('normal text'), 'normal text')
        assert.equal(escapeCsvCell(null), '')
    })

    it('round-trips simple rows', () => {
        const text = rowsToCsv([
            ['name', 'email'],
            ['Ada', 'a@b.com'],
        ])
        assert.deepEqual(parseCsv(text), [
            ['name', 'email'],
            ['Ada', 'a@b.com'],
        ])
    })
})

it('preserves multiline, quoted and empty fields in multilingual CSV', () => {
    const rows = [['عربي', 'a,b', 'une "ligne"\r\nsuite'], ['', '', '']]
    assert.deepEqual(parseCsv(rowsToCsv(rows)), rows)
})

it('detects semicolon contact files only when requested', () => {
    const input = '\uFEFFname;note\r\nAlice;"one;two"\r\n;\r\n'
    assert.deepEqual(parseCsv(input, { autoDelimiter: true }), [
        ['name', 'note'], ['Alice', 'one;two'],
    ])
    assert.deepEqual(parseCsv('one;two'), [['one;two']])
})

it('uses the requested filename and releases the URL even if clicking fails', (t) => {
    const link = {
        click() { throw new Error('blocked') },
        remove: t.mock.fn(),
    }
    const create = t.mock.method(URL, 'createObjectURL', () => 'blob:test')
    const revoke = t.mock.method(URL, 'revokeObjectURL', () => {})
    globalThis.document = { createElement: () => link, body: { appendChild() {} } }
    try {
        assert.throws(() => downloadCsvText('summary.csv', 'data'), /blocked/)
        assert.equal(link.download, 'summary.csv')
        assert.equal(create.mock.calls[0].arguments[0].type, 'text/csv;charset=utf-8')
        assert.equal(link.remove.mock.callCount(), 1)
        assert.deepEqual(revoke.mock.calls[0].arguments, ['blob:test'])
    } finally {
        delete globalThis.document
    }
})
