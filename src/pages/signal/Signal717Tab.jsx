import i18n from '@dhis2/d2-i18n'
import {
    Button,
    DataTable,
    DataTableBody,
    DataTableCell,
    DataTableColumnHeader,
    DataTableHead,
    DataTableRow,
    InputField,
    NoticeBox,
    Radio,
    Tag,
} from '@dhis2/ui'
import { useState } from 'react'
import { OPTION_CODES } from '../../domain/ids.js'
import { optLabel } from '../../domain/options.js'
import {
    ERAS,
    compute717,
    dayOf,
    daysBetween,
    eraLabel,
    validateMilestones,
    milestoneCorrection,
    milestoneCorrectionLog,
} from '../../domain/s717.js'
import { can, isOpen } from '../../domain/store.js'
import { fmtDate, fmtDateTime, localDateInput } from '../../domain/time.js'
import { saveSingleton } from '../../domain/workflow.js'
import { FormModal } from './forms/FormModal.jsx'
import { k717, mark717Label, rec717, responseAttrs } from './helpers.js'
import { Improvement717 } from './Improvement717.jsx'
import { Kv, Section } from './Kv.jsx'
import classes from './SignalPage.module.css'

function EraForm({ sig, rec, onClose, onDone, toast }) {
    const [statuses, setStatuses] = useState(() => {
        const o = {}
        for (const e of ERAS) {
            o[e.n] = {
                status: rec['era' + e.n + 'Status'] || 'NOT_DONE',
                date: rec['era' + e.n + 'Date'] || '',
                reason: rec['era' + e.n + 'Reason'] || '',
            }
        }
        return o
    })

    return (
        <FormModal
            large
            title={`${i18n.t('Action')} · ERA · ${sig.a.key}`}
            onClose={onClose}
            onSubmit={async (err) => {
                const values = {}
                const changes = []
                for (const e of ERAS) {
                    const st = statuses[e.n].status || 'NOT_DONE'
                    const d = st === 'DONE' ? statuses[e.n].date || '' : ''
                    const r =
                        st === 'NA'
                            ? (statuses[e.n].reason || '').trim()
                            : ''
                    if (st === 'DONE' && !d) {
                        err(`ERA${e.n}: ${i18n.t('Date')}?`)
                        return false
                    }
                    if (st === 'NA' && !r) {
                        err(
                            `ERA${e.n}: ${i18n.t('Why is this action not applicable?')}?`
                        )
                        return false
                    }
                    values['era' + e.n + 'Status'] = st
                    values['era' + e.n + 'Date'] = d
                    values['era' + e.n + 'Reason'] = r
                    const before =
                        `${rec['era' + e.n + 'Status'] || 'NOT_DONE'} ${rec['era' + e.n + 'Date'] || ''}`.trim()
                    const after = `${st} ${d}`.trim()
                    if (before !== after) {
                        changes.push(`ERA${e.n}: ${before} → ${after}`)
                    }
                }
                const notif = dayOf(sig.a.notifiedAt)
                const early = ERAS.filter(
                    (e) =>
                        values['era' + e.n + 'Date'] &&
                        notif &&
                        daysBetween(notif, values['era' + e.n + 'Date']) < 0
                ).map((e) => 'ERA' + e.n)
                await saveSingleton(sig, 's717', values, {
                    attrs: responseAttrs(sig, { ...rec, ...values }),
                    logAction: 'ERA_UPDATE',
                    logReason: changes.join('; ') || '—',
                })
                const k = compute717(sig, { ...rec, ...values })
                toast(
                    k.allDone
                        ? i18n.t('All targets met')
                        : i18n.t('Saved.') +
                              (early.length
                                  ? ` · ⚠ ${early.join(', ')}`
                                  : ''),
                    { success: !early.length, warning: !!early.length }
                )
                onDone()
                return true
            }}
        >
            <p className={classes.sub}>
                {i18n.t(
                    'The early response completion date is the latest date among the applicable actions. Actions are also set automatically: ERA2 when the risk assessment is saved, and the matching action when an operational action is completed.'
                )}
            </p>
            {ERAS.map((e) => {
                const st = statuses[e.n]
                return (
                    <div key={e.n} className={classes.domain}>
                        <strong>
                            {e.n}. {eraLabel(e.n)}
                        </strong>
                        <div className={classes.radios} style={{ marginTop: 8 }}>
                            {OPTION_CODES.eraStatus.map((code) => (
                                <Radio
                                    key={code}
                                    name={`era${e.n}`}
                                    value={code}
                                    checked={st.status === code}
                                    label={optLabel('eraStatus', code)}
                                    onChange={() => {
                                        setStatuses((s) => ({
                                            ...s,
                                            [e.n]: {
                                                ...s[e.n],
                                                status: code,
                                                date:
                                                    code === 'DONE' &&
                                                    !s[e.n].date
                                                        ? localDateInput()
                                                        : s[e.n].date,
                                            },
                                        }))
                                    }}
                                />
                            ))}
                        </div>
                        {st.status === 'DONE' ? (
                            <InputField
                                type="date"
                                label={i18n.t('Date')}
                                value={st.date}
                                max={localDateInput()}
                                onChange={({ value }) =>
                                    setStatuses((s) => ({
                                        ...s,
                                        [e.n]: { ...s[e.n], date: value },
                                    }))
                                }
                            />
                        ) : null}
                        {st.status === 'NA' ? (
                            <InputField
                                label={i18n.t(
                                    'Why is this action not applicable?'
                                )}
                                value={st.reason}
                                onChange={({ value }) =>
                                    setStatuses((s) => ({
                                        ...s,
                                        [e.n]: { ...s[e.n], reason: value },
                                    }))
                                }
                            />
                        ) : null}
                    </div>
                )
            })}
        </FormModal>
    )
}

