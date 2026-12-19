import i18n from '@dhis2/d2-i18n'
import {
    Button,
    ButtonStrip,
    Checkbox,
    InputField,
    NoticeBox,
    SingleSelectField,
    SingleSelectOption,
    TextAreaField,
} from '@dhis2/ui'
import { PageHeader, useToast } from 'dhis2-app-kit'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useApp } from '../app/AppProvider.jsx'
import { TestDataMark } from '../app/TestDataMark.jsx'
import classes from '../App.module.css'
import { deriveAlerts } from '../domain/alerts.js'
import {
    LAB_RESULTS,
    labResultLabel,
} from '../domain/casesRegistry.js'
import {
    addLineListRow,
    addTeamMember,
    getOrCreateInvestigation,
    loadInvestigations,
    putInvestigation,
    recordLabConfirm,
    saveInvestigations,
    setCaseDefinition,
    startInvestigation,
    toggleStep,
} from '../domain/investigation.js'
import { optLabel } from '../domain/options.js'
import { isTestSurveillanceRecord } from '../domain/testRecords.js'
import { fmtDateTime } from '../domain/time.js'
import { setAttrs } from '../domain/workflow.js'

/**
 * Alert-linked outbreak investigation (WHO Module 12 / Box 18) + line list (R4).
 */
