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
                'start',
                ...process.argv.slice(2),
            ]),
            'd2-app-scripts start'
        )
    })
} catch (error) {
    console.error(error)
    process.exitCode = 1
}
