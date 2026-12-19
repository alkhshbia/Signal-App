import { findById, get, rawRequest } from './api.js'
import {
    assignSelectedOrgUnits,
    countProgramAssignments,
    listProgramOrgUnitIds,
} from './programOrgUnits.js'

jest.mock('./api.js', () => ({
    findById: jest.fn(),
    get: jest.fn(),
    rawRequest: jest.fn(),
}))

const SIGNAL = 'mmrtjwGq9pg'
const CASES = 'KYk3OLY4a7r'

function ouPage(ids) {
    return {
        organisationUnits: ids.map((id) => ({ id })),
        pager: { page: 1, pageCount: 1, pageSize: 500, total: ids.length },
    }
}

describe('program org unit assignment', () => {
    beforeEach(() => {
        findById.mockReset()
        get.mockReset()
        rawRequest.mockReset()
        findById.mockImplementation(async (collection, id) =>
            collection === 'programs' ? { id, displayName: id } : null
        )
    })

    it('reads assignment by program id, not by program name', async () => {
        get.mockResolvedValue({ [CASES]: ['ouA', 'ouB'] })
        await expect(listProgramOrgUnitIds(CASES)).resolves.toEqual([
            'ouA',
            'ouB',
        ])
        expect(get).toHaveBeenCalledWith(
            `/programs/orgUnits?programs=${CASES}`
        )
        expect(get.mock.calls.some(([path]) => /programs\?/.test(path))).toBe(
            false
        )
    })

    it('adds only explicitly selected OUs and reports each failed operation', async () => {
        const selected = 'OU123456789'
        const existing = { [SIGNAL]: [], [CASES]: [] }
        get.mockImplementation(async (path) => {
            const program = String(path).split('programs=')[1]
            return { [program]: existing[program] || [] }
        })
        rawRequest.mockImplementation(async (_method, path) => {
            if (path.includes(CASES)) {
                throw Object.assign(new Error('denied'), {
                    body: { message: 'Cases assignment denied' },
                })
            }
            existing[SIGNAL].push(selected)
        })
        const result = await assignSelectedOrgUnits([selected, 'bad', selected])
        expect(result.selected).toEqual([selected])
        expect(rawRequest.mock.calls.map(([, path]) => path)).toEqual([
            `/programs/${SIGNAL}/organisationUnits/${selected}`,
            `/programs/${CASES}/organisationUnits/${selected}`,
        ])
        expect(result.assigned).toEqual([
            { programId: SIGNAL, orgUnitId: selected },
        ])
        expect(result.failures).toEqual([
            { programId: CASES, orgUnitId: selected, message: 'Cases assignment denied' },
        ])
    })

    it('preserves existing program assignments without posting again', async () => {
        const selected = 'OU123456789'
        get.mockImplementation(async (path) => {
            const program = String(path).split('programs=')[1]
            return { [program]: [selected] }
        })
        await expect(assignSelectedOrgUnits([selected])).resolves.toEqual({
            selected: [selected],
            assigned: [],
            alreadyAssigned: [
                { programId: SIGNAL, orgUnitId: selected },
                { programId: CASES, orgUnitId: selected },
            ],
            failures: [],
        })
        expect(rawRequest).not.toHaveBeenCalled()
    })

    it('reports a successful request that is not reflected by the follow-up read', async () => {
        const selected = 'OU123456789'
        get.mockImplementation(async (path) => {
            const program = String(path).split('programs=')[1]
            return { [program]: [] }
        })
        rawRequest.mockResolvedValue(undefined)
        const result = await assignSelectedOrgUnits([selected])
        expect(result.assigned).toEqual([])
        expect(result.failures).toHaveLength(2)
        expect(result.failures.every(({ message }) => /not confirmed/.test(message))).toBe(true)
    })

    it('counts assigned org units for both app programs', async () => {
        get.mockImplementation(async (path) => {
            if (path.startsWith('/organisationUnits?fields=id')) {
                return ouPage(['ou1', 'ou2', 'ou3'])
            }
            if (path.includes(SIGNAL)) {
                return { [SIGNAL]: ['ou1', 'ou2', 'ou3'] }
            }
            return { [CASES]: ['ou1'] }
        })
        await expect(countProgramAssignments()).resolves.toEqual({
            total: 3,
            signal: 3,
            cases: 1,
            assigned: 1,
        })
    })
})
