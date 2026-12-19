import i18n from '@dhis2/d2-i18n'
import {
    lifecycleStepAction,
    resolveLifecycle,
} from '../../domain/lifecycle.js'
import classes from './LifecycleStrip.module.css'

function stepIcon(step) {
    if (step.done && !step.active) {
        return '✓'
    }
    if (step.active) {
        return '!'
    }
    return '◷'
}

/**
 * Operable Signal → Event → Alert strip (WHO EWAR).
 * Clickable steps open the matching form / tab / quick action.
 */
export function LifecycleStrip({ sig, onStepAction }) {
    const life = resolveLifecycle(sig)

    return (
        <div
            className={classes.strip}
            role="group"
            aria-label={i18n.t('Surveillance lifecycle')}
        >
            <p className={classes.whoHint}>
                {i18n.t(
                    'WHO EWAR: Signal → Verification → Event → Risk assessment → Alert only if intervention required → Response (else monitor / discard)'
                )}
            </p>
            <div className={classes.phaseRail}>
                {life.phases.map((phase) => (
                    <div
                        key={phase.id}
                        className={`${classes.phaseBracket} ${
                            classes[`phase_${phase.id}`]
                        } ${phase.active ? classes.phaseActive : ''} ${
                            phase.done ? classes.phaseDone : ''
                        }`}
                        style={{ flex: phase.steps.length }}
                    >
                        <span
                            className={classes.phaseLabel}
                            title={phase.who || ''}
                        >
                            {phase.done ? '✓ ' : ''}
                            {i18n.t(phase.label)}
                        </span>
                    </div>
                ))}
            </div>
            <div className={classes.steps}>
                {life.phases.flatMap((phase) =>
                    phase.steps.map((step, idx) => {
                        const isLastOverall =
                            phase.id === 'alert' &&
                            idx === phase.steps.length - 1
                        const act = lifecycleStepAction(sig, step.id)
                        const clickable = !!(
                            onStepAction &&
                            act &&
                            (act.enabled || step.active || step.done)
                        )
                        const run = () => {
                            if (!onStepAction || !act) {
                                return
                            }
                            // Done/locked future: still allow tab views; only enabled runs forms
                            if (act.enabled || act.action.startsWith('tab:')) {
                                onStepAction(act)
                            }
                        }
                        return (
                            <div
                                key={step.id}
                                className={`${classes.step} ${
                                    classes[`stepPhase_${phase.id}`]
                                } ${step.done ? classes.stepDone : ''} ${
                                    step.active ? classes.stepActive : ''
                                } ${
                                    act?.enabled ? classes.stepClickable : ''
                                }`}
                                title={
                                    act?.enabled
                                        ? `${act.label} — ${act.hint || step.who || ''}`
                                        : step.who || ''
                                }
                            >
                                <button
                                    type="button"
                                    className={classes.stepBtn}
                                    disabled={!clickable || (!act?.enabled && !act?.action?.startsWith('tab:'))}
                                    onClick={run}
                                    aria-current={step.active ? 'step' : undefined}
                                >
                                    <div className={classes.track}>
                                        <span
                                            className={classes.dot}
                                            aria-hidden="true"
                                        >
                                            {stepIcon(step)}
                                        </span>
                                        {!isLastOverall ? (
                                            <span
                                                className={`${classes.line} ${
                                                    step.done
                                                        ? classes.lineDone
                                                        : ''
                                                }`}
                                            />
                                        ) : null}
                                    </div>
                                    <div className={classes.stepLabel}>
                                        {i18n.t(step.label)}
                                    </div>
                                    <div className={classes.stepDate}>
                                        {step.date || '—'}
                                    </div>
                                </button>
                            </div>
                        )
                    })
                )}
            </div>
        </div>
    )
}
