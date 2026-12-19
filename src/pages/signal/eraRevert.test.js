jest.mock('../../domain/api.js', () => ({ trackerImport: jest.fn(), newUid: () => 'x', get: jest.fn() }))
import { eraToRevert } from './helpers.js'

const MAP = { INVESTIGATION: 1, SAMPLING: 3 }
const ev = (event, type, status, completed) => ({ stage: 'action', event, v: { actType: type, actStatus: status, actCompleted: completed } })
const s717 = (v) => ({ stage: 's717', event: 'S', v })

describe('reverting an action re-evaluates its 7-1-7 action (R-12)', () => {
    const prev = ev('A1', 'INVESTIGATION', 'COMPLETED', '2026-12-01')

    it('takes back the ERA the action set', () => {
        const sig = { events: [prev, s717({ era1Status: 'DONE', era1Date: '2026-12-01' })] }
        expect(eraToRevert(sig, prev, { actStatus: 'IN_PROGRESS' }, MAP)).toBe(1)
    })

    it('keeps it when another completed action supports the same ERA', () => {
        const sig = { events: [prev, ev('A2', 'INVESTIGATION', 'COMPLETED', '2026-12-02'), s717({ era1Status: 'DONE', era1Date: '2026-12-01' })] }
        expect(eraToRevert(sig, prev, { actStatus: 'CANCELLED' }, MAP)).toBeNull()
    })

    it('keeps an ERA someone recorded by hand on another date', () => {
        const sig = { events: [prev, s717({ era1Status: 'DONE', era1Date: '2026-11-28' })] }
        expect(eraToRevert(sig, prev, { actStatus: 'PLANNED' }, MAP)).toBeNull()
    })

    it('does nothing while the action stays completed', () => {
        const sig = { events: [prev, s717({ era1Status: 'DONE', era1Date: '2026-12-01' })] }
        expect(eraToRevert(sig, prev, { actStatus: 'COMPLETED' }, MAP)).toBeNull()
    })
})

describe('ERA changes join the action import (R-07)', () => {
     
    const { eraPlan } = require('./helpers.js')
     
    const { S } = require('../../domain/store.js')
    beforeAll(() => {
        S.me = { username: 'tester' }
    })
    const sig = { id: 'T', enrollment: 'E', orgUnit: 'O', a: { stage: 'EARLY_ACTION' }, events: [s717({ era1Status: 'DONE', era1Date: '2026-12-01' })] }

    it('returns one s717 update with its logs and response attributes', () => {
        const p = eraPlan(sig, [{ n: 1, done: false, why: 'x' }, { n: 3, done: true, date: '2026-12-05', why: 'y' }])
        expect(p.events).toHaveLength(3)
        expect(p.events[0].event).toBe('S')
        const dv = Object.fromEntries(p.events[0].dataValues.map((d) => [d.dataElement, d.value]))
        expect(Object.values(dv)).toEqual(expect.arrayContaining(['NOT_DONE', 'DONE', '2026-12-05']))
        expect(p.attrs).toHaveProperty('responseDoneAt')
    })

    it('returns nothing when the ERA is already done', () => {
        expect(eraPlan(sig, [{ n: 1, done: true, why: 'x' }])).toBeNull()
    })
})
