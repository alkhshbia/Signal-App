jest.mock('./api.js', () => ({
    trackerImport: jest.fn(),
    newUid: () => 'new-event',
}))
jest.mock('./store.js', () => ({
    S: { me: { username: 'tester' } },
    loadSignal: jest.fn(async () => ({ id: 'signal' })),
}))

import { trackerImport } from './api.js'
import { IDS } from './ids.js'
import { saveEvent, saveSingleton } from './workflow.js'

const sig = {
    id: 'signal',
    enrollment: 'enrollment',
    orgUnit: 'org-unit',
    a: { stage: 'EARLY_ACTION' },
    events: [],
}
const event = {
    event: 'event',
    programStage: IDS.stages.action,
    occurredAt: '2026-01-01',
}

describe('workflow event payloads', () => {
    beforeEach(() => trackerImport.mockClear())

    it('keeps explicit empty clears when saving a repeatable event', async () => {
        await saveEvent(sig, 'action', event, { actStatus: '' })

        expect(trackerImport.mock.calls[0][0].events[0].dataValues).toContainEqual({
            dataElement: IDS.des.actStatus,
            value: '',
        })
    })

    it('keeps explicit empty clears when saving a singleton event', async () => {
        await saveSingleton(
            { ...sig, events: [{ ...event, stage: 'action', v: { actStatus: 'COMPLETED' } }] },
            'action',
            { actStatus: '' }
        )

        expect(trackerImport.mock.calls[0][0].events[0].dataValues).toContainEqual({
            dataElement: IDS.des.actStatus,
            value: '',
        })
    })
})
