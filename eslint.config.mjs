import config from '@dhis2/config-eslint'
import { defineConfig } from 'eslint/config'
import { includeIgnoreFile } from '@eslint/compat'
import { fileURLToPath } from 'node:url'

const gitignorePath = fileURLToPath(new URL('.gitignore', import.meta.url))

export default defineConfig([
    includeIgnoreFile(gitignorePath, 'Imported .gitignore patterns'),
    {
        ignores: [
            'src/locales/**',
            'build/**',
            '.d2/**',
            // Dense / vendored-style helpers (ported from legacy; curly-heavy)
            'packages/dhis2-data/src/time.js',
            'packages/dhis2-report/src/docx.js',
            'packages/dhis2-report/src/pdf.js',
            'packages/dhis2-notify/src/richtext.js',
        ],
    },
    {
        extends: [config],
        rules: {
            'max-params': ['warn', 5],
            complexity: 'off',
            'max-depth': 'off',
        },
    },
    {
        files: [
            'src/pages/admin/**/*.jsx',
            'src/domain/**/*.js',
        ],
        rules: {
            'no-unused-vars': [
                'warn',
                { argsIgnorePattern: '^_', varsIgnorePattern: '^_|React' },
            ],
            'import/order': 'warn',
            curly: 'warn',
        },
    },
    {
        files: ['packages/**/*.js', 'packages/**/*.jsx'],
        rules: {
            curly: 'warn',
            'import/order': 'warn',
            'max-params': 'off',
        },
    },
])
