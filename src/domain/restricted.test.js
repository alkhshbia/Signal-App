if (!globalThis.crypto) {globalThis.crypto = require('crypto').webcrypto}
// 1.3.0 access model, ported to 2.2.1: reporter identity and restricted content live in the Restricted details stage.
jest.mock('./api.js', () => ({
    trackerImport: jest.fn(),
    newUid: () => 'uid' + Math.random().toString(36).slice(2, 10),
}))
jest.mock('./store.js', () => ({
    S: { me: { username: 'tester' } },
    loadSignal: jest.fn(async (id) => ({ id, a: { key: 'K' } })),
    isOpen: () => true,
}))
jest.mock('./config.js', () => ({
    cfg: () => ({ officialChannels: [], leadSector: { BIOLOGICAL: 'HUMAN' } }),
    hazardGroupOf: () => 'BIOLOGICAL',
}))

import { trackerImport } from './api.js'
import { IDS } from './ids.js'
import {
    MASKED_REPORT,
    displayTitle,
    maskedTitle,
    restrictedView,
    sourceEvents,
    splitRestricted,
} from './restricted.js'
import { createSignal } from './workflow.js'
const metadata = require('../../public/metadata.json')

describe('splitRestricted', () => {
    it('keeps an open signal shared but moves the reporter out', () => {
        const r = splitRestricted({ title: 'Cholera', report: 'Text', reporterName: 'Ana', reporterPhone: '123', confidentiality: 'OPEN' }, 'AWD')
        expect(r.title).toBe('Cholera')
        expect(r.report).toBe('Text')
        expect(r.restricted).toEqual({ rdKind: 'INTAKE', reporterName: 'Ana', reporterPhone: '123' })
    })

    it('masks the title and report of a confidential signal', () => {
        const r = splitRestricted({ title: 'VIP case', report: 'Secret', confidentiality: 'CONFIDENTIAL' }, 'AWD')
        expect(r.title).toBe(maskedTitle('CONFIDENTIAL', 'AWD'))
        expect(r.report).toBe(MASKED_REPORT)
        expect(r.restricted).toMatchObject({ rdTitle: 'VIP case', rdReport: 'Secret' })
    })

    it('needs no restricted event for an open signal without reporter details', () => {
        expect(splitRestricted({ title: 'x', confidentiality: 'OPEN' }).restricted).toBeNull()
    })
})

describe('restrictedView', () => {
    const sig = (events, confidentiality = 'RESTRICTED') => ({ a: { title: 'Restricted signal', confidentiality }, events })
    it('shows the real title to a user who can read the stage', () => {
        const s = sig([{ stage: 'restricted', v: { rdKind: 'INTAKE', rdTitle: 'Real', rdReport: 'R', reporterName: 'Ana' } }])
        expect(displayTitle(s)).toBe('Real')
        expect(restrictedView(s)).toMatchObject({ hidden: false, reporterName: 'Ana', report: 'R' })
    })
    it('marks the details hidden when DHIS2 returned no restricted event', () => {
        const s = sig([])
        expect(restrictedView(s).hidden).toBe(true)
        expect(displayTitle(s)).toBe('Restricted signal')
    })
})

describe('sourceEvents', () => {
    it('masks a restricted source report and keeps the reporter in the restricted stage', () => {
        const evs = sourceEvents({ source: 'MEDIA', reporterName: 'Ana' }, { restricted: true, title: 'T', report: 'R' })
        expect(evs[0]).toEqual({ stage: 'sourceReport', values: { srcChannel: 'MEDIA', srcText: MASKED_REPORT } })
        expect(evs[1].stage).toBe('restricted')
        expect(evs[1].values).toMatchObject({ rdKind: 'SOURCE', srcReporter: 'Ana', rdTitle: 'T', rdReport: 'R' })
    })
    it('writes only the shared report when there is nothing to restrict', () => {
        expect(sourceEvents({ source: 'MEDIA' }, { restricted: false, title: 'T', report: 'R' })).toHaveLength(1)
    })
})

describe('createSignal', () => {
    it('never puts reporter details or confidential text in shared stages or attributes', async () => {
        trackerImport.mockClear()
        await createSignal({ hazard: 'BIO_AWD', title: 'VIP case', report: 'Secret', reporterName: 'Ana', reporterPhone: '123', confidentiality: 'CONFIDENTIAL', orgUnit: 'ou', source: 'COMMUNITY' })
        const en = trackerImport.mock.calls[0][0].trackedEntities[0].enrollments[0]
        const restricted = en.events.filter((e) => e.programStage === IDS.stages.restricted)
        const shared = en.events.filter((e) => e.programStage !== IDS.stages.restricted)
        expect(restricted).toHaveLength(1)
        expect(JSON.stringify([shared, en.attributes])).not.toMatch(/Ana|123|VIP case|Secret/)
        expect(JSON.stringify(restricted)).toMatch(/Ana/)
    })
})

describe('metadata', () => {
    const stage = (id) => metadata.programStages.find((s) => s.id === id)
    it('has the Restricted details stage, readable by triage, assessors and managers only', () => {
        const st = stage(IDS.stages.restricted)
        expect(st).toBeTruthy()
        expect(st.sharing.public).toBe('--------')
        const g = st.sharing.userGroups
        expect(g[IDS.userGroups.reporters].access).toBe('r--w----')
        expect(g[IDS.userGroups.viewers]).toBeUndefined()
        for (const k of ['triage', 'assessors', 'managers']) {expect(g[IDS.userGroups[k]].access[2]).toBe('r')}
        const des = st.programStageDataElements.map((p) => p.dataElement.id)
        for (const k of ['rdKind', 'rdTitle', 'rdReport', 'reporterName', 'reporterPhone', 'srcReporter']) {expect(des).toContain(IDS.des[k])}
    })
    it('no longer has reporter fields in the shared Intake and Source report stages', () => {
        const intake = stage(IDS.stages.intake).programStageDataElements.map((p) => p.dataElement.id)
        const src = stage(IDS.stages.sourceReport).programStageDataElements.map((p) => p.dataElement.id)
        expect(intake).not.toContain(IDS.des.reporterName)
        expect(intake).not.toContain(IDS.des.reporterPhone)
        expect(src).not.toContain(IDS.des.srcReporter)
    })
    it('keeps notification logs from viewers and relationship types private', () => {
        const nl = stage(IDS.stages.notification)
        expect(nl.sharing.userGroups[IDS.userGroups.viewers]).toBeUndefined()
        for (const r of metadata.relationshipTypes) {expect(r.sharing.public).toBe('--------')}
    })
})
