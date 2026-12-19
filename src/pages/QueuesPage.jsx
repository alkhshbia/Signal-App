import i18n from '@dhis2/d2-i18n'
import { isAwaitingVerification } from '../domain/workflowChain.js'
import { SignalQueue } from './SignalQueue.jsx'

/** Signals: reports that passed triage and are not yet verified (B-01 keeps the four lists; L-04 tools). */
export default function QueuesPage() {
    return (
        <SignalQueue
            serverList="AWAITING"
            title={i18n.t('Signals')}
            scopeLabel={i18n.t('Awaiting verification')}
            intro={i18n.t(
                'Reports that passed triage and are not yet verified. Open a signal to verify it.'
            )}
            scope={isAwaitingVerification}
            openTab="verification"
            csvPrefix="signals"
        />
    )
}
