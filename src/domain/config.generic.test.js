import { defaultConfig } from './config.js'
import { browserTimeZone } from './locale.js'

describe('generic defaults (installable on any DHIS2 server)', () => {
    const c = defaultConfig()

    it('builds in no country, time zone or data set', () => {
        expect(c.countryCode).toBe('')
        expect(c.timeZone).toBe('')
        expect(c.ibsDataSet).toBe('')
        expect(c.defaultLang).toBe('en')
    })

    it('contains no server address or country name outside the documented defaults', () => {
        const json = JSON.stringify({ ...c, mapTiles: undefined, eios: undefined })
        expect(json).not.toMatch(/hispmena|djibouti|yemen|play\./i)
    })

    it('falls back to the browser time zone', () => {
        expect(typeof browserTimeZone()).toBe('string')
        expect(browserTimeZone().length).toBeGreaterThan(0)
    })
})
