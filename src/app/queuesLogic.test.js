import {
    SCOPE_QUEUE,
    filterQueue,
    queueCountsFor,
    queueLabel,
} from './queuesLogic.js'

jest.mock('../domain/store.js', () => ({
    S: { me: { username: 'amina' } },
    isOpen: (s) => !['CLOSED', 'DISCARDED', 'DUPLICATE'].includes(s.a.stage),
    isOverdue: (s) => !!s.overdue,
    ouAncestor: () => '',
    ouLabel: (ou) => ou || '',
    stageClock: () => ({ status: 'none' }),
}))

const sig = (id, a, extra = {}) => ({ id, orgUnit: 'OU', a, ...extra })

const all = [
    sig('1', { key: 'S-1', stage: 'VERIFICATION', owner: 'amina' }),
    sig('2', { key: 'S-2', stage: 'TRIAGE' }, { overdue: true }),
    sig('3', { key: 'S-3', stage: 'EARLY_ACTION', owner: 'omar' }),
    sig('4', { key: 'S-4', stage: 'TRIAGE' }, { possibleDup: true }),
]
const scoped = all.filter((s) => s.a.stage === 'TRIAGE')

describe('shared queue tools (L-04)', () => {
    it('scope queue filters only the page records', () => {
        const out = filterQueue(all, scoped, { queue: SCOPE_QUEUE })
        expect(out.map((s) => s.id)).toEqual(['2', '4'])
    })

    it('scope queue still applies the text filter', () => {
        const out = filterQueue(all, scoped, { f: { q: 's-4' } })
        expect(out.map((s) => s.id)).toEqual(['4'])
    })

    it('cross-stage queues read every loaded signal', () => {
        expect(
            filterQueue(all, scoped, { queue: 'qMine' }).map((s) => s.id)
        ).toEqual(['1'])
        expect(
            filterQueue(all, scoped, { queue: 'qUnassigned' }).map((s) => s.id)
        ).toEqual(['2', '4'])
        expect(
            filterQueue(all, scoped, { queue: 'qOverdue' }).map((s) => s.id)
        ).toEqual(['2'])
    })

    it('counts the scope and each cross-stage queue', () => {
        const c = queueCountsFor(all, scoped)
        expect(c[SCOPE_QUEUE]).toBe(2)
        expect(c.qMine).toBe(1)
        expect(c.qUnassigned).toBe(2)
        expect(c.qOverdue).toBe(1)
        expect(c.qDuplicates).toBe(1)
        expect(c.qClosed).toBe(0)
    })

    it('labels the scope queue with the page label', () => {
        expect(queueLabel(SCOPE_QUEUE, 'Verified events')).toBe(
            'Verified events'
        )
        expect(queueLabel('qMine')).toBe('Assigned to me')
    })
})
