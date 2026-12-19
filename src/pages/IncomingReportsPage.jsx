import i18n from '@dhis2/d2-i18n'
import { Button, NoticeBox } from '@dhis2/ui'
import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../app/AppProvider.jsx'
import { useLoad, useToast } from '../app/shared.jsx'
import classes from '../App.module.css'
import { hazardGroupOf, cfg } from '../domain/config.js'
import {
    loadPotentialSignals,
    loadRawSignals,
    savePotentialSignals,
    saveRawSignals,
} from '../domain/ewarStore.js'
import { optLabel } from '../domain/options.js'
import { ouName } from '../domain/store.js'
import { ebsDuplicateHints } from '../domain/whoPack.js'
import { createSignal } from '../domain/workflow.js'
import {
    isClosedTriage,
    isIncomingReport,
    reportMethod,
} from '../domain/workflowChain.js'
import { SignalQueue } from './SignalQueue.jsx'

const FILTERS = ['ALL', 'EBS', 'IBS']

export default function IncomingReportsPage() {
    const { S, version, can, refreshSignals } = useApp()
    const toast = useToast()
    const [method, setMethod] = useState('ALL')
    const [showClosed, setShowClosed] = useState(false)
    const [raw, setRaw] = useState([])
    const [potential, setPotential] = useState([])
    const rules = cfg()?.ibsRules || []

    const reloadExtras = useCallback(async () => {
        setRaw(await loadRawSignals())
        setPotential(await loadPotentialSignals())
    }, [])

    useLoad(reloadExtras, toast)

    const waitingRaw = useMemo(
        () =>
            raw.filter(
                (row) =>
                    row.status === 'RAW' &&
                    (method === 'ALL' || reportMethod(row) === method)
            ),
        [raw, method]
    )
    const waitingPotential = useMemo(
        () => potential.filter((row) => row.status === 'POTENTIAL'),
        [potential]
    )
    const dupHints = useMemo(
        () => ebsDuplicateHints(S?.signals || []),
        [S?.signals, version]
    )

    const sendPotential = async (pot) => {
        if (!pot.orgUnit || !pot.hazard) {
            toast(i18n.t('Set organisation unit and hazard before triage.'), {
                critical: true,
            })
            return
        }
        try {
            const sig = await createSignal({
                title: String(pot.summary || '').slice(0, 120),
                report: pot.summary,
                orgUnit: pot.orgUnit,
                hazard: pot.hazard,
                hazardGroup: hazardGroupOf(pot.hazard),
                source: pot.streams?.includes('ANIMAL_HEALTH')
                    ? 'ANIMAL_HEALTH'
                    : pot.streams?.includes('INDICATOR')
                      ? 'IBS_SYSTEM'
                      : 'EIOS',
                method: pot.streams?.includes('INDICATOR') ? 'IBS' : 'EBS',
                origin: 'MANUAL',
            })
            await refreshSignals()
            const next = potential.map((p) =>
                p.id === pot.id
                    ? { ...p, status: 'SIGNAL', signalId: sig.id }
                    : p
            )
            await savePotentialSignals(next)
            setPotential(next)
            toast(i18n.t('Report sent to triage.'), { success: true })
        } catch (e) {
            toast(e.message || String(e), { critical: true })
        }
    }

    const sendRaw = async (row) => {
        if (!row.orgUnit || !row.hazard) {
            toast(i18n.t('Set organisation unit and hazard before triage.'), {
                critical: true,
            })
            return
        }
        try {
            const sig = await createSignal({
                title: String(row.title || '').slice(0, 120),
                report: row.detail || row.title,
                orgUnit: row.orgUnit,
                hazard: row.hazard,
                hazardGroup: hazardGroupOf(row.hazard),
                source:
                    row.stream === 'ANIMAL_HEALTH'
                        ? 'ANIMAL_HEALTH'
                        : row.stream === 'INDICATOR'
                          ? 'IBS_SYSTEM'
                          : 'EIOS',
                method: row.stream === 'INDICATOR' ? 'IBS' : 'EBS',
                origin: 'MANUAL',
                cases: row.observed || '',
            })
            await refreshSignals()
            const next = raw.map((item) =>
                item.id === row.id
                    ? { ...item, status: 'SIGNAL', signalId: sig.id }
                    : item
            )
            await saveRawSignals(next)
            setRaw(next)
            toast(
                i18n.t('Report {{key}} is waiting for triage.', {
                    key: sig.a.key,
                }),
                { success: true }
            )
        } catch (e) {
            toast(e.message || String(e), { critical: true })
        }
    }

    const waitingSection =
        waitingRaw.length || waitingPotential.length ? (
                <div style={{ marginTop: 20 }}>
                    <h2 className={classes.sectionTitle}>
                        {i18n.t('Reports not yet in the triage queue')}
                    </h2>
                    <p className={classes.sub}>
                        {i18n.t(
                            'These saved reports stay in place. Send one to triage without entering it again.'
                        )}
                    </p>
                    <div className={classes.tableWrap}>
                        <table className={classes.dataTable}>
                            <thead>
                                <tr>
                                    <th>{i18n.t('Report')}</th>
                                    <th>{i18n.t('Method')}</th>
                                    <th>{i18n.t('Place')}</th>
                                    <th>{i18n.t('Triage')}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {waitingRaw.map((row) => (
                                    <tr key={row.id}>
                                        <td>{row.title}</td>
                                        <td>{reportMethod(row)}</td>
                                        <td>{ouName(row.orgUnit) || '—'}</td>
                                        <td>
                                            <Button
                                                small
                                                onClick={() => sendRaw(row)}
                                            >
                                                {i18n.t('Send to triage')}
                                            </Button>
                                        </td>
                                    </tr>
                                ))}
                                {waitingPotential.map((row) => (
                                    <tr key={row.id}>
                                        <td>{row.summary}</td>
                                        <td>
                                            {row.streams?.includes('INDICATOR')
                                                ? 'IBS'
                                                : 'EBS'}
                                        </td>
                                        <td>{ouName(row.orgUnit) || '—'}</td>
                                        <td>
                                            <Button
                                                small
                                                onClick={() =>
                                                    sendPotential(row)
                                                }
                                            >
                                                {i18n.t('Send to triage')}
                                            </Button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            ) : null

    const methodFilter = {
        // G-13: while a method is chosen the list is filtered in the browser.
        active: method !== 'ALL',
        test: (s) => method === 'ALL' || reportMethod(s) === method,
        element: (
            <div className={classes.filterActions}>
                {FILTERS.map((value) => (
                    <Button
                        key={value}
                        small
                        secondary={method !== value}
                        primary={method === value}
                        onClick={() => setMethod(value)}
                    >
                        {value === 'ALL' ? i18n.t('All') : value}
                    </Button>
                ))}
            </div>
        ),
    }

    return (
        <SignalQueue
            title={i18n.t('Incoming reports')}
            scopeLabel={
                showClosed
                    ? i18n.t('Discarded and duplicate')
                    : i18n.t('Awaiting triage')
            }
            intro={i18n.t(
                'Reports that have not passed triage. EBS and IBS are filters on this queue. A report that passes triage becomes a signal.'
            )}
            scope={showClosed ? isClosedTriage : isIncomingReport}
            openTab="triage"
            csvPrefix="incoming-reports"
            emptyText={i18n.t('No reports are waiting for triage.')}
            extraFilter={methodFilter}
            serverList={showClosed ? 'CLOSEDTRIAGE' : 'INCOMING'}
            headerActions={
                <>
                    <Button secondary onClick={() => setShowClosed((v) => !v)}>
                        {showClosed
                            ? i18n.t('Show waiting reports')
                            : i18n.t('Show discarded and duplicate')}
                    </Button>
                    <Link to="/new">
                        <Button primary>{i18n.t('New report')}</Button>
                    </Link>
                </>
            }
            extraColumns={[
                {
                    name: 'method',
                    label: i18n.t('Method'),
                    render: (s) => {
                        const ibs = reportMethod(s) === 'IBS'
                        const rule = ibs
                            ? rules.find((r) => r.hazard === s.a?.hazard && r.enabled !== false)
                            : null
                        return (
                            <>
                                {reportMethod(s)}
                                <div className={classes.sub}>
                                    {ibs
                                        ? rule
                                            ? `${s.a?.cases || '—'} vs ${rule.name || rule.type}`
                                            : i18n.t('Review the count against expected morbidity or mortality.')
                                        : optLabel('source', s.a?.source)}
                                </div>
                            </>
                        )
                    },
                },
            ]}
            footer={waitingSection}
        >
            {!can('triage') ? (
                <NoticeBox warning title={i18n.t('No access')}>
                    {i18n.t('Triage requires the triage role.')}
                </NoticeBox>
            ) : null}
            {dupHints.length ? (
                <NoticeBox warning title={i18n.t('Possible duplicates')}>
                    {i18n.t(
                        '{{n}} pairs share the same hazard and organisation unit. Open triage and mark duplicates.',
                        { n: dupHints.length }
                    )}
                </NoticeBox>
            ) : null}
        </SignalQueue>
    )
}
