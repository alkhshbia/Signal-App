import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { describe, it } from 'node:test'

const require = createRequire(import.meta.url)

describe('dhis2-app-kit umbrella', () => {
    it('depends on focused workspace packages', () => {
        const pkg = require('../package.json')
        for (const name of [
            'dhis2-data',
            'dhis2-tracker',
            'dhis2-rules',
            'dhis2-scoring',
            'dhis2-notify',
            'dhis2-report',
            'dhis2-i18n-kit',
            'dhis2-permissions',
            'dhis2-ui-kit',
        ]) {
            assert.ok(pkg.dependencies[name], `missing dep ${name}`)
        }
    })
})
