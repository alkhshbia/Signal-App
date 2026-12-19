/**
 * App-specific API surface — re-exports shared kits and pins the
 * Signal management dataStore namespace at boot (see AppProvider).
 */
export {
    ApiError,
    CONTEXT,
    API,
    APP_URL,
    get,
    post,
    put,
    del,
    patch,
    rawRequest,
    dsGet,
    dsSet,
    dsCreate,
    dsDelete,
    withDataStoreLock,
    findById,
    exists,
    getOrNull,
    newUid,
    isoNow,
    getDataStoreNamespace,
} from 'dhis2-data'

import { initApi as initKitApi } from 'dhis2-data'
export { trackerImport } from 'dhis2-tracker'

/** Signal management dataStore namespace (also declared in d2.config.js). */
export const NS = 'signal-mgmt'

/**
 * Initialise DataEngine helpers for this app.
 * @param {{ dataEngine: object, config: object }} args
 */
export function initApi({ dataEngine, config }) {
    return initKitApi({
        dataEngine,
        config,
        namespace: NS,
    })
}
