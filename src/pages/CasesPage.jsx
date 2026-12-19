import i18n from '@dhis2/d2-i18n'
import {
    Button,
    ButtonStrip,
    CircularLoader,
    InputField,
    Modal,
    ModalActions,
    ModalContent,
    ModalTitle,
    NoticeBox,
    SingleSelectField,
    SingleSelectOption,
} from '@dhis2/ui'
import { PageHeader, useToast } from 'dhis2-app-kit'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../app/AppProvider.jsx'
import { Pager, optionItems, selectOptions } from '../app/shared.jsx'
import classes from '../App.module.css'
import {
    CASE_OUTCOMES,
    CASE_STATUSES,
    LAB_RESULTS,
    addCase,
    caseOutcomeLabel,
    caseStatusLabel,
    filterCases,
    labResultLabel,
    loadCasesSnapshot,
    syncCasesFromSignals,
    updateCase,
} from '../domain/casesRegistry.js'
import { IDS } from '../domain/ids.js'
import { optLabel } from '../domain/options.js'
import { ouName } from '../domain/store.js'
import { fmtDate } from '../domain/time.js'

const PAGE = 25

const emptyForm = () => ({
    signalId: '',
    signalKey: '',
    hazard: '',
    orgUnit: '',
    location: '',
    onset: '',
    status: 'SUSPECTED',
    outcome: 'UNKNOWN',
    labResult: 'PENDING',
})

