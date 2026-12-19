import fs from 'fs'
import path from 'path'

describe('WHO three-source routes', () => {
    it('registers every new screen in App.jsx', () => {
        const app = fs.readFileSync(
            path.join(__dirname, '..', 'App.jsx'),
            'utf8'
        )
        for (const route of [
            'raw',
            'triage',
            'triage-ibs',
            'ihr',
            'daily-cases',
            'partners',
            'comms',
            'products',
            'system-me',
            'cases',
            'reporting-sites',
            'reports',
        ]) {
            expect(app).toContain(`path="${route}"`)
        }
    })
})
