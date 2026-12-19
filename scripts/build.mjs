#!/usr/bin/env node
/**
 * Run the supported App Platform build while preserving project-owned locale
 * catalogs. The CLI extracts and generates translations itself. Its extractor
 * can rewrite en.pot when source msgids change, so restore reviewed catalogs
 * after the build, including when the CLI exits with an error.
 */
import { requireSuccess, run, withCatalogs } from './catalogs.mjs'

try {
    withCatalogs(() => {
        requireSuccess(
            run('pnpm', ['run', 'i18n:catalogs']),
            'i18n catalog generation'
        )
        requireSuccess(
            run('pnpm', [
            'exec',
            'd2-app-scripts',
            'build',
            ...process.argv.slice(2),
            ]),
            'd2-app-scripts build'
        )
    })
} catch (error) {
    console.error(error)
    process.exitCode = 1
}