function MilestoneForm({ sig, rec, onClose, onDone, toast }) {
    const a = sig.a
    const [emergence, setEmergence] = useState(a.onset || '')
    const [detection, setDetection] = useState(dayOf(a.detectedAt) || '')
    const [notifDistrict, setNotifDistrict] = useState(rec.notifDistrict || '')
    const [notifRegion, setNotifRegion] = useState(rec.notifRegion || '')
    const [notifNational, setNotifNational] = useState(rec.notifNational || '')
    const [msEmergenceNarr, setMsEmergenceNarr] = useState(
        rec.msEmergenceNarr || ''
    )
    const [msDetectionNarr, setMsDetectionNarr] = useState(
        rec.msDetectionNarr || ''
    )
    const [msNotificationNarr, setMsNotificationNarr] = useState(
        rec.msNotificationNarr || ''
    )
    const [msResponseNarr, setMsResponseNarr] = useState(
        rec.msResponseNarr || ''
    )
    const [correctionReason, setCorrectionReason] = useState('')

    const notif =
        [notifDistrict, notifRegion, notifNational]
            .filter(Boolean)
            .sort()[0] || dayOf(a.notifiedAt)
    const issues = validateMilestones({
        emergence,
        detection,
        notification: notif,
    })

    return (
        <FormModal
            large
            title={`${i18n.t('Edit milestones')} · ${a.key}`}
            onClose={onClose}
            onSubmit={async (err) => {
                if (issues.some((i) => i.startsWith('futureDate'))) {
                    err(issues.join(' · '))
                    return false
                }
                const notifDates = [
                    notifDistrict,
                    notifRegion,
                    notifNational,
                ]
                    .filter(Boolean)
                    .sort()
                let notifiedAt = a.notifiedAt || ''
                if (
                    notifDates.length &&
                    (!notifiedAt ||
                        daysBetween(notifDates[0], dayOf(notifiedAt)) > 0)
                ) {
                    notifiedAt = notifDates[0] + 'T12:00:00.000'
                }
                const attrs = { onset: emergence }
                if (detection && detection !== dayOf(a.detectedAt)) {
                    attrs.detectedAt = detection + 'T12:00:00.000'
                }
                if (notifiedAt !== (a.notifiedAt || '')) {
                    attrs.notifiedAt = notifiedAt
                }
                const values = {
                    msEmergenceNarr,
                    msDetectionNarr,
                    msNotificationNarr,
                    msResponseNarr,
                    notifDistrict,
                    notifRegion,
                    notifNational,
                }
                const sig2 = { ...sig, a: { ...sig.a, ...attrs } }
                Object.assign(
                    attrs,
                    responseAttrs(sig2, { ...rec, ...values })
                )
                let correction
                try {
                    correction = milestoneCorrection(values, rec, correctionReason)
                } catch (error) {
                    err(i18n.t(error.message))
                    return false
                }
                await saveSingleton(sig, 's717', values, {
                    attrs,
                    logAction: correction ? 'MILESTONE_CORRECTION' : 'MILESTONE',
                    logReason: correction
                        ? milestoneCorrectionLog(correction)
                        : 'milestones updated',
                })
                toast(i18n.t('Saved.'), { success: true })
                onDone()
                return true
            }}
        >
            {issues.length ? (
                <NoticeBox warning>{issues.join(' · ')}</NoticeBox>
            ) : null}
            <InputField
                label={i18n.t('Correction reason (required when changing a saved milestone)')}
                value={correctionReason}
                onChange={({ value }) => setCorrectionReason(value)}
            />
            <div className={classes.formGrid}>
                <InputField
                    type="date"
                    label={i18n.t('Emergence (onset)')}
                    value={emergence}
                    max={localDateInput()}
                    onChange={({ value }) => setEmergence(value)}
                />
                <InputField
                    label={i18n.t('Emergence narrative: how was the date determined?')}
                    value={msEmergenceNarr}
                    onChange={({ value }) => setMsEmergenceNarr(value)}
                />
                <InputField
                    type="date"
                    label={i18n.t('Detected')}
                    value={detection}
                    max={localDateInput()}
                    onChange={({ value }) => setDetection(value)}
                />
                <InputField
                    label={i18n.t('Detection narrative')}
                    value={msDetectionNarr}
                    onChange={({ value }) => setMsDetectionNarr(value)}
                />
                <InputField
                    type="date"
                    label={i18n.t('Notified') + ' (district)'}
                    value={notifDistrict}
                    onChange={({ value }) => setNotifDistrict(value)}
                />
                <InputField
                    type="date"
                    label={i18n.t('Notified') + ' (region)'}
                    value={notifRegion}
                    onChange={({ value }) => setNotifRegion(value)}
                />
                <InputField
                    type="date"
                    label={i18n.t('Notified') + ' (national)'}
                    value={notifNational}
                    onChange={({ value }) => setNotifNational(value)}
                />
                <InputField
                    label={i18n.t('Notified')}
                    value={msNotificationNarr}
                    onChange={({ value }) => setMsNotificationNarr(value)}
                />
                <div className={classes.span2}>
                    <InputField
                        label={i18n.t('Early response completed')}
                        value={msResponseNarr}
                        onChange={({ value }) => setMsResponseNarr(value)}
                    />
                </div>
            </div>
            <p className={classes.sub}>
                {fmtDateTime(a.notifiedAt) || '—'}
            </p>
        </FormModal>
    )
}