export default function InvestigationPage() {
    const { S, can, refreshSignals } = useApp()
    const toast = useToast()
    const [params] = useSearchParams()
    const signalId = params.get('signal') || ''
    const sig = useMemo(
        () => (S?.signals || []).find((s) => s.id === signalId),
        [S?.signals, signalId]
    )
    const [state, setState] = useState({ bySignal: {} })
    const [busy, setBusy] = useState(true)
    const [defText, setDefText] = useState('')
    const [member, setMember] = useState({ name: '', role: '' })
    const [row, setRow] = useState({
        caseKey: '',
        onset: '',
        status: 'SUSPECTED',
        labResult: 'PENDING',
    })

    const reload = useCallback(async () => {
        setBusy(true)
        try {
            setState(await loadInvestigations())
        } catch (e) {
            toast(e.message || String(e), { critical: true })
        } finally {
            setBusy(false)
        }
    }, [toast])

    useEffect(() => {
        reload()
    }, [reload])

    const inv = signalId ? state.bySignal?.[signalId] : null
    const alertChoices = useMemo(
        () => deriveAlerts(S?.signals || [], {}).alerts || [],
        [S?.signals]
    )

    const persist = async (nextInv) => {
        const next = putInvestigation(state, nextInv)
        setState(next)
        await saveInvestigations(next)
    }

    const ensure = async () => {
        if (!sig) {
            return null
        }
        const { state: st, inv: i } = getOrCreateInvestigation(
            state,
            sig.id,
            sig.a?.key || ''
        )
        setState(st)
        await saveInvestigations(st)
        return i
    }

    const onStart = async () => {
        let i = inv || (await ensure())
        if (!i) {
            return
        }
        i = startInvestigation(i)
        await persist(i)
        try {
            // Best-effort TEI attr if present in metadata; clock also lives in dataStore.
            await setAttrs(
                sig,
                { investigationStartedAt: i.startedAt },
                'INVESTIGATION_START',
                i18n.t('Investigation started')
            )
            await refreshSignals?.()
        } catch (e) {
            console.warn(e)
        }
        toast(i18n.t('Investigation started'), { success: true })
    }

    if (!signalId) {
        return (
            <>
                <PageHeader title={i18n.t('Investigation')} />
                <NoticeBox>
                    {i18n.t(
                        'Choose an alert to open its investigation. The form loads the investigation stored for that signal.'
                    )}
                </NoticeBox>
                {alertChoices.some((a) =>
                    isTestSurveillanceRecord(a.signalTitle)
                ) ? (
                    <NoticeBox warning title={i18n.t('Test data')}>
                        {i18n.t(
                            'Some titles are marked [DUMMY / NOT REAL]. Those rows are test data, not live surveillance. The records were not deleted.'
                        )}
                    </NoticeBox>
                ) : null}
                {!alertChoices.length ? (
                    <p className={classes.muted}>
                        {i18n.t(
                            'No public-health alerts yet. Alerts appear after risk assessment when early action is decided.'
                        )}
                    </p>
                ) : (
                    <ul style={{ marginTop: 12 }}>
                        {alertChoices.map((a) => (
                            <li key={a.signalId} style={{ marginBottom: 8 }}>
                                <Link
                                    className={classes.link}
                                    to={`/investigation?signal=${a.signalId}`}
                                >
                                    {a.signalKey}
                                </Link>
                                {a.signalTitle ? ` · ${a.signalTitle}` : ''}
                                <TestDataMark record={a.signalTitle} />
                            </li>
                        ))}
                    </ul>
                )}
                <p>
                    <Link className={classes.link} to="/alerts">
                        {i18n.t('Alerts')} →
                    </Link>
                </p>
            </>
        )
    }

    if (!sig) {
        return (
            <>
                <PageHeader title={i18n.t('Investigation')} />
                <NoticeBox warning>{i18n.t('Signal not found')}</NoticeBox>
            </>
        )
    }

    return (
        <>
            <PageHeader
                title={i18n.t('Investigation')}
            >
                <Link className={classes.link} to={`/signal/${sig.id}`}>
                    {i18n.t('Open signal')} →
                </Link>
            </PageHeader>
            <p className={classes.sub}>
                {sig.a?.key}
                {sig.a?.title ? ` · ${sig.a.title}` : ''}
                <TestDataMark record={sig} />
            </p>
            <NoticeBox title={i18n.t('WHO Box 18')}>
                {i18n.t(
                    '10-step outbreak investigation linked to this Alert. Starting sets the investigation clock for the ≤72h KPI.'
                )}
            </NoticeBox>
            {!can('alerts') && !can('assess') && !can('triage') ? (
                <NoticeBox warning>{i18n.t('No access')}</NoticeBox>
            ) : null}
            {busy ? <p>{i18n.t('Loading…')}</p> : null}
            <div style={{ marginTop: 12 }}>
                <p>
                    <strong>{i18n.t('Started')}:</strong>{' '}
                    {inv?.startedAt
                        ? fmtDateTime(inv.startedAt)
                        : i18n.t('Not started')}
                    {' · '}
                    <strong>{i18n.t('Lab confirmed')}:</strong>{' '}
                    {inv?.labConfirmedAt
                        ? fmtDateTime(inv.labConfirmedAt)
                        : '—'}
                </p>
                {!inv?.startedAt ? (
                    <Button primary onClick={onStart}>
                        {i18n.t('Start investigation')}
                    </Button>
                ) : null}
            </div>

            {inv ? (
                <>
                    <h3 style={{ marginTop: 24 }}>
                        {i18n.t('Checklist (Box 18)')}
                    </h3>
                    <ul style={{ listStyle: 'none', padding: 0 }}>
                        {inv.steps.map((s) => (
                            <li key={s.id} style={{ marginBottom: 8 }}>
                                <Checkbox
                                    checked={!!s.done}
                                    label={s.label}
                                    onChange={({ checked }) =>
                                        persist(
                                            toggleStep(inv, s.id, checked)
                                        ).catch((e) =>
                                            toast(String(e), {
                                                critical: true,
                                            })
                                        )
                                    }
                                />
                            </li>
                        ))}
                    </ul>

                    <h3>{i18n.t('Outbreak case definition')}</h3>
                    <TextAreaField
                        value={defText || inv.caseDefinition?.text || ''}
                        rows={3}
                        onChange={({ value }) => setDefText(value)}
                    />
                    <Button
                        small
                        style={{ marginTop: 8 }}
                        onClick={() =>
                            persist(
                                setCaseDefinition(
                                    inv,
                                    defText || inv.caseDefinition?.text || ''
                                )
                            )
                                .then(() =>
                                    toast(i18n.t('Saved.'), {
                                        success: true,
                                    })
                                )
                                .catch((e) =>
                                    toast(String(e), { critical: true })
                                )
                        }
                    >
                        {i18n.t('Save definition')} (v
                        {(inv.caseDefinition?.version || 0) +
                            (defText &&
                            defText !== inv.caseDefinition?.text
                                ? 1
                                : 0)}
                        )
                    </Button>

                    <h3 style={{ marginTop: 24 }}>{i18n.t('Team')}</h3>
                    <ButtonStrip>
                        <InputField
                            label={i18n.t('Name')}
                            value={member.name}
                            onChange={({ value }) =>
                                setMember((m) => ({ ...m, name: value }))
                            }
                        />
                        <InputField
                            label={i18n.t('Role')}
                            value={member.role}
                            onChange={({ value }) =>
                                setMember((m) => ({ ...m, role: value }))
                            }
                        />
                        <Button
                            onClick={() => {
                                if (!member.name) {
                                    return
                                }
                                persist(addTeamMember(inv, member))
                                    .then(() =>
                                        setMember({ name: '', role: '' })
                                    )
                                    .catch((e) =>
                                        toast(String(e), { critical: true })
                                    )
                            }}
                        >
                            {i18n.t('Add')}
                        </Button>
                    </ButtonStrip>
                    <ul>
                        {(inv.team || []).map((t) => (
                            <li key={t.id}>
                                {t.name} — {t.role}
                            </li>
                        ))}
                    </ul>

                    <h3>{i18n.t('Line list')}</h3>
                    <div
                        style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(4, 1fr)',
                            gap: 8,
                        }}
                    >
                        <InputField
                            label={i18n.t('Case ID')}
                            value={row.caseKey}
                            onChange={({ value }) =>
                                setRow((r) => ({ ...r, caseKey: value }))
                            }
                        />
                        <InputField
                            type="date"
                            label={i18n.t('Onset')}
                            value={row.onset}
                            onChange={({ value }) =>
                                setRow((r) => ({ ...r, onset: value }))
                            }
                        />
                        <SingleSelectField
                            label={i18n.t('Status')}
                            selected={row.status}
                            onChange={({ selected }) =>
                                setRow((r) => ({ ...r, status: selected }))
                            }
                        >
                            {[
                                'SUSPECTED',
                                'PROBABLE',
                                'CONFIRMED',
                                'UNDER_INVESTIGATION',
                            ].map((s) => (
                                <SingleSelectOption
                                    key={s}
                                    value={s}
                                    label={optLabel('caseClassification', s) || s}
                                />
                            ))}
                        </SingleSelectField>
                        <SingleSelectField
                            label={i18n.t('Lab result')}
                            selected={row.labResult}
                            onChange={({ selected }) =>
                                setRow((r) => ({ ...r, labResult: selected }))
                            }
                        >
                            {LAB_RESULTS.map((s) => (
                                <SingleSelectOption
                                    key={s}
                                    value={s}
                                    label={labResultLabel(s)}
                                />
                            ))}
                        </SingleSelectField>
                    </div>
                    <Button
                        style={{ marginTop: 8 }}
                        onClick={() =>
                            persist(addLineListRow(inv, row))
                                .then(() =>
                                    setRow({
                                        caseKey: '',
                                        onset: '',
                                        status: 'SUSPECTED',
                                        labResult: 'PENDING',
                                    })
                                )
                                .catch((e) =>
                                    toast(String(e), { critical: true })
                                )
                        }
                    >
                        {i18n.t('Add line-list row')}
                    </Button>
                    <div className={classes.tableWrap} style={{ marginTop: 12 }}>
                        <table className={classes.dataTable}>
                            <thead>
                                <tr>
                                    <th>{i18n.t('Case ID')}</th>
                                    <th>{i18n.t('Onset')}</th>
                                    <th>{i18n.t('Status')}</th>
                                    <th>{i18n.t('Lab')}</th>
                                    <th />
                                </tr>
                            </thead>
                            <tbody>
                                {(inv.lineList || []).map((r) => (
                                    <tr key={r.id}>
                                        <td>{r.caseKey || '—'}</td>
                                        <td>{r.onset || '—'}</td>
                                        <td>{r.status}</td>
                                        <td>
                                            {labResultLabel(r.labResult)}
                                            {r.labAt
                                                ? ` · ${fmtDateTime(r.labAt)}`
                                                : ''}
                                        </td>
                                        <td>
                                            {r.labResult === 'PENDING' ? (
                                                <Button
                                                    small
                                                    onClick={() =>
                                                        persist(
                                                            recordLabConfirm(
                                                                inv,
                                                                r.id,
                                                                'POSITIVE'
                                                            )
                                                        ).catch((e) =>
                                                            toast(String(e), {
                                                                critical: true,
                                                            })
                                                        )
                                                    }
                                                >
                                                    {i18n.t('Confirm lab +')}
                                                </Button>
                                            ) : null}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </>
            ) : (
                <p className={classes.muted} style={{ marginTop: 16 }}>
                    {i18n.t('Start investigation to create the record.')}
                </p>
            )}
        </>
    )
}
