import i18n from '@dhis2/d2-i18n'
import { Button } from '@dhis2/ui'
import { cfg } from '../../domain/config.js'
import { lifecycleNextAction } from '../../domain/lifecycle.js'
import { can, isOpen } from '../../domain/store.js'
import { responseMilestones } from '../../domain/workflow.js'
import { k717 } from './helpers.js'
import classes from './SignalPage.module.css'

function ActionBtn({
    label,
    onClick,
    primary,
    destructive,
    perm,
    disabledWhy,
}) {
    const roleBlock =
        perm && !can(perm) ? i18n.t('your role cannot do this') : null
    const no = disabledWhy
    return (
        <Button
            small
            primary={!!primary && !no}
            destructive={!!destructive && !no}
            disabled={!!no}
            title={
                no || roleBlock
                    ? i18n.t('Not available: {{why}}', {
                          why: no || roleBlock,
                      })
                    : undefined
            }
            onClick={onClick}
        >
            {label}
            {roleBlock && !no ? (
                <span className={classes.why}> · {roleBlock}</span>
            ) : null}
            {no ? <span className={classes.why}> · {no}</span> : null}
        </Button>
    )
}

export function ActionBar({
    sig,
    onTriage,
    onVerify,
    onRisk,
    onAction,
    onClose,
    onReopen,
    onAssign,
    onNotify,
    onLink,
    onCompleteResponse,
    onAar,
}) {
    const st = sig.a.stage || 'RAW'
    const m = responseMilestones(sig)
    const next = lifecycleNextAction(sig)
    const closeWhy =
        sig.a.decision === 'CLOSE' || m.allDone || k717(sig).allDone
            ? null
            : i18n.t(
                  'Close needs a Close decision or all mandatory actions completed.'
              )
    const hi = (cfg().risk.highThreat || []).includes(sig.a.hazard)
    const items = []

    if (st === 'RAW' || st === 'TRIAGE') {
        items.push(
            <ActionBtn
                key="triage"
                label={i18n.t('Triage → Signal')}
                onClick={onTriage}
                primary
                perm="triage"
            />
        )
    }
    if (st === 'VERIFICATION') {
        items.push(
            <ActionBtn
                key="verify"
                label={i18n.t('Verify → Event')}
                onClick={onVerify}
                primary
                perm="verify"
            />
        )
    }
    if (st === 'RISK_ASSESSMENT') {
        items.push(
            <ActionBtn
                key="assess"
                label={i18n.t('Risk assessment')}
                onClick={() => onRisk()}
                primary={next?.stepId !== 'alertIssued'}
                perm="assess"
            />
        )
        items.push(
            <ActionBtn
                key="issue-alert"
                label={i18n.t('Issue alert')}
                onClick={() => onRisk()}
                primary={next?.stepId === 'alertIssued' || !next}
                perm="assess"
            />
        )
    }
    if (st === 'EARLY_ACTION') {
        items.push(
            <ActionBtn
                key="add"
                label={i18n.t('Record response')}
                onClick={() => onAction()}
                primary={!m.allDone && !sig.a.responseDoneAt}
                perm="action"
            />
        )
        if (!sig.a.responseDoneAt) {
            items.push(
                <ActionBtn
                    key="complete"
                    label={i18n.t('Mark response complete')}
                    onClick={onCompleteResponse}
                    perm="action"
                />
            )
        }
        items.push(
            <ActionBtn
                key="reassess"
                label={i18n.t('Reassess risk')}
                onClick={() => onRisk()}
                primary={m.allDone}
                perm="assess"
            />
        )
        items.push(
            <ActionBtn
                key="aar"
                label={i18n.t('Record AAR')}
                onClick={onAar}
                perm="action"
            />
        )
        items.push(
            <ActionBtn
                key="close"
                label={i18n.t('Close')}
                onClick={() => onClose()}
                perm="close"
                disabledWhy={closeWhy}
            />
        )
    }
    if (st === 'MONITORING') {
        items.push(
            <ActionBtn
                key="reassess"
                label={i18n.t('Risk assessment')}
                onClick={() => onRisk()}
                primary
                perm="assess"
            />
        )
        items.push(
            <ActionBtn
                key="issue-alert"
                label={i18n.t('Issue alert')}
                onClick={() => onRisk()}
                perm="assess"
            />
        )
        items.push(
            <ActionBtn
                key="close"
                label={i18n.t('Close')}
                onClick={() => onClose()}
                perm="close"
                disabledWhy={closeWhy}
            />
        )
    }
    if (['CLOSED', 'DISCARDED', 'DUPLICATE'].includes(st)) {
        items.push(
            <ActionBtn
                key="reopen"
                label={i18n.t('Reopen')}
                onClick={onReopen}
                primary
                perm="reopen"
            />
        )
        if (sig.a.decision === 'EARLY_ACTION' || sig.a.responseDoneAt) {
            items.push(
                <ActionBtn
                    key="aar"
                    label={i18n.t('Record AAR')}
                    onClick={onAar}
                    perm="action"
                />
            )
        }
    }
    if (['RAW', 'TRIAGE', 'VERIFICATION'].includes(st) && hi) {
        items.push(
            <ActionBtn
                key="qira"
                label={i18n.t('Quick QIRA (pre-verification)')}
                onClick={() => onRisk({ pre: true })}
                perm="assess"
            />
        )
    }
    if (isOpen(sig)) {
        items.push(
            <ActionBtn
                key="assign"
                label={i18n.t('Reassign')}
                onClick={onAssign}
                perm="assign"
            />
        )
    }
    items.push(
        <ActionBtn
            key="notify"
            label={i18n.t('Send notification')}
            onClick={() => onNotify()}
            perm="notify"
        />
    )
    items.push(
        <ActionBtn
            key="link"
            label={i18n.t('Link related signal')}
            onClick={onLink}
            perm="triage"
        />
    )
    if (
        isOpen(sig) &&
        st !== 'EARLY_ACTION' &&
        st !== 'MONITORING' &&
        can('adminClose')
    ) {
        items.push(
            <ActionBtn
                key="admin-close"
                label={`${i18n.t('Close')} (admin)`}
                onClick={() => onClose({ admin: true })}
                destructive
            />
        )
    }

    const noRoles =
        !can('triage') && !can('assess') && !can('action') && !can('create')

    return (
        <div className={classes.actionBar}>
            {noRoles ? (
                <p className={classes.why}>
                    {i18n.t(
                        'Your account is not in a Signal user group yet. Ask a DHIS2 administrator to review your approved Signal role, then refresh.'
                    )}
                </p>
            ) : null}
            <span className={classes.nextLabel}>
                {next
                    ? i18n.t('Next ({{step}}):', { step: next.label })
                    : i18n.t('Next step') + ':'}
            </span>
            {items}
        </div>
    )
}
