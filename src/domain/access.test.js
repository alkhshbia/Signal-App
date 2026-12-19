jest.mock('./api.js', () => ({ NS: 'signal-mgmt', get: jest.fn(), post: jest.fn(), newUid: () => 'NEWUID12345' }))
jest.mock('./store.js', () => ({ trackerPath: (p) => p + '&ouMode=ACCESSIBLE' }))

import { DATASTORE_RULES, planMigration, transitionalMetadata } from './access.js'
import { IDS } from './ids.js'
import { MASKED_REPORT } from './restricted.js'

const D = IDS.des
const te = (confidentiality, intakeValues, extra = []) => ({
    trackedEntity: 'TE1',
    attributes: [
        { attribute: IDS.attributes.title, value: 'Real title' },
        { attribute: IDS.attributes.confidentiality, value: confidentiality },
    ],
    enrollments: [
        {
            enrollment: 'EN1', program: IDS.program, orgUnit: 'OU', enrolledAt: '2026-01-01', status: 'ACTIVE',
            events: [
                { event: 'EV1', programStage: IDS.stages.intake, occurredAt: '2026-01-01',
                  dataValues: Object.entries(intakeValues).map(([k, value]) => ({ dataElement: D[k], value })) },
                ...extra,
            ],
        },
    ],
})

describe('migration to the Restricted details stage', () => {
    it('moves the reporter of an open signal and clears it from Intake', () => {
        const p = planMigration(te('OPEN', { reporterName: 'Ana', report: 'Text' }), { newUid: () => 'NEW' })
        const created = p.events.find((e) => e.programStage === IDS.stages.restricted)
        expect(created.dataValues).toContainEqual({ dataElement: D.reporterName, value: 'Ana' })
        const cleared = p.events.find((e) => e.event === 'EV1')
        expect(cleared.dataValues).toEqual([{ dataElement: D.reporterName, value: null }])
        expect(p.enrollments).toHaveLength(0)
    })

    it('masks the title and report of a confidential signal', () => {
        const p = planMigration(te('CONFIDENTIAL', { report: 'Secret' }), { newUid: () => 'NEW' })
        const created = p.events.find((e) => e.programStage === IDS.stages.restricted)
        expect(created.dataValues).toEqual(expect.arrayContaining([
            { dataElement: D.rdTitle, value: 'Real title' }, { dataElement: D.rdReport, value: 'Secret' },
        ]))
        expect(p.events.find((e) => e.event === 'EV1').dataValues).toContainEqual({ dataElement: D.report, value: MASKED_REPORT })
        const title = p.enrollments[0].attributes.find((a) => a.attribute === IDS.attributes.title).value
        expect(title).toMatch(/^Confidential signal/)
    })

    it('moves source reporters and is a no-op when run again', () => {
        const src = { event: 'S1', programStage: IDS.stages.sourceReport, dataValues: [{ dataElement: D.srcReporter, value: 'Bob' }] }
        expect(planMigration(te('OPEN', {}, [src])).events).toHaveLength(2)
        expect(planMigration(te('OPEN', { report: 'Text' })).events).toHaveLength(0)
        const done = te('CONFIDENTIAL', { report: MASKED_REPORT })
        expect(planMigration(done).events).toHaveLength(0)
    })

    it('keeps the old reporter fields attached only during the migration window', () => {
        const md = require('../../public/metadata.json')
        const t = transitionalMetadata(md)
        const ids = (m, k) => m.programStages.find((s) => s.id === IDS.stages[k]).programStageDataElements.map((p) => p.dataElement.id)
        expect(ids(t, 'intake')).toContain(D.reporterName)
        expect(ids(md, 'intake')).not.toContain(D.reporterName)
        expect(ids(t, 'sourceReport')).toContain(D.srcReporter)
    })
})

describe('data store rules', () => {
    it('lets only admins change the configuration and hides contacts and history from the public', () => {
        expect(DATASTORE_RULES.config.public[1]).toBe('-')
        expect(DATASTORE_RULES.config.groups).toEqual({ admins: 'rw------' })
        expect(DATASTORE_RULES['config-history'].public).toBe('--------')
        expect(DATASTORE_RULES.contacts.public).toBe('--------')
        expect(Object.keys(DATASTORE_RULES.contacts.groups)).not.toContain('reporters')
    })
})
