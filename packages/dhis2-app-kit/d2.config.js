/** @type {import('@dhis2/cli-app-scripts').D2Config} */
const config = {
    type: 'lib',
    name: 'dhis2-app-kit',
    title: 'DHIS2 App Kit',
    description:
        'Reusable DataEngine helpers, hooks, and UI primitives for DHIS2 App Platform applications.',
    entryPoints: {
        lib: './src/index.js',
    },
}

module.exports = config
