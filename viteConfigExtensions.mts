import path from 'path'
import { defineConfig, ConfigEnv } from 'vite'

const pkg = (name: string) =>
    path.resolve(__dirname, `packages/${name}/src/index.js`)

const viteConfig = defineConfig(async (configEnv: ConfigEnv) => {
    const { mode } = configEnv
    return {
        clearScreen: mode !== 'development',
        resolve: {
            alias: {
                '@': path.resolve(__dirname, 'src'),
                'dhis2-app-kit': pkg('dhis2-app-kit'),
                'dhis2-data': pkg('dhis2-data'),
                'dhis2-tracker': pkg('dhis2-tracker'),
                'dhis2-rules': pkg('dhis2-rules'),
                'dhis2-scoring': pkg('dhis2-scoring'),
                'dhis2-notify': pkg('dhis2-notify'),
                'dhis2-report': pkg('dhis2-report'),
                'dhis2-i18n-kit': pkg('dhis2-i18n-kit'),
                'dhis2-permissions': pkg('dhis2-permissions'),
                'dhis2-ui-kit': pkg('dhis2-ui-kit'),
            },
        },
        build: {
            chunkSizeWarningLimit: 2000,
        },
        json: {
            stringify: false,
        },
        server: {
            // Limit development access while the CLI still resolves the older Vite line.
            host: '127.0.0.1',
            cors: false,
            fs: {
                allow: [
                    path.resolve(__dirname),
                    path.resolve(__dirname, 'packages'),
                ],
            },
        },
    }
})

export default viteConfig
