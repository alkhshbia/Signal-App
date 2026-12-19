// Risk tools: QIRA + basic 3-question — scoring engine from dhis2-scoring.
import {
    computeQira as computeQiraPure,
    qiraSkipped,
    BASIC,
    computeBasic,
    riskAtLeast as riskAtLeastPure,
} from 'dhis2-scoring'
import { effectiveQira, RISK_ORDER } from './config.js'

export { qiraSkipped, BASIC, computeBasic }

export function computeQira(answers, qiraCfg = effectiveQira()) {
    return computeQiraPure(answers, qiraCfg)
}

export function riskAtLeast(r, min) {
    return riskAtLeastPure(r, min, RISK_ORDER)
}
