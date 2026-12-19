/** @type {import('@dhis2/cli-app-scripts').D2Config} */
const config = {
    type: 'app',
    name: 'signal-management',
    title: 'Signal management',
    description:
        'All-hazard, multisectoral signal management: intake, duplicates, triage, verification, QIRA risk assessment, early action, monitoring, closure, 7-1-7 dashboard, configuration and email notifications. The browser calls only the DHIS2 server and a map tile server (tile.openstreetmap.org by default, configurable or off). All other external services are optional and run through DHIS2 routes created by an administrator: an AI provider (none selected by default), PubMed, WHO Disease Outbreak News, WHO EMRO/AFRO, ECDC, Outbreak News Today, Bing News, and optionally Europe PMC, ReliefWeb, GDELT, ProMED, GPHIN and EIOS.',
    author: 'WHO EMRO – Information Systems and Digital Health',
    minDHIS2Version: '2.40',
    direction: 'auto',

    // Reserves the namespace: only users with access to this app (and superusers) can read or write it.
    dataStoreNamespace: 'signal-mgmt',

    // Declared for future role mapping via DHIS2 authorities.
    // Runtime roles still come from user-group UIDs in src/domain/ids.js (IDS.userGroups).
    customAuthorities: [
        'SIGNAL_MGMT_REPORTER',
        'SIGNAL_MGMT_TRIAGE',
        'SIGNAL_MGMT_ASSESSOR',
        'SIGNAL_MGMT_MANAGER',
        'SIGNAL_MGMT_VIEWER',
        'SIGNAL_MGMT_ADMIN',
        'SIGNAL_MGMT_ALERTS',
    ],

    entryPoints: {
        app: './src/App.jsx',
    },

    viteConfigExtensions: './viteConfigExtensions.mts',
}

module.exports = config
