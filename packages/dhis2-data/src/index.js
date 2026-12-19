/**
 * dhis2-data — DataEngine REST + dataStore + time helpers.
 *
 * @example
 * import { initApi, get, dsGet, dsSet, fmtDate } from 'dhis2-data'
 * initApi({ dataEngine, config, namespace: 'my-app' })
 */

export {
    ApiError,
    initApi,
    getDataStoreNamespace,
    CONTEXT,
    API,
    APP_URL,
    get,
    post,
    put,
    del,
    patch,
    rawRequest,
    findById,
    exists,
    getOrNull,
    dsGet,
    dsSet,
    dsCreate,
    dsDelete,
    withDataStoreLock,
    newUid,
    isoNow,
} from './engine.js'

export {
    parseUtc,
    utcStamp,
    fmtDate,
    fmtDateTime,
    addDays,
    weekStartOf,
    localDateInput,
    fmtDuration,
    setTimeZone,
    getTimeZone,
} from './time.js'