export function Signal717Tab({ sig, onRefresh, toast }) {
    const rec = rec717(sig)
    const k = k717(sig)
    const edit = can('assess') || can('action') || can('triage')
    const [modal, setModal] = useState(null)

    return (
        <div>
            <div className={classes.k717Row}>
                {[
                    [
                        i18n.t('Detected'),
                        k.detection_.status,
                        k.detection_.days,
                        k.detection_.target,
                    ],
                    [
                        i18n.t('Notified'),
                        k.notification_.status,
                        k.notification_.days,
                        k.notification_.target,
                    ],
                    [
                        i18n.t('Early response completed'),
                        k.response_.status,
                        k.response_.days,
                        k.response_.target,
                    ],
                ].map(([title, st, days, target]) => (
                    <div key={title} className={classes.k717}>
                        <div className={classes.k717T}>{title}</div>
                        <div className={classes.k717V}>
                            {days === null || days === undefined
                                ? '—'
                                : `${days} ${i18n.t('days')}`}
                        </div>
                        <div className={classes.k717S}>
                            {i18n.t('Target')} ≤ {target} · {mark717Label(st)}
                        </div>
                    </div>
                ))}
                <div className={classes.k717}>
                    <div className={classes.k717T}>{i18n.t('Full 7-1-7')}</div>
                    <div className={classes.k717V}>
                        {mark717Label(k.full)}
                    </div>
                    <div className={classes.k717S}>
                        {k.complete
                            ? '✓ ' + i18n.t('Data complete')
                            : '⚠ ' + i18n.t('Incomplete 7-1-7 data')}
                    </div>
                </div>
            </div>

            {k.incompleteEras.length && isOpen(sig) ? (
                <NoticeBox warning>
                    {k.incompleteEras.map((n) => `ERA${n}`).join(', ')}
                </NoticeBox>
            ) : null}

            <div className={classes.grid2}>
                <div>
                    <Section
                        title={i18n.t('7-1-7 milestones')}
                        actions={
                            edit ? (
                                <Button
                                    small
                                    onClick={() => setModal('milestones')}
                                >
                                    {i18n.t('Edit milestones')}
                                </Button>
                            ) : null
                        }
                    >
                        <div className={classes.tableWrap}>
                            <DataTable>
                                <DataTableHead>
                                    <DataTableRow>
                                        <DataTableColumnHeader>
                                            {i18n.t('Interval')}
                                        </DataTableColumnHeader>
                                        <DataTableColumnHeader>
                                            {i18n.t('Date')}
                                        </DataTableColumnHeader>
                                        <DataTableColumnHeader>
                                            {i18n.t('Notes')}
                                        </DataTableColumnHeader>
                                    </DataTableRow>
                                </DataTableHead>
                                <DataTableBody>
                                    <DataTableRow>
                                        <DataTableCell>
                                            {i18n.t('Emergence (onset)')}
                                        </DataTableCell>
                                        <DataTableCell>
                                            {fmtDate(k.emergence) || '—'}
                                        </DataTableCell>
                                        <DataTableCell>
                                            {rec.msEmergenceNarr || ''}
                                        </DataTableCell>
                                    </DataTableRow>
                                    <DataTableRow>
                                        <DataTableCell>
                                            {i18n.t('Detected')}
                                        </DataTableCell>
                                        <DataTableCell>
                                            {fmtDate(k.detection) || '—'}
                                        </DataTableCell>
                                        <DataTableCell>
                                            {rec.msDetectionNarr || ''}
                                        </DataTableCell>
                                    </DataTableRow>
                                    <DataTableRow>
                                        <DataTableCell>
                                            {i18n.t('Notified')}
                                        </DataTableCell>
                                        <DataTableCell>
                                            {fmtDate(k.notification) || '—'}
                                        </DataTableCell>
                                        <DataTableCell>
                                            {rec.msNotificationNarr || ''}
                                        </DataTableCell>
                                    </DataTableRow>
                                    <DataTableRow>
                                        <DataTableCell>
                                            {i18n.t(
                                                'Early response completed'
                                            )}
                                        </DataTableCell>
                                        <DataTableCell>
                                            {fmtDate(k.completion) || '—'}
                                        </DataTableCell>
                                        <DataTableCell>
                                            {rec.msResponseNarr || ''}
                                        </DataTableCell>
                                    </DataTableRow>
                                </DataTableBody>
                            </DataTable>
                        </div>
                    </Section>

                    <Section
                        title={i18n.t('Early actions')}
                        actions={
                            edit ? (
                                <Button
                                    small
                                    primary
                                    onClick={() => setModal('eras')}
                                >
                                    {i18n.t('Edit')} ERA
                                </Button>
                            ) : null
                        }
                    >
                        <div className={classes.tableWrap}>
                            <DataTable>
                                <DataTableHead>
                                    <DataTableRow>
                                        <DataTableColumnHeader>
                                            #
                                        </DataTableColumnHeader>
                                        <DataTableColumnHeader>
                                            {i18n.t('Action')}
                                        </DataTableColumnHeader>
                                        <DataTableColumnHeader>
                                            {i18n.t('Status')}
                                        </DataTableColumnHeader>
                                        <DataTableColumnHeader>
                                            {i18n.t('Date')}
                                        </DataTableColumnHeader>
                                        <DataTableColumnHeader>
                                            {i18n.t('Days from notification')}
                                        </DataTableColumnHeader>
                                    </DataTableRow>
                                </DataTableHead>
                                <DataTableBody>
                                    {k.eras.map((e) => (
                                        <DataTableRow key={e.n}>
                                            <DataTableCell>
                                                ERA{e.n}
                                            </DataTableCell>
                                            <DataTableCell>
                                                {eraLabel(e.n)}
                                                {e.status === 'NA' &&
                                                e.reason ? (
                                                    <div
                                                        className={classes.sub}
                                                    >
                                                        {e.reason}
                                                    </div>
                                                ) : null}
                                            </DataTableCell>
                                            <DataTableCell>
                                                <Tag>
                                                    {optLabel(
                                                        'eraStatus',
                                                        e.status
                                                    )}
                                                </Tag>
                                            </DataTableCell>
                                            <DataTableCell>
                                                {fmtDate(e.date)}
                                            </DataTableCell>
                                            <DataTableCell>
                                                {e.status === 'NA'
                                                    ? 'N/A'
                                                    : e.days !== null
                                                      ? String(e.days)
                                                      : i18n.t('Not done')}
                                            </DataTableCell>
                                        </DataTableRow>
                                    ))}
                                </DataTableBody>
                            </DataTable>
                        </div>
                    </Section>
                </div>

                <div>
                    <Section title={i18n.t('Early action review held')}>
                        <div className={classes.kvGrid}>
                            <Kv label={i18n.t('Early action review held')}>
                                {rec.reviewHeld === 'true'
                                    ? i18n.t('Yes')
                                    : rec.reviewHeld === 'false'
                                      ? i18n.t('No')
                                      : '—'}
                            </Kv>
                            <Kv label={i18n.t('Date')}>
                                {fmtDate(rec.reviewDate)}
                            </Kv>
                            <Kv label={i18n.t('Event end date')}>
                                {fmtDate(rec.eventEndDate)}
                            </Kv>
                            <Kv label={i18n.t('Date of last onset')}>
                                {fmtDate(rec.lastOnset)}
                            </Kv>
                            <Kv label={i18n.t('Confirmed cases')}>
                                {rec.casesConfirmed}
                            </Kv>
                        </div>
                    </Section>
                </div>
            </div>

            <Improvement717 sig={sig} onRefresh={onRefresh} toast={toast} />

            {modal === 'eras' ? (
                <EraForm
                    sig={sig}
                    rec={rec}
                    onClose={() => setModal(null)}
                    onDone={() => {
                        setModal(null)
                        onRefresh()
                    }}
                    toast={toast}
                />
            ) : null}
            {modal === 'milestones' ? (
                <MilestoneForm
                    sig={sig}
                    rec={rec}
                    onClose={() => setModal(null)}
                    onDone={() => {
                        setModal(null)
                        onRefresh()
                    }}
                    toast={toast}
                />
            ) : null}
        </div>
    )
}
