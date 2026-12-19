import { deepMerge, revOf, stripForbidden, validateConfig, defaultConfig } from './config.js'

describe('configuration safety (R-06)', () => {
    it('ignores __proto__, constructor and prototype when merging stored config', () => {
        const stored = JSON.parse('{"__proto__": {"polluted": true}, "sla": {"constructor": {"prototype": {"x": 1}}, "triageH": 12}}')
        const out = deepMerge(defaultConfig(), stored)
        expect({}.polluted).toBeUndefined()
        expect(out.polluted).toBeUndefined()
        expect(out.sla.triageH).toBe(12)
        expect(Object.prototype.hasOwnProperty.call(out.sla, 'constructor')).toBe(false)
    })

    it('strips forbidden keys at any depth before saving', () => {
        const o = JSON.parse('{"a": [{"__proto__": {"z": 1}, "ok": 1}], "prototype": 2}')
        stripForbidden(o)
        expect(o).toEqual({ a: [{ ok: 1 }] })
    })

    it('accepts the default configuration', () => {
        expect(validateConfig(defaultConfig())).toEqual([])
    })

    it('refuses bad sections', () => {
        const c = defaultConfig()
        c.timeZone = 'Mars/Base'
        c.countryCode = 'X1'
        c.sla.triageH = -1
        c.rules = [{ id: 'r', trigger: 'NOPE' }]
        c.risk.qira.scoring = [{ if: 'Q1 && alert(1)', risk: 'HIGH' }]
        const errors = validateConfig(c)
        expect(errors.join(' ')).toMatch(/time zone/)
        expect(errors.join(' ')).toMatch(/Country code/)
        expect(errors.join(' ')).toMatch(/triageH/)
        expect(errors.join(' ')).toMatch(/NOPE/)
        expect(errors.join(' ')).toMatch(/QIRA rule 1/)
    })

    it('revision token prefers the counter and falls back to the save time', () => {
        expect(revOf({ rev: 3, updatedAt: 'x' })).toBe('r3')
        expect(revOf({ updatedAt: '2026-12-17' })).toBe('t2026-12-17')
        expect(revOf(null)).toBe('none')
    })
})

describe('map tiles (G-08)', () => {
     
    const { escapeAttribution, validTileUrl } = require('./config.js')
    it('attribution is shown as text, never as HTML', () => {
        expect(escapeAttribution('<img src=x onerror=alert(1)>© OSM')).toBe('&lt;img src=x onerror=alert(1)&gt;© OSM')
    })
    it('accepts common tile URL templates and refuses others', () => {
        expect(validTileUrl('https://tile.openstreetmap.org/{z}/{x}/{y}.png')).toBe(true)
        expect(validTileUrl('https://{s}.tile.example.org/{z}/{x}/{y}{r}.png?key=1')).toBe(true)
        expect(validTileUrl('https://tiles.example.org/wmts?TileMatrix={z}&TileCol={x}&TileRow={y}')).toBe(true)
        expect(validTileUrl('http://tile.example.org/{z}/{x}/{y}.png')).toBe(false)
        expect(validTileUrl('https://tile.example.org/{z}/{x}.png')).toBe(false)
    })
})
