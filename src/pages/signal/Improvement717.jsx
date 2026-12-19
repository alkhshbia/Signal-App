import i18n from '@dhis2/d2-i18n'
import {
    Button,
    CheckboxField,
    DataTable,
    DataTableBody,
    DataTableCell,
    DataTableColumnHeader,
    DataTableHead,
    DataTableRow,
    InputField,
    NoticeBox,
    SingleSelectField,
    SingleSelectOption,
    Tag,
    TextAreaField,
} from '@dhis2/ui'
import { useEffect, useState } from 'react'
import { selectOptions } from '../../app/shared.jsx'
import {
    bottleneckValues,
    bottlenecksOf,
    correctiveValues,
    correctivesFor,
    correctivesOf,
    logSummary,
    validateBottleneck,
    validateCorrective,
} from '../../domain/improvement717.js'
import { optLabel } from '../../domain/options.js'
import { loadDeletionRecovery } from '../../domain/recovery.js'
import {
    JEE_AREAS,
    categoryLabel,
    clearStageCache,
    taxonomy,
} from '../../domain/s717.js'
import { can } from '../../domain/store.js'
import { fmtDate, localDateInput } from '../../domain/time.js'
import { deleteEvent, saveEvent } from '../../domain/workflow.js'
import { FormModal } from './forms/FormModal.jsx'
import { optionItems } from './helpers.js'
import { Section } from './Kv.jsx'
import classes from './SignalPage.module.css'

const FIELD_LABELS = () => ({
    beKind: i18n.t('Type'),
    beInterval: i18n.t('Interval'),
    beDescription: i18n.t('Description'),
    caBottleneck: i18n.t('Linked bottleneck'),
    caDescription: i18n.t('Description'),
    caTerm: i18n.t('Term'),
    caStatus: i18n.t('Status'),
    caCompleted: i18n.t('Completed on'),
    caEnd: i18n.t('End date'),
})

const missingMessage = (keys) =>
    i18n.t('Check these fields: {{fields}}', {
        fields: keys.map((k) => FIELD_LABELS()[k] || k).join(', '),
        interpolation: { escapeValue: false },
    })

function BottleneckForm({ sig, ev, onClose, onDone, toast }) {
    const [v, setV] = useState(() => ({
        beKind: 'BOTTLENECK',
        beInterval: 'DETECTION',
        beCategory: '',
        beJee: '',
        beDescription: '',
        beTop: '',
        ...(ev ? ev.v : {}),
    }))
    const set = (k) => (x) => setV((o) => ({ ...o, [k]: x.selected ?? x.value ?? x.checked }))
    const cats = taxonomy()
    return (
        <FormModal
            title={`${ev ? i18n.t('Edit') : i18n.t('Add')} · ${i18n.t('Bottleneck or enabler')} · ${sig.a.key}`}
            onClose={onClose}
            onSubmit={async (err) => {
                const problems = validateBottleneck(v)
                if (problems.length) {
                    err(missingMessage(problems))
                    return false
                }
                const values = bottleneckValues(v)
                await saveEvent(sig, 'bottleneck', ev, values, {
                    logAction: ev ? 'BOTTLENECK_UPDATE' : 'BOTTLENECK_ADD',
                    logReason: logSummary(optLabel('beKind', values.beKind), values),
                })
                clearStageCache()
                toast(i18n.t('Saved.'), { success: true })
                onDone()
                return true
            }}
        >
            <div className={classes.stack}>
                <SingleSelectField label={FIELD_LABELS().beKind} required selected={v.beKind} onChange={set('beKind')}>
                    {selectOptions(optionItems('beKind'))}
                </SingleSelectField>
                <SingleSelectField label={FIELD_LABELS().beInterval} required selected={v.beInterval} onChange={set('beInterval')}>
                    {selectOptions(optionItems('interval717'))}
                </SingleSelectField>
                <SingleSelectField
                    label={i18n.t('Category (7-1-7 taxonomy)')}
                    filterable
                    clearable
                    selected={cats.some((c) => c.code === v.beCategory) ? v.beCategory : ''}
                    onChange={set('beCategory')}
                >
                    {cats.map((c) => (
                        <SingleSelectOption
                            key={c.code}
                            value={c.code}
                            label={`${c.code} · ${categoryLabel(c.code, v.beKind)}`}
                        />
                    ))}
                </SingleSelectField>
                <SingleSelectField
                    label={i18n.t('JEE technical area')}
                    filterable
                    clearable
                    selected={JEE_AREAS.some(([c]) => c === v.beJee) ? v.beJee : ''}
                    onChange={set('beJee')}
                >
                    {JEE_AREAS.map(([code, label]) => (
                        <SingleSelectOption key={code} value={code} label={`${code} · ${label}`} />
                    ))}
                </SingleSelectField>
                <TextAreaField label={FIELD_LABELS().beDescription} required rows={3} value={v.beDescription} onChange={set('beDescription')} />
                <CheckboxField
                    label={i18n.t('Top priority')}
                    checked={v.beTop === 'true' || v.beTop === true}
                    onChange={({ checked }) => setV((o) => ({ ...o, beTop: checked ? 'true' : '' }))}
                />
            </div>
        </FormModal>
    )
}

