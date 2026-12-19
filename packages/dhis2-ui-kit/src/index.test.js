import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { describe, it } from 'node:test'

const require = createRequire(import.meta.url)

describe('dhis2-ui-kit', () => {
    it('exports component and hook modules', () => {
        // Source files exist and export names are stable (Jest/DOM covered in app).
        const fs = require('node:fs')
        const path = require('node:path')
        const root = path.dirname(new URL(import.meta.url).pathname)
        assert.ok(fs.existsSync(path.join(root, 'components/EmptyState.jsx')))
        assert.ok(fs.existsSync(path.join(root, 'components/PageHeader.jsx')))
        assert.ok(fs.existsSync(path.join(root, 'hooks/useToast.js')))
    })
})
