import { get } from './api.js'
import {
    canInstallMetadata,
    probeProgram,
    PROGRAM_PROBE_STATUS as STATUS,
} from './programProbe.js'

jest.mock('./api.js', () => ({ get: jest.fn() }))

describe('read-only program metadata probes', () => {
    beforeEach(() => get.mockReset())

    it('probes Signal and Cases independently by UID and distinguishes missing metadata', async () => {
        get.mockResolvedValueOnce({ programs: [{ id: 'mmrtjwGq9pg' }] })
        get.mockResolvedValueOnce({ programs: [] })
        await expect(probeProgram('mmrtjwGq9pg')).resolves.toEqual({
            status: STATUS.INSTALLED,
            id: 'mmrtjwGq9pg',
        })
        await expect(probeProgram('KYk3OLY4a7r')).resolves.toEqual({
            status: STATUS.MISSING,
            id: 'KYk3OLY4a7r',
        })
        expect(get.mock.calls[0][0]).toContain('filter=id:eq:mmrtjwGq9pg')
        expect(get.mock.calls[1][0]).toContain('filter=id:eq:KYk3OLY4a7r')
    })

    it('distinguishes denied, network, schema and malformed responses', async () => {
        get.mockRejectedValueOnce(Object.assign(new Error('forbidden'), { status: 403 }))
        get.mockRejectedValueOnce(new TypeError('offline'))
        get.mockRejectedValueOnce(Object.assign(new Error('bad query'), { status: 400 }))
        get.mockResolvedValueOnce({ unexpected: [] })
        const outcomes = await Promise.all([
            probeProgram('mmrtjwGq9pg'),
            probeProgram('KYk3OLY4a7r'),
            probeProgram('Abcdefghijk'),
            probeProgram('vCxSXSvjUiO'),
        ])
        expect(outcomes.map(({ status }) => status)).toEqual([
            STATUS.DENIED,
            STATUS.NETWORK_ERROR,
            STATUS.SCHEMA_ERROR,
            STATUS.SCHEMA_ERROR,
        ])
    })

    it('blocks metadata installation until both probes are conclusive', () => {
        expect(canInstallMetadata({
            signal: { status: STATUS.MISSING },
            cases: { status: STATUS.INSTALLED },
        })).toBe(true)
        expect(canInstallMetadata({ signal: { status: STATUS.MISSING } })).toBe(false)
        expect(canInstallMetadata({
            signal: { status: STATUS.INSTALLED },
            cases: { status: STATUS.DENIED },
        })).toBe(false)
    })
})
