import i18n from '@dhis2/d2-i18n'
import { NoticeBox } from '@dhis2/ui'
import classes from '../../../App.module.css'
import { EMPTY_CLIMATE_STATUS } from '../types.js'

const STATE_LABELS = {
    disabled: 'Disabled',
    ready: 'Ready',
    running: 'Import running',
    stale: 'Stale data',
    partial: 'Partial import',
    failed: 'Import failed',
}

function labelForState(state) {
    return i18n.t(STATE_LABELS[state] || 'Unknown')
}

function formatDate(value) {
    if (!value) {
        return i18n.t('Never')
    }
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

export function ClimateStatusCard({
    status = EMPTY_CLIMATE_STATUS,
    onRefresh,
    onRetry,
    onCancel,
    refreshing = false,
    retrying = false,
    cancelling = false,
}) {
    const state = status.state || 'disabled'
    const warning = ['stale', 'partial', 'failed'].includes(state)

    return (
        <section
            className={classes.card}
            aria-labelledby="climate-status-title"
        >
            <div className={classes.pageHeader}>
                <div>
                    <h2
                        id="climate-status-title"
                        className={classes.sectionTitle}
                    >
                        {i18n.t('Climate data status')}
                    </h2>
                    <p className={classes.muted}>
                        {i18n.t('Last successful import')}:{' '}
                        {formatDate(status.lastSuccessAt)}
                    </p>
                </div>
                <div className={classes.pageActions}>
                    {onRetry && status.importId ? (
                        <button
                            type="button"
                            onClick={() => onRetry(status.importId)}
                            disabled={retrying || refreshing}
                        >
                            {retrying ? i18n.t('Retrying…') : i18n.t('Retry import')}
                        </button>
                    ) : null}
                    {onCancel && status.importId && ['queued', 'running'].includes(state) ? (
                        <button
                            type="button"
                            onClick={() => onCancel(status.importId)}
                            disabled={cancelling || refreshing || retrying}
                        >
                            {cancelling ? i18n.t('Cancelling…') : i18n.t('Cancel import')}
                        </button>
                    ) : null}
                    {onRefresh ? (
                        <button
                            type="button"
                            onClick={onRefresh}
                            disabled={refreshing || retrying}
                        >
                            {refreshing ? i18n.t('Refreshing…') : i18n.t('Refresh')}
                        </button>
                    ) : null}
                </div>
            </div>
            <NoticeBox warning={warning} title={labelForState(state)}>
                {status.message ||
                    i18n.t(
                        'Climate observations and derived Signals are controlled by the configured source policy.'
                    )}
            </NoticeBox>
            {['queued', 'running'].includes(state) ? (
                <p className={classes.muted} role="status">
                    {i18n.t('Import status refreshes automatically every 5 seconds while this import is active.')}
                </p>
            ) : null}
            <dl className={classes.metaList}>
                <dt>{i18n.t('Last attempt')}</dt>
                <dd>{formatDate(status.lastAttemptAt)}</dd>
                <dt>{i18n.t('Accepted')}</dt>
                <dd>{status.accepted ?? 0}</dd>
                <dt>{i18n.t('Rejected')}</dt>
                <dd>{status.rejected ?? 0}</dd>
                <dt>{i18n.t('Duplicates')}</dt>
                <dd>{status.duplicates ?? 0}</dd>
                <dt>{i18n.t('Signals created')}</dt>
                <dd>{status.signalsCreated ?? 0}</dd>
            </dl>
        </section>
    )
}
