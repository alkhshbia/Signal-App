/** @type {import('@dhis2/cli-app-scripts').D2Config} */
const config = {
    type: 'app',
    name: 'Signal-management',
    title: 'Signal management',
    description:
        'All-hazard signal management: intake, triage, verification, risk assessment, early response and 7-1-7 performance. The browser calls only the DHIS2 server and a map tile server (tile.openstreetmap.org by default, configurable or off). All other external services are optional and run through DHIS2 routes set up by an administrator.',
    entryPoints: {
        app: './src/App.jsx',
    },
    minDHIS2Version: '2.41',
    direction: 'auto',
    coreApp: false,
    // Reserves the namespace: only users with access to this app, and superusers, can read or write it.
    dataStoreNamespace: 'signal-app',
}

module.exports = config
