'use strict'
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { test } = require('node:test')
const glob = require('glob')

const fixture = () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-glob-{a,b}-'))
    for (const file of ['src/a.js', 'src/b.js', 'src/skip/c.js', 'src/.d.js']) {
        fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
        fs.writeFileSync(path.join(root, file), '')
    }
    return root
}

test('resolves to the compat adapter, not glob 7', () => {
    assert.match(require('glob/package.json').version, /compat/)
})

test('sync returns sorted relative matches and honours dot and nodir', () => {
    const cwd = fixture()
    assert.deepEqual(glob.sync('src/**/*.js', { cwd, nodir: true }), [
        'src/a.js',
        'src/b.js',
        'src/skip/c.js',
    ])
    assert.ok(glob.sync('src/*.js', { cwd, dot: true }).includes('src/.d.js'))
    assert.deepEqual(glob.sync('missing/*.js', { cwd, nonull: true }), [
        'missing/*.js',
    ])
})

test('ignore is enforced when cwd contains braces (GHSA-c6wh-w8c3-cv3g)', () => {
    const cwd = fixture()
    assert.ok(cwd.includes('{a,b}'))
    assert.deepEqual(
        glob.sync('src/**/*.js', { cwd, ignore: ['src/skip/**'] }),
        ['src/a.js', 'src/b.js']
    )
})

test('absolute ignore applies in a plain directory', () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-glob-plain-'))
    fs.mkdirSync(path.join(cwd, 'skip'))
    fs.writeFileSync(path.join(cwd, 'a.js'), '')
    fs.writeFileSync(path.join(cwd, 'skip', 'b.js'), '')
    assert.deepEqual(
        glob.sync('**/*.js', { cwd, ignore: [path.join(cwd, 'skip/**')] }),
        ['a.js']
    )
})

test('callback form and promisify work', async () => {
    const cwd = fixture()
    const list = await require('node:util').promisify(glob)('**/*.js', {
        cwd,
        ignore: ['src/skip/**'],
    })
    assert.deepEqual(list, ['src/a.js', 'src/b.js'])
})

test('hasMagic treats braces as magic like glob 7', () => {
    assert.equal(glob.hasMagic('a/{b,c}'), true)
    assert.equal(glob.hasMagic('a/b.js'), false)
})

test('Glob emits match/end, supports pause/resume and exposes minimatch.set', async () => {
    const cwd = fixture()
    const g = new glob.Glob('src/*.js', { cwd })
    assert.equal(g.minimatch.set.length, 1)
    g.pause()
    const seen = []
    g.on('match', (m) => seen.push(m))
    setTimeout(() => g.resume(), 10)
    const end = await new Promise((resolve, reject) => {
        g.once('end', resolve)
        g.once('error', reject)
    })
    assert.equal(seen.length, 2)
    assert.deepEqual(end, [...seen].sort())
})

test('Glob abort stops without end', async () => {
    const g = new glob.Glob('**/*', { cwd: fixture() })
    let ended = false
    g.on('end', () => (ended = true))
    g.abort()
    await new Promise((r) => setTimeout(r, 30))
    assert.equal(ended, false)
    assert.equal(g.aborted, true)
})
