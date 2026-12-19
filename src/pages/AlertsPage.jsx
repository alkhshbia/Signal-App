import i18n from '@dhis2/d2-i18n'
import {
    Button,
    ButtonStrip,
    InputField,
    SingleSelectField,
    SingleSelectOption,
} from '@dhis2/ui'
import { useToast } from 'dhis2-app-kit'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../app/AppProvider.jsx'
import classes from '../App.module.css'
import {
    ALERT_PRIORITIES,
    ALERT_STATUSES,
    deriveAlerts,
    filterAlerts,
    loadAlertsState,
    statusLabel,
    upsertAlertOverride,
} from '../domain/alerts.js'
import { isPublicHealthAlert } from '../domain/lifecycle.js'
import { SignalQueue } from './SignalQueue.jsx'

const terminal = (s) =>
    s === 'COMPLETE' || s === 'AAR' || s === 'DISMISSED' || s === 'RESOLVED'

/** Alerts: Alert-phase records with the shared queue tools (L-04) plus alert status and actions. */
export default function AlertsPage() {
    const { S, version, can } = useApp()
    const toast = useToast()
    const [state, setState] = useState(null)
    const [status, setStatus] = useState('ALL')
    const [priority, setPriority] = useState('ALL')
    const [from, setFrom] = useState('')
    const [to, setTo] = useState('')

    const reload = useCallback(async () => {
        try {
            setState(await loadAlertsState())
        } catch (e) {
            toast(e.message || String(e), { critical: true })
            setState({ overrides: {}, seq: 0 })
        }
    }, [toast])

    useEffect(() => {
        reload()
    }, [reload, version])


    const derived = useMemo(
        () => deriveAlerts(S.signals || [], state || {}),
        [S.signals, state, version]
    )
    const byId = useMemo(
        () => new Map(derived.alerts.map((a) => [a.signalId, a])),
        [derived.alerts]
    )

    const canOperate = can('alerts')

    const setAlertStatus = async (alert, patch) => {
        if (!canOperate) {
            toast(i18n.t('No access'), { critical: true })
            return
        }
        try {
            setState(await upsertAlertOverride(alert, patch))
            toast(i18n.t('Saved'), { success: true })
        } catch (e) {
            toast(e.message || String(e), { critical: true })
        }
    }

    const pill = (level) =>
        `${classes.pill} ${
            level === 'high'
                ? classes.pillHigh
                : level === 'med'
                  ? classes.pillMed
                  : classes.pillLow
        }`
    const statusLevel = (s) =>
        s === 'ISSUED' || s === 'ESCALATED'
            ? 'high'
            : s === 'RESPONSE' || s === 'ACKNOWLEDGED'
              ? 'med'
              : 'low'

    const alertFilter = useMemo(
        () => ({
            // G-13: alert status lives in the dataStore, so these filters run in the browser.
            active: status !== 'ALL' || priority !== 'ALL' || !!from || !!to,
            test: (s) => {
                const a = byId.get(s.id)
                if (!a) {
                    return status === 'ALL' && priority === 'ALL' && !from && !to
                }
                return (
                    filterAlerts([a], { status, priority, from, to }).length > 0
                )
            },
            element: (
                <>
                    <SingleSelectField
                        dense
                        selected={status}
                        placeholder={i18n.t('Status')}
                        onChange={({ selected }) => setStatus(selected)}
                    >
                        <SingleSelectOption
                            value="ALL"
                            label={i18n.t('All Statuses')}
                        />
                        {ALERT_STATUSES.map((x) => (
                            <SingleSelectOption
                                key={x}
                                value={x}
                                label={statusLabel(x)}
                            />
                        ))}
                    </SingleSelectField>
                    <SingleSelectField
                        dense
                        selected={priority}
                        placeholder={i18n.t('Priority')}
                        onChange={({ selected }) => setPriority(selected)}
                    >
                        <SingleSelectOption
                            value="ALL"
                            label={i18n.t('All Priorities')}
                        />
                        {ALERT_PRIORITIES.map((p) => (
                            <SingleSelectOption
                                key={p}
                                value={p}
                                label={p.charAt(0) + p.slice(1).toLowerCase()}
                            />
                        ))}
                    </SingleSelectField>
                    <InputField
                        dense
                        type="date"
                        label={i18n.t('From')}
                        value={from}
                        onChange={({ value }) => setFrom(value)}
                    />
                    <InputField
                        dense
                        type="date"
                        label={i18n.t('To')}
                        value={to}
                        onChange={({ value }) => setTo(value)}
                    />
                </>
            ),
        }),
        [byId, status, priority, from, to]
    )

    const actions = (a) => (
        <ButtonStrip>
            <Link
                className={classes.keyLink}
                to={`/investigation?signal=${a.signalId}`}
            >
                {i18n.t('Investigation')}
            </Link>
            {canOperate && (a.status === 'ISSUED' || a.status === 'ACTIVE') ? (
                <Button
                    small
                    secondary
                    onClick={() => setAlertStatus(a, { status: 'ACKNOWLEDGED' })}
                >
                    {i18n.t('Acknowledge')}
                </Button>
            ) : null}
            {canOperate && !terminal(a.status) && a.status !== 'ESCALATED' ? (
                <Button
                    small
                    secondary
                    onClick={() =>
                        setAlertStatus(a, { status: 'ESCALATED', priority: 'HIGH' })
                    }
                >
                    {i18n.t('Escalate')}
                </Button>
            ) : null}
            {canOperate && !terminal(a.status) && a.status !== 'RESPONSE' ? (
                <Button
                    small
                    secondary
                    onClick={() => setAlertStatus(a, { status: 'RESPONSE' })}
                >
                    {i18n.t('Response')}
                </Button>
            ) : null}
            {canOperate && !terminal(a.status) ? (
                <Button
                    small
                    secondary
                    onClick={() => setAlertStatus(a, { status: 'COMPLETE' })}
                >
                    {i18n.t('Complete')}
                </Button>
            ) : null}
            {canOperate && a.status === 'COMPLETE' ? (
                <Button
                    small
                    secondary
                    onClick={() => setAlertStatus(a, { status: 'AAR' })}
                >
                    {i18n.t('AAR')}
                </Button>
            ) : null}
        </ButtonStrip>
    )

    return (
        <SignalQueue
            title={i18n.t('Alerts')}
            scopeLabel={i18n.t('Public-health alerts')}
            intro={i18n.t(
                'WHO Alert: after risk assessment, an event that needs response (Alert Issued → Response → Complete → AAR). Signal ≠ Event ≠ Alert. SLA/IBS stay on Signals.'
            )}
            scope={isPublicHealthAlert}
            csvPrefix="alerts"
            emptyText={i18n.t(
                'No public-health alerts yet. Alerts appear after risk assessment when early action is decided (Alert Issued).'
            )}
            extraFilter={alertFilter}
            serverList="ALERT"
            onRefresh={reload}
            extraColumns={[
                {
                    name: 'alert',
                    label: i18n.t('Alert ID'),
                    render: (s) => {
                        const a = byId.get(s.id)
                        return a ? (
                            <>
                                {a.id}
                                <div>
                                    <span className={pill(statusLevel(a.status))}>
                                        {statusLabel(a.status)}
                                    </span>{' '}
                                    <span
                                        className={pill(
                                            a.priority === 'HIGH'
                                                ? 'high'
                                                : a.priority === 'MEDIUM'
                                                  ? 'med'
                                                  : 'low'
                                        )}
                                    >
                                        {a.priority.charAt(0) +
                                            a.priority.slice(1).toLowerCase()}
                                    </span>
                                </div>
                            </>
                        ) : (
                            '—'
                        )
                    },
                },
                {
                    name: 'actions',
                    label: i18n.t('Actions'),
                    render: (s) => {
                        const a = byId.get(s.id)
                        return a ? actions(a) : null
                    },
                },
            ]}
        />
    )
}
