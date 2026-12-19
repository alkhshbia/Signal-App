import { useDataQuery } from '@dhis2/app-runtime'

/**
 * Convenience wrapper: run a DataEngine query and surface loading/error/data.
 * Prefer this for simple metadata reads in any DHIS2 app.
 *
 * @param {object} query app-runtime query object
 * @param {object} [options] passed to useDataQuery
 */
export function useBootQuery(query, options) {
    return useDataQuery(query, options)
}
