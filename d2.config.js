/** @type {import('@dhis2/cli-app-scripts').D2Config} */
const config = {
    type: 'app',
    name: 'Signal-management',
    title: 'Signal management',
    description:
        'All-hazard signal management: intake, triage, verification, risk assessment, early response and 7-1-7 performance.',
    entryPoints: {
        app: './src/App.jsx',
    },
    minDHIS2Version: '2.41',
    direction: 'auto',
    coreApp: false,
}

module.exports = config
