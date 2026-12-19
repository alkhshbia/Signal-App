import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const root = join(dirname(fileURLToPath(import.meta.url)), '..')

const catalogFiles = ['i18n/en.pot', 'i18n/fr.po', 'i18n/ar.po']

export function run(command, args) {
    return spawnSync(command, args, {
        cwd: root,
        stdio: 'inherit',
        shell: process.platform === 'win32',
        env: process.env,
    })
}

export function requireSuccess(result, command) {
    if (result.error) {
        throw result.error
    }
    if (result.status !== 0) {
        throw new Error(`${command} exited with status ${result.status ?? 'unknown'}`)
    }
}

export function withCatalogs(operation) {
    const snapshots = catalogFiles.map((file) => [
        join(root, file),
        readFileSync(join(root, file)),
    ])
    try {
        return operation()
    } finally {
        for (const [file, contents] of snapshots) {
            writeFileSync(file, contents)
        }
    }
}
