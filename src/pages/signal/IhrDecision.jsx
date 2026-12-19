import i18n from '@dhis2/d2-i18n'
import {
    Button,
    NoticeBox,
    SingleSelectField,
    SingleSelectOption,
    TextAreaField,
} from '@dhis2/ui'
import { useCallback, useEffect, useState } from 'react'
import { useToast } from '../../app/shared.jsx'
import classes from '../../App.module.css'
import { newUid } from '../../domain/api.js'
import { loadIhrRecords, saveIhrRecords } from '../../domain/ewarStore.js'
import { utcStamp } from '../../domain/time.js'
import { setAttrs } from '../../domain/workflow.js'

export function IhrDecision({ sig, onSaved }) {
    const toast = useToast()
    const [rows, setRows] = useState([])
    const [kind, setKind] = useState('CONSULTATION')
    const [detail, setDetail] = useState('')
    const [busy, setBusy] = useState(false)

    const reload = useCallback(async () => {
        const all = await loadIhrRecords()
        setRows(all.filter((row) => row.signalId === sig.id))
    }, [sig.id])

    useEffect(() => {
        reload().catch((e) => toast(e.message || String(e), { critical: true }))
    }, [reload, toast])

    const save = async () => {
        setBusy(true)
        try {
            const all = await loadIhrRecords()
            const rec = {
                id: newUid(),
                kind,
                article: kind === 'NOTIFICATION' ? '6' : '8',
                title: sig.a?.title || sig.a?.key || '',
                detail,
                orgUnit: sig.orgUnit,
                hazard: sig.a?.hazard || '',
                createdAt: new Date().toISOString(),
                signalId: sig.id,
            }
            await saveIhrRecords([rec, ...all])
            if (kind === 'NOTIFICATION' && !sig.a?.notifiedAt) {
                await setAttrs(
                    sig,
                    { notifiedAt: utcStamp() },
                    'IHR_EVENT',
                    'IHR notification recorded on this event'
                )
            }
            setDetail('')
            await reload()
            if (onSaved) {
                await onSaved()
            }
            toast(i18n.t('IHR decision saved on this event.'), {
                success: true,
            })
        } catch (e) {
            toast(e.message || String(e), { critical: true })
        } finally {
            setBusy(false)
        }
    }

    return (
        <div className={classes.card} style={{ marginBottom: 16 }}>
            <h2 className={classes.sectionTitle}>{i18n.t('IHR decision')}</h2>
            <p className={classes.sub}>
                {i18n.t(
                    'Record the IHR consultation or notification on this event. The event is not entered again.'
                )}
            </p>
            {rows.length ? (
                <ul>
                    {rows.map((row) => (
                        <li key={row.id}>
                            {row.kind} · Art. {row.article}
                            {row.detail ? ` — ${row.detail}` : ''}
                        </li>
                    ))}
                </ul>
            ) : (
                <NoticeBox title={i18n.t('IHR decision')}>
                    {i18n.t('No IHR decision is recorded on this event.')}
                </NoticeBox>
            )}
            <SingleSelectField
                label={i18n.t('Type')}
                selected={kind}
                onChange={({ selected }) => setKind(selected)}
            >
                <SingleSelectOption
                    value="CONSULTATION"
                    label={i18n.t('IHR consultation (Article 8)')}
                />
                <SingleSelectOption
                    value="NOTIFICATION"
                    label={i18n.t('IHR notification (Article 6)')}
                />
            </SingleSelectField>
            <TextAreaField
                label={i18n.t('Detail')}
                value={detail}
                onChange={({ value }) => setDetail(value)}
            />
            <Button primary onClick={save} loading={busy}>
                {i18n.t('Save IHR decision')}
            </Button>
        </div>
    )
}
