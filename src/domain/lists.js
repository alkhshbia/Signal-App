// G-13: the lists a signal belongs to, stored in the "SIG List" attribute so lists can be paged and filtered on the
// server (DHIS2 2.40/2.41 tracker filters have no OR and no empty-field test). Tokens are space separated and matched
// with LIKE; no token is a substring of another. Must stay equal to the predicates in workflowChain.js / lifecycle.js
// (listTokens.test.js checks this).
import { dayOf } from './s717.js'

const CLOSED_TRIAGE = ['DISCARDED', 'DUPLICATE']
const EVENT_STAGES = ['RISK_ASSESSMENT', 'EARLY_ACTION', 'MONITORING', 'CLOSED']
const hasDay = (v) => !!dayOf(v)

export const LIST_TOKENS = ['INCOMING', 'AWAITING', 'EVENT', 'ALERT', 'CLOSEDTRIAGE']

/** @param {Record<string,string>} a signal attributes */
export function listTokens(a = {}) {
    const stage = a.stage || 'RAW'
    const out = []
    if (stage === 'RAW' || stage === 'TRIAGE') {out.push('INCOMING')}
    if (stage === 'VERIFICATION' && !a.verifiedAt) {out.push('AWAITING')}
    if (!CLOSED_TRIAGE.includes(stage) && (!!a.verifiedAt || EVENT_STAGES.includes(stage))) {out.push('EVENT')}
    if (stage === 'EARLY_ACTION' || a.decision === 'EARLY_ACTION' || hasDay(a.responseStartAt) || hasDay(a.responseDoneAt)) {out.push('ALERT')}
    if (CLOSED_TRIAGE.includes(stage)) {out.push('CLOSEDTRIAGE')}
    return out.join(' ')
}