function CorrectiveForm({ sig, ev, bottleneck, onClose, onDone, toast }) {
    const bns = bottlenecksOf(sig).filter((b) => b.v.beKind !== 'ENABLER')
    const [v, setV] = useState(() => ({
        caBottleneck: bottleneck || (bns[0] ? bns[0].event : ''),
        caDescription: '',
        caTerm: 'IMMEDIATE',
        caPerson: '',
        caInstitution: '',
        caStart: '',
        caEnd: '',
        caStatus: 'NOT_STARTED',
        caCompleted: '',
        caTop: '',
        caOpportunities: '',
        caTimeframe: '',
        ...(ev ? ev.v : {}),
    }))
    const set = (k) => (x) => setV((o) => ({ ...o, [k]: x.selected ?? x.value }))
    return (
        <FormModal
            large
            title={`${ev ? i18n.t('Edit') : i18n.t('Add')} · ${i18n.t('Corrective action')} · ${sig.a.key}`}
            onClose={onClose}
            onSubmit={async (err) => {
                const problems = validateCorrective(v, {
                    bottlenecks: bns,
                    today: localDateInput(new Date()),
                })
                if (problems.length) {
                    err(missingMessage(problems))
                    return false
                }
                const values = correctiveValues(v)
                await saveEvent(sig, 'corrective', ev, values, {
                    logAction: ev ? 'CORRECTIVE_UPDATE' : 'CORRECTIVE_ADD',
                    logReason: `${logSummary(i18n.t('Corrective action'), values)} · ${optLabel('caStatus', values.caStatus)}`,
                })
                clearStageCache()
                toast(i18n.t('Saved.'), { success: true })
                onDone()
                return true
            }}
        >
            <div className={classes.stack}>
                <SingleSelectField label={FIELD_LABELS().caBottleneck} required selected={bns.some((b) => b.event === v.caBottleneck) ? v.caBottleneck : ''} onChange={set('caBottleneck')}>
                    {bns.map((b) => (
                        <SingleSelectOption
                            key={b.event}
                            value={b.event}
                            label={`${optLabel('interval717', b.v.beInterval)} · ${String(b.v.beDescription || '').slice(0, 80)}`}
                        />
                    ))}
                </SingleSelectField>
                <TextAreaField label={FIELD_LABELS().caDescription} required rows={3} value={v.caDescription} onChange={set('caDescription')} />
                <div className={classes.grid2}>
                    <SingleSelectField label={FIELD_LABELS().caTerm} required selected={v.caTerm} onChange={set('caTerm')}>
                        {selectOptions(optionItems('caTerm'))}
                    </SingleSelectField>
                    <SingleSelectField label={FIELD_LABELS().caStatus} required selected={v.caStatus} onChange={set('caStatus')}>
                        {selectOptions(optionItems('caStatus'))}
                    </SingleSelectField>
                    <InputField label={i18n.t('Responsible person')} value={v.caPerson} onChange={set('caPerson')} />
                    <InputField label={i18n.t('Institution')} value={v.caInstitution} onChange={set('caInstitution')} />
                    <InputField type="date" label={i18n.t('Start date')} value={v.caStart} onChange={set('caStart')} />
                    <InputField type="date" label={FIELD_LABELS().caEnd} value={v.caEnd} onChange={set('caEnd')} />
                    {v.caStatus === 'COMPLETED' ? (
                        <InputField type="date" required label={FIELD_LABELS().caCompleted} value={v.caCompleted} onChange={set('caCompleted')} />
                    ) : null}
                    <InputField label={i18n.t('Timeframe')} value={v.caTimeframe} onChange={set('caTimeframe')} />
                </div>
                <TextAreaField label={i18n.t('Opportunities')} rows={2} value={v.caOpportunities} onChange={set('caOpportunities')} />
                <CheckboxField
                    label={i18n.t('Top priority')}
                    checked={v.caTop === 'true'}
                    onChange={({ checked }) => setV((o) => ({ ...o, caTop: checked ? 'true' : '' }))}
                />
            </div>
        </FormModal>
    )
}

