/**
 * Quiet metadata probes must use collection filters (no /id 404).
 */
import { findById, exists, initApi } from 'dhis2-data'

describe('quiet existence probes', () => {
    it('findById hits filter=id:eq and returns null when empty', async () => {
        const calls = []
        initApi({
            dataEngine: {
                query: async ({ result }) => {
                    calls.push(result)
                    return { result: { programs: [] } }
                },
            },
            config: { baseUrl: 'http://x', apiVersion: '40' },
            namespace: 'signal-mgmt',
        })
        expect(await findById('programs', 'Abcdefghijk')).toBeNull()
        expect(await exists('programs', 'Abcdefghijk')).toBe(false)
        expect(calls[0].resource).toBe('programs')
        expect(calls[0].params.filter).toBe('id:eq:Abcdefghijk')
        expect(String(calls[0].resource + JSON.stringify(calls[0].params))).not.toMatch(
            /programs\/Abcdefghijk/
        )
    })

    it('exists is false for empty id without calling the API', async () => {
        let called = false
        initApi({
            dataEngine: {
                query: async () => {
                    called = true
                    return { result: {} }
                },
            },
            config: { baseUrl: 'http://x', apiVersion: '40' },
        })
        expect(await exists('dataSets', '')).toBe(false)
        expect(called).toBe(false)
    })
})
