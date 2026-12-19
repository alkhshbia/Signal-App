import { hasAlertDecision } from './lifecycle.js'
import { LIST_TOKENS, listTokens } from './lists.js'
import { isAwaitingVerification, isClosedTriage, isEventRecord, isIncomingReport } from './workflowChain.js'

jest.mock('./api.js', () => ({ trackerImport: jest.fn(), newUid: () => 'x', get: jest.fn() }))

const STAGES = [undefined, 'RAW', 'TRIAGE', 'VERIFICATION', 'RISK_ASSESSMENT', 'EARLY_ACTION', 'MONITORING', 'CLOSED', 'DISCARDED', 'DUPLICATE']
const PREDICATES = {
    INCOMING: isIncomingReport,
    AWAITING: isAwaitingVerification,
    EVENT: isEventRecord,
    ALERT: hasAlertDecision,
    CLOSEDTRIAGE: isClosedTriage,
}

describe('stored list field matches the list rules (G-13)', () => {
    it('no token is part of another, so LIKE matches exactly', () => {
        for (const a of LIST_TOKENS) {
            for (const b of LIST_TOKENS) {
                if (a !== b) {expect(b.includes(a)).toBe(false)}
            }
        }
    })

    it('every combination of stage and markers gives the same lists as the page rules', () => {
        let n = 0
        for (const stage of STAGES) {
            for (const verifiedAt of ['', '2026-12-01T10:00:00.000']) {
                for (const decision of ['', 'EARLY_ACTION', 'MONITOR']) {
                    for (const responseStartAt of ['', '2026-12-02T10:00:00.000']) {
                        for (const responseDoneAt of ['', '2026-12-03']) {
                            const a = { verifiedAt, decision, responseStartAt, responseDoneAt }
                            if (stage) {a.stage = stage}
                            const tokens = listTokens(a).split(' ').filter(Boolean)
                            for (const [tok, pred] of Object.entries(PREDICATES)) {
                                expect([stage, a, tok, tokens.includes(tok)]).toEqual([stage, a, tok, !!pred({ a })])
                            }
                            n++
                        }
                    }
                }
            }
        }
        expect(n).toBe(240)
    })
})