function DeleteForm({ sig, ev, kind, onClose, onDone, toast }) {
    const [reason, setReason] = useState('')
    const linked = kind === 'bottleneck' ? correctivesFor(sig, ev.event).length : 0
    return (
        <FormModal
            destructive
            submitLabel={i18n.t('Delete')}
            title={`${i18n.t('Delete')} · ${sig.a.key}`}
            onClose={onClose}
            onSubmit={async (err) => {
                if (linked) {
                    err(i18n.t('Delete or relink its corrective actions first.'))
                    return false
                }
                if (!reason.trim()) {
                    err(i18n.t('Give a reason.'))
                    return false
                }
                await deleteEvent(
                    sig,
                    ev,
                    kind === 'bottleneck' ? 'BOTTLENECK_DELETE' : 'CORRECTIVE_DELETE',
                    `${logSummary(kind, ev.v)} · ${reason.trim()}`
                )
                clearStageCache()
                toast(i18n.t('Deleted.'), { success: true })
                onDone()
                return true
            }}
        >
            <p>{String(ev.v.beDescription || ev.v.caDescription || '')}</p>
            <TextAreaField label={i18n.t('Reason')} required rows={2} value={reason} onChange={({ value }) => setReason(value)} />
        </FormModal>
    )
}

/** Bottlenecks, enablers and corrective actions on the 7-1-7 tab (L-01). */
export function Improvement717({ sig, onRefresh, toast }) {
    const edit = can('assess') || can('action')
    const administrator = can('configure')
    const [modal, setModal] = useState(null)
    const [recoveryMarkers, setRecoveryMarkers] = useState([])
    const bns = bottlenecksOf(sig)
    const cas = correctivesOf(sig)
    const done = () => {
        setModal(null)
        onRefresh()
    }
    useEffect(() => {
        if (!administrator) {
            return undefined
        }
        let active = true
        loadDeletionRecovery(sig.id)
            .then((markers) => {
                if (active) {
                    setRecoveryMarkers(markers)
                }
            })
            .catch(() => {
                if (active) {
                    setRecoveryMarkers([])
                }
            })
        return () => {
            active = false
        }
    }, [administrator, sig.id])
    const descOf = (id) => {
        const b = bns.find((x) => x.event === id)
        return b ? String(b.v.beDescription || '') : '—'
    }
    const rowActions = (kind, ev) =>
        edit ? (
            <div className={classes.row}>
                <Button small secondary onClick={() => setModal({ kind, ev })}>
                    {i18n.t('Edit')}
                </Button>
                <Button small destructive secondary onClick={() => setModal({ kind: 'delete', target: kind, ev })}>
                    {i18n.t('Delete')}
                </Button>
            </div>
        ) : null

    return (
        <div>
            {administrator && recoveryMarkers.length ? (
                <NoticeBox error title={i18n.t('Manual recovery required')}>
                    {recoveryMarkers.map((marker) => (
                        <div key={marker.id}>
                            {i18n.t('A deletion could not be completed for {{signal}}. Event {{event}} requires administrator recovery.', {
                                signal: marker.signalKey || sig.a.key,
                                event: marker.eventId,
                                interpolation: { escapeValue: false },
                            })}
                            <div>{i18n.t('Recovery marker')}: {marker.id}</div>
                        </div>
                    ))}
                </NoticeBox>
            ) : null}
            <Section
                title={i18n.t('Bottlenecks and enablers')}
                actions={
                    edit ? (
                        <Button small primary onClick={() => setModal({ kind: 'bottleneck' })}>
                            {i18n.t('Add bottleneck or enabler')}
                        </Button>
                    ) : null
                }
            >
                {bns.length ? (
                    <div className={classes.tableWrap}>
                        <DataTable>
                            <DataTableHead>
                                <DataTableRow>
                                    <DataTableColumnHeader>{i18n.t('Type')}</DataTableColumnHeader>
                                    <DataTableColumnHeader>{i18n.t('Interval')}</DataTableColumnHeader>
                                    <DataTableColumnHeader>{i18n.t('Category')}</DataTableColumnHeader>
                                    <DataTableColumnHeader>JEE</DataTableColumnHeader>
                                    <DataTableColumnHeader>{i18n.t('Description')}</DataTableColumnHeader>
                                    <DataTableColumnHeader>{i18n.t('Top priority')}</DataTableColumnHeader>
                                    <DataTableColumnHeader />
                                </DataTableRow>
                            </DataTableHead>
                            <DataTableBody>
                                {bns.map((b) => (
                                    <DataTableRow key={b.event}>
                                        <DataTableCell>
                                            <Tag positive={b.v.beKind === 'ENABLER'} negative={b.v.beKind !== 'ENABLER'}>
                                                {optLabel('beKind', b.v.beKind)}
                                            </Tag>
                                        </DataTableCell>
                                        <DataTableCell>{optLabel('interval717', b.v.beInterval)}</DataTableCell>
                                        <DataTableCell>{categoryLabel(b.v.beCategory, b.v.beKind)}</DataTableCell>
                                        <DataTableCell>{b.v.beJee || ''}</DataTableCell>
                                        <DataTableCell>{b.v.beDescription}</DataTableCell>
                                        <DataTableCell>{b.v.beTop === 'true' ? i18n.t('Yes') : ''}</DataTableCell>
                                        <DataTableCell>{rowActions('bottleneck', b)}</DataTableCell>
                                    </DataTableRow>
                                ))}
                            </DataTableBody>
                        </DataTable>
                    </div>
                ) : (
                    <p className={classes.muted}>{i18n.t('No bottlenecks or enablers recorded.')}</p>
                )}
            </Section>

            <Section
                title={i18n.t('Corrective actions')}
                actions={
                    edit ? (
                        <Button
                            small
                            primary
                            disabled={!bns.some((b) => b.v.beKind !== 'ENABLER')}
                            onClick={() => setModal({ kind: 'corrective' })}
                        >
                            {i18n.t('Add corrective action')}
                        </Button>
                    ) : null
                }
            >
                {cas.length ? (
                    <div className={classes.tableWrap}>
                        <DataTable>
                            <DataTableHead>
                                <DataTableRow>
                                    <DataTableColumnHeader>{i18n.t('Linked bottleneck')}</DataTableColumnHeader>
                                    <DataTableColumnHeader>{i18n.t('Description')}</DataTableColumnHeader>
                                    <DataTableColumnHeader>{i18n.t('Term')}</DataTableColumnHeader>
                                    <DataTableColumnHeader>{i18n.t('Responsible person')}</DataTableColumnHeader>
                                    <DataTableColumnHeader>{i18n.t('End date')}</DataTableColumnHeader>
                                    <DataTableColumnHeader>{i18n.t('Status')}</DataTableColumnHeader>
                                    <DataTableColumnHeader />
                                </DataTableRow>
                            </DataTableHead>
                            <DataTableBody>
                                {cas.map((c) => (
                                    <DataTableRow key={c.event}>
                                        <DataTableCell>{descOf(c.v.caBottleneck)}</DataTableCell>
                                        <DataTableCell>{c.v.caDescription}</DataTableCell>
                                        <DataTableCell>{optLabel('caTerm', c.v.caTerm)}</DataTableCell>
                                        <DataTableCell>{[c.v.caPerson, c.v.caInstitution].filter(Boolean).join(' · ')}</DataTableCell>
                                        <DataTableCell>{fmtDate(c.v.caEnd)}</DataTableCell>
                                        <DataTableCell>
                                            <Tag positive={c.v.caStatus === 'COMPLETED'} negative={c.v.caStatus === 'STUCK'}>
                                                {optLabel('caStatus', c.v.caStatus)}
                                            </Tag>
                                            {c.v.caStatus === 'COMPLETED' && c.v.caCompleted ? (
                                                <div className={classes.sub}>{fmtDate(c.v.caCompleted)}</div>
                                            ) : null}
                                        </DataTableCell>
                                        <DataTableCell>{rowActions('corrective', c)}</DataTableCell>
                                    </DataTableRow>
                                ))}
                            </DataTableBody>
                        </DataTable>
                    </div>
                ) : (
                    <p className={classes.muted}>
                        {bns.some((b) => b.v.beKind !== 'ENABLER')
                            ? i18n.t('No corrective actions recorded.')
                            : i18n.t('Add a bottleneck first, then link corrective actions to it.')}
                    </p>
                )}
            </Section>

            {modal && modal.kind === 'bottleneck' ? (
                <BottleneckForm sig={sig} ev={modal.ev} onClose={() => setModal(null)} onDone={done} toast={toast} />
            ) : null}
            {modal && modal.kind === 'corrective' ? (
                <CorrectiveForm sig={sig} ev={modal.ev} onClose={() => setModal(null)} onDone={done} toast={toast} />
            ) : null}
            {modal && modal.kind === 'delete' ? (
                <DeleteForm sig={sig} ev={modal.ev} kind={modal.target} onClose={() => setModal(null)} onDone={done} toast={toast} />
            ) : null}
        </div>
    )
}
