'use strict'
// glob 7 API (callback, sync, hasMagic, Glob events) for legacy build and test
// consumers (jest 27, rimraf 3, test-exclude 6, glob-stream 6), backed by the
// patched glob 14 implementation.
const { EventEmitter } = require('node:events')
const modern = require('glob14')
const { Minimatch } = require('minimatch11')

const OPTIONS = [
    'cwd',
    'root',
    'dot',
    'nobrace',
    'noglobstar',
    'noext',
    'nocase',
    'matchBase',
    'nodir',
    'ignore',
    'follow',
    'realpath',
    'absolute',
    'mark',
    'windowsPathsNoEscape',
]

const translate = (options = {}) => {
    const out = { posix: true }
    for (const key of OPTIONS) {
        if (options[key] !== undefined) {
            out[key] = options[key]
        }
    }
    if (
        out.ignore === undefined ||
        (Array.isArray(out.ignore) && !out.ignore.length)
    ) {
        delete out.ignore
    }
    return out
}

const finish = (pattern, options = {}, found) => {
    const list = [...found]
    if (!options.nosort) {
        list.sort((a, b) => a.localeCompare(b, 'en'))
    }
    return list.length || !options.nonull ? list : [pattern]
}

const check = (pattern) => {
    if (typeof pattern !== 'string') {
        throw new TypeError('glob pattern string required')
    }
}

function glob(pattern, options, cb) {
    if (typeof options === 'function') {
        cb = options
        options = {}
    }
    check(pattern)
    modern.glob(pattern, translate(options)).then(
        (found) => cb(null, finish(pattern, options, found)),
        (error) => cb(error)
    )
}

const sync = (pattern, options = {}) => {
    check(pattern)
    return finish(
        pattern,
        options,
        modern.globSync(pattern, translate(options))
    )
}

const hasMagic = (pattern, options = {}) =>
    modern.hasMagic(pattern, { ...translate(options), magicalBraces: true })

class Glob extends EventEmitter {
    constructor(pattern, options = {}, cb) {
        super()
        if (typeof options === 'function') {
            cb = options
            options = {}
        }
        check(pattern)
        this.pattern = pattern
        this.options = options
        this.minimatch = new Minimatch(pattern, {
            dot: true,
            ...translate(options),
        })
        this.found = []
        this.aborted = false
        this.paused = false
        this._controller = new AbortController()
        if (cb) {
            this.once('error', cb)
            this.once('end', (matches) => cb(null, matches))
        }
        process.nextTick(() => this._start())
    }

    _start() {
        if (this.aborted) {
            return
        }
        const config = {
            ...translate(this.options),
            signal: this._controller.signal,
        }
        this._stream = new modern.Glob(this.pattern, config).stream()
        if (this.paused) {
            this._stream.pause()
        }
        this._stream.on('data', (match) => {
            this.found.push(match)
            this.emit('match', match)
        })
        this._stream.on('end', () => {
            if (!this.aborted) {
                this.found = finish(this.pattern, this.options, this.found)
                this.emit('end', this.found)
            }
        })
        this._stream.on('error', (error) => {
            if (!this.aborted) {
                this.emit('error', error)
            }
        })
    }

    pause() {
        this.paused = true
        this._stream?.pause()
    }

    resume() {
        this.paused = false
        this._stream?.resume()
    }

    abort() {
        if (!this.aborted) {
            this.aborted = true
            this._controller.abort()
            this.emit('abort')
        }
    }
}

glob.sync = sync
glob.hasMagic = hasMagic
glob.glob = glob
glob.Glob = Glob
module.exports = glob