export default function CasesPage() {
    const { S, version, can } = useApp()
    const toast = useToast()
    const [cases, setCases] = useState([])
    const [installed, setInstalled] = useState(null)
    const [readState, setReadState] = useState('LOADING')
    const [readReason, setReadReason] = useState('')
    const [busy, setBusy] = useState(true)
    const [q, setQ] = useState('')
    const [hazard, setHazard] = useState('')
    const [status, setStatus] = useState('ALL')
    const [lab, setLab] = useState('ALL')
    const [location, setLocation] = useState('')
    const [page, setPage] = useState(1)
    const [modal, setModal] = useState(false)
    const [form, setForm] = useState(emptyForm)
    const [saving, setSaving] = useState(false)
    const [formError, setFormError] = useState('')
    const savingRef = useRef(false)

    const reload = useCallback(async () => {
        setBusy(true)
        try {
            const snapshot = await loadCasesSnapshot()
            setInstalled(!['MISSING'].includes(snapshot.status))
            setCases(snapshot.cases)
            setReadState(snapshot.status)
            setReadReason(snapshot.reason || snapshot.error || '')
        } catch (e) {
            toast(e.message || String(e), { critical: true })
            setCases([])
            setReadState('FAILED')
            setReadReason(e?.message || String(e))
        } finally {
            setBusy(false)
        }
    }, [toast])

    useEffect(() => {
        reload()
    }, [reload, version])

    const filtered = useMemo(() => {
        let list = filterCases(cases, {
            q,
            hazard,
            status,
            location,
        })
        if (lab && lab !== 'ALL') {
            list = list.filter((c) => (c.labResult || 'PENDING') === lab)
        }
        return list
    }, [cases, q, hazard, status, location, lab])

    const labCounts = useMemo(() => {
        const m = { PENDING: 0, POSITIVE: 0, NEGATIVE: 0, INCONCLUSIVE: 0 }
        for (const c of cases) {
            const k = c.labResult || 'PENDING'
            if (m[k] != null) {
                m[k] += 1
            }
        }
        return m
    }, [cases])

    const pages = Math.max(1, Math.ceil(filtered.length / PAGE))
    const rows = filtered.slice((page - 1) * PAGE, page * PAGE)

    const signalOptions = useMemo(
        () =>
            (S.signals || [])
                .slice()
                .sort((a, b) =>
                    String(b.a?.detectedAt || '').localeCompare(
                        String(a.a?.detectedAt || '')
                    )
                )
                .slice(0, 200)
                .map((s) => ({
                    value: s.id,
                    label: `${s.a?.key || s.id} — ${optLabel('hazard', s.a?.hazard) || ''}`,
                    s,
                })),
        [S.signals, version]
    )

    const onPickSignal = (id) => {
        const hit = signalOptions.find((o) => o.value === id)
        if (!hit) {
            setForm((f) => ({ ...f, signalId: id }))
            return
        }
        const s = hit.s
        setForm((f) => ({
            ...f,
            signalId: s.id,
            signalKey: s.a?.key || s.id,
            hazard: s.a?.hazard || f.hazard,
            orgUnit: s.orgUnit,
            location: ouName(s.orgUnit) || f.location,
            onset: s.a?.onset || String(s.a?.detectedAt || '').slice(0, 10),
        }))
    }

    const onAdd = async () => {
        if (savingRef.current) {
            return
        }
        if (!can('cases') && !can('create')) {
            toast(i18n.t('No access'), { critical: true })
            return
        }
        savingRef.current = true
        setSaving(true)
        setFormError('')
        try {
            await addCase(form, { existing: cases })
            setModal(false)
            setForm(emptyForm())
            await reload()
            toast(i18n.t('Saved'), { success: true })
        } catch (e) {
            const msg = e.message || String(e)
            setFormError(msg)
            toast(msg, { critical: true })
        } finally {
            savingRef.current = false
            setSaving(false)
        }
    }

    const siteOptions = useMemo(() => {
        const seen = new Set()
        const list = []
        for (const ou of S.me?.organisationUnits || []) {
            if (ou?.id && !seen.has(ou.id)) {
                seen.add(ou.id)
                list.push({
                    id: ou.id,
                    name: ou.displayName || ouName(ou.id) || ou.id,
                })
            }
        }
        if (form.orgUnit && !seen.has(form.orgUnit)) {
            list.push({
                id: form.orgUnit,
                name: ouName(form.orgUnit) || form.location || form.orgUnit,
            })
        }
        return list
    }, [S.me, form.orgUnit, form.location, version])

    const openAdd = () => {
        const ou = S.me?.organisationUnits?.[0]
        setForm({
            ...emptyForm(),
            orgUnit: ou?.id || '',
            location: ou?.displayName || ouName(ou?.id) || '',
        })
        setFormError('')
        setModal(true)
    }

    const onSync = async () => {
        try {
            const r = await syncCasesFromSignals(S.signals || [], cases)
            await reload()
            toast(`Synced ${r.added} cases`, { success: true })
        } catch (e) {
            toast(e.message || String(e), { critical: true })
        }
    }

    const cycleStatus = async (c) => {
        const order = CASE_STATUSES
        const i = order.indexOf(c.status)
        const next = order[(i + 1) % order.length]
        try {
            await updateCase(c, { status: next })
            await reload()
        } catch (e) {
            toast(e.message || String(e), { critical: true })
        }
    }

    return (
        <>
            <PageHeader title={i18n.t('Cases')}>
                <ButtonStrip>
                    <Button secondary onClick={reload} loading={busy}>
                        {i18n.t('Refresh')}
                    </Button>
                    <Button
                        secondary
                        onClick={onSync}
                        disabled={!installed}
                        loading={busy}
                    >
                        {i18n.t('Sync from signals')}
                    </Button>
                    <Button
                        primary
                        disabled={!installed}
                        onClick={openAdd}
                    >
                        + {i18n.t('Add case')}
                    </Button>
                </ButtonStrip>
            </PageHeader>
            <p className={classes.sub} style={{ marginTop: -8, marginBottom: 16 }}>
                {i18n.t(
                    'Registry of confirmed and suspected cases linked to signals (lab results included).'
                )}{' '}
                <span className={classes.sub}>
                    Tracker program {IDS.cases.program} · TEI type{' '}
                    {IDS.cases.tet}
                </span>
            </p>
            <div className={classes.kpis || 'kpis'} style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
                {LAB_RESULTS.map((lr) => (
                    <button
                        key={lr}
                        type="button"
                        className={classes.link}
                        style={{
                            background:
                                lab === lr ? 'var(--sig-accent-soft, #e8f6fc)' : '#fff',
                            border: '1px solid var(--sig-border, #e2e8f0)',
                            borderRadius: 4,
                            padding: '6px 10px',
                            cursor: 'pointer',
                        }}
                        onClick={() => {
                            setLab(lab === lr ? 'ALL' : lr)
                            setPage(1)
                        }}
                    >
                        {labResultLabel(lr)}: <strong>{labCounts[lr] || 0}</strong>
                    </button>
                ))}
            </div>

            {installed === false ? (
                <NoticeBox warning title={i18n.t('Cases')}>
                    {i18n.t(
                        'Cases tracker program is not installed yet. Open Setup → Install / update metadata.'
                    )}{' '}
                    <Link to="/setup">{i18n.t('Open Setup')}</Link>
                </NoticeBox>
            ) : null}
            {['DENIED', 'FAILED', 'PARTIAL'].includes(readState) ? (
                <NoticeBox warning title={i18n.t('Cases data incomplete')}>
                    {i18n.t('The case list is not complete; no partial results are shown.')} {readReason}
                </NoticeBox>
            ) : null}

            <div className={classes.filtersCard}>
                <div className={classes.filterRow}>
                    <InputField
                        dense
                        placeholder={`${i18n.t('Search')}…`}
                        aria-label={i18n.t('Search')}
                        value={q}
                        onChange={({ value }) => {
                            setQ(value)
                            setPage(1)
                        }}
                    />
                    <SingleSelectField
                        dense
                        clearable
                        selected={hazard}
                        placeholder={i18n.t('Hazard')}
                        onChange={({ selected }) => {
                            setHazard(selected || '')
                            setPage(1)
                        }}
                    >
                        {selectOptions(optionItems('hazard'))}
                    </SingleSelectField>
                    <InputField
                        dense
                        placeholder={i18n.t('Location')}
                        value={location}
                        onChange={({ value }) => {
                            setLocation(value)
                            setPage(1)
                        }}
                    />
                    <SingleSelectField
                        dense
                        selected={status}
                        placeholder={i18n.t('Status')}
                        onChange={({ selected }) => {
                            setStatus(selected)
                            setPage(1)
                        }}
                    >
                        <SingleSelectOption value="ALL" label={i18n.t('All')} />
                        {CASE_STATUSES.map((s) => (
                            <SingleSelectOption
                                key={s}
                                value={s}
                                label={caseStatusLabel(s)}
                            />
                        ))}
                    </SingleSelectField>
                </div>
            </div>

            {busy && installed === null ? (
                <div className={classes.loading}>
                    <CircularLoader />
                </div>
            ) : installed && !filtered.length ? (
                <NoticeBox title={i18n.t('Cases')}>
                    {i18n.t('No cases match these filters.')}{' '}
                    {i18n.t(
                        'Use Add case or Sync from signals to populate the registry.'
                    )}
                </NoticeBox>
            ) : installed ? (
                <div className={classes.listPanel}>
                    <table className={classes.dataTable}>
                        <thead>
                            <tr>
                                <th>{i18n.t('Case ID')}</th>
                                <th>{i18n.t('Linked signal')}</th>
                                <th>{i18n.t('Hazard')}</th>
                                <th>{i18n.t('Location')}</th>
                                <th>{i18n.t('Onset')}</th>
                                <th>{i18n.t('Outcome')}</th>
                                <th>{i18n.t('Lab')}</th>
                                <th>{i18n.t('Status')}</th>
                                <th>{i18n.t('Actions')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((c) => (
                                <tr key={c.uid || c.id}>
                                    <td>
                                        <span className={classes.key}>{c.id}</span>
                                    </td>
                                    <td>
                                        {c.signalId ? (
                                            <Link
                                                className={classes.keyLink}
                                                to={`/signal/${c.signalId}`}
                                            >
                                                {c.signalKey || c.signalId}
                                            </Link>
                                        ) : (
                                            '—'
                                        )}
                                    </td>
                                    <td>
                                        {optLabel('hazard', c.hazard) ||
                                            c.hazard ||
                                            '—'}
                                    </td>
                                    <td>{c.location || '—'}</td>
                                    <td>{fmtDate(c.onset) || c.onset || '—'}</td>
                                    <td>
                                        <span
                                            className={`${classes.pill} ${classes.pillLow}`}
                                        >
                                            {caseOutcomeLabel(c.outcome)}
                                        </span>
                                    </td>
                                    <td>{labResultLabel(c.labResult)}</td>
                                    <td>
                                        <span
                                            className={`${classes.pill} ${
                                                c.status === 'CONFIRMED'
                                                    ? classes.pillOk
                                                    : c.status === 'PROBABLE'
                                                      ? classes.pillMed
                                                      : classes.pillLow
                                            }`}
                                        >
                                            {caseStatusLabel(c.status)}
                                        </span>
                                    </td>
                                    <td>
                                        <Button
                                            small
                                            secondary
                                            onClick={() => cycleStatus(c)}
                                        >
                                            {i18n.t('Advance status')}
                                        </Button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    <Pager
                        shown={rows.length}
                        total={filtered.length}
                        page={page}
                        pages={pages}
                        setPage={setPage}
                    />
                </div>
            ) : null}

            {modal ? (
                <Modal onClose={() => setModal(false)} large>
                    <ModalTitle>{i18n.t('Add case')}</ModalTitle>
                    <ModalContent>
                        {formError ? (
                            <NoticeBox error title={i18n.t('Case not saved')}>
                                {formError}
                            </NoticeBox>
                        ) : null}
                        <div className={classes.formGrid}>
                            <SingleSelectField
                                dense
                                clearable
                                label={i18n.t('Linked signal')}
                                selected={form.signalId}
                                onChange={({ selected }) =>
                                    onPickSignal(selected || '')
                                }
                            >
                                {selectOptions(signalOptions)}
                            </SingleSelectField>
                            <SingleSelectField
                                dense
                                clearable
                                label={i18n.t('Hazard')}
                                selected={form.hazard}
                                onChange={({ selected }) =>
                                    setForm((f) => ({
                                        ...f,
                                        hazard: selected || '',
                                    }))
                                }
                            >
                                {selectOptions(optionItems('hazard'))}
                            </SingleSelectField>
                            <SingleSelectField
                                dense
                                label={i18n.t('Site')}
                                selected={form.orgUnit}
                                onChange={({ selected }) =>
                                    setForm((f) => ({
                                        ...f,
                                        orgUnit: selected || '',
                                        location:
                                            ouName(selected) ||
                                            siteOptions.find(
                                                (o) => o.id === selected
                                            )?.name ||
                                            '',
                                    }))
                                }
                            >
                                {siteOptions.map((o) => (
                                    <SingleSelectOption
                                        key={o.id}
                                        value={o.id}
                                        label={o.name}
                                    />
                                ))}
                            </SingleSelectField>
                            <InputField
                                dense
                                type="date"
                                label={i18n.t('Onset')}
                                value={form.onset}
                                onChange={({ value }) =>
                                    setForm((f) => ({ ...f, onset: value }))
                                }
                            />
                            <SingleSelectField
                                dense
                                label={i18n.t('Status')}
                                selected={form.status}
                                onChange={({ selected }) =>
                                    setForm((f) => ({ ...f, status: selected }))
                                }
                            >
                                {CASE_STATUSES.map((s) => (
                                    <SingleSelectOption
                                        key={s}
                                        value={s}
                                        label={caseStatusLabel(s)}
                                    />
                                ))}
                            </SingleSelectField>
                            <SingleSelectField
                                dense
                                label={i18n.t('Outcome')}
                                selected={form.outcome}
                                onChange={({ selected }) =>
                                    setForm((f) => ({
                                        ...f,
                                        outcome: selected,
                                    }))
                                }
                            >
                                {CASE_OUTCOMES.map((s) => (
                                    <SingleSelectOption
                                        key={s}
                                        value={s}
                                        label={caseOutcomeLabel(s)}
                                    />
                                ))}
                            </SingleSelectField>
                            <SingleSelectField
                                dense
                                label={i18n.t('Lab result')}
                                selected={form.labResult}
                                onChange={({ selected }) =>
                                    setForm((f) => ({
                                        ...f,
                                        labResult: selected,
                                    }))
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
                    </ModalContent>
                    <ModalActions>
                        <ButtonStrip end>
                            <Button secondary onClick={() => setModal(false)}>
                                {i18n.t('Cancel')}
                            </Button>
                            <Button
                                primary
                                onClick={onAdd}
                                disabled={saving}
                                loading={saving}
                            >
                                {i18n.t('Save')}
                            </Button>
                        </ButtonStrip>
                    </ModalActions>
                </Modal>
            ) : null}
        </>
    )
}
