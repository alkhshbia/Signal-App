import {
    BOX18_STEPS,
    computeInvestigationKpis,
    emptyInvestigation,
    recordLabConfirm,
    startInvestigation,
    addLineListRow,
} from './investigation.js'

describe('investigation', () => {
    it('has 10 Box 18 steps', () => {
        expect(BOX18_STEPS).toHaveLength(10)
        const inv = emptyInvestigation('tei1', 'SIG-1')
        expect(inv.steps).toHaveLength(10)
        expect(inv.startedAt).toBeNull()
    })

    it('starts clock and tracks lab confirm ≤72h', () => {
        let inv = emptyInvestigation('tei1', 'SIG-1')
        inv = startInvestigation(inv, '2026-12-07T10:00:00.000Z')
        expect(inv.startedAt).toBe('2026-12-07T10:00:00.000Z')
        inv = addLineListRow(inv, { caseKey: 'C1', status: 'SUSPECTED' })
        const lineId = inv.lineList[0].id
        inv = recordLabConfirm(
            inv,
            lineId,
            'POSITIVE',
            '2026-12-08T08:00:00.000Z'
        )
        expect(inv.labConfirmedAt).toBe('2026-12-08T08:00:00.000Z')

        const k = computeInvestigationKpis(
            [
                {
                    id: 'tei1',
                    a: {
                        verifiedAt: '2026-12-06T10:00:00.000Z',
                    },
                },
            ],
            { bySignal: { tei1: inv } }
        )
        expect(k.investigation72h.met).toBe(1)
        expect(k.labConfirm72h.met).toBe(1)
    })
})
