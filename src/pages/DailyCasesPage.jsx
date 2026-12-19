import i18n from '@dhis2/d2-i18n'
import { Button, InputField, NoticeBox } from '@dhis2/ui'
import { PageHeader, useToast } from 'dhis2-app-kit'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import classes from '../App.module.css'
import { loadCasesSnapshot } from '../domain/casesRegistry.js'
import {
    loadDailyCaseMeta,
    saveDailyCaseMeta,
} from '../domain/ewarStore.js'
import { ouName } from '../domain/store.js'
import { dailyCaseTable } from '../domain/whoPack.js'

export default function DailyCasesPage() {
    const toast = useToast()
    const [cases, setCases] = useState([])
    const [meta, setMeta] = useState({ asOf: '', footnotes: '' })
    const [busy, setBusy] = useState(true)
    const [readState, setReadState] = useState('LOADING')
    const [readReason, setReadReason] = useState('')
    const [metaError, setMetaError] = useState('')

    useEffect(() => {
        ;(async () => {
            setBusy(true)
            const [caseResult, metaResult] = await Promise.allSettled([
                loadCasesSnapshot(),
                loadDailyCaseMeta(),
            ])
            const snapshot = caseResult.status === 'fulfilled'
                ? caseResult.value
                : { cases: [], status: 'FAILED', reason: 'REQUEST_FAILED', error: caseResult.reason?.message }
            setCases(snapshot.cases)
            setReadState(snapshot.status)
            setReadReason(snapshot.reason || snapshot.error || '')
            if (metaResult.status === 'fulfilled') {
                setMeta(metaResult.value)
                setMetaError('')
            } else {
                setMetaError(metaResult.reason?.message || String(metaResult.reason))
            }
        })()
            .catch((e) => toast(e.message || String(e), { critical: true }))
            .finally(() => setBusy(false))
    }, [toast])

    const table = useMemo(
        () => dailyCaseTable(cases, { level: 2, asOf: meta.asOf }),
        [cases, meta.asOf]
    )

    const save = async () => {
        if (metaError || !['COMPLETE', 'EMPTY'].includes(readState)) {return}
        setMeta(await saveDailyCaseMeta({ ...meta, asOf: meta.asOf || table.asOf }))
        toast(i18n.t('Saved.'), { success: true })
    }

    return (
        <>
            <PageHeader title={i18n.t('Daily cases')}>
                <Link className={classes.link} to="/cases">
                    {i18n.t('Cases')} →
                </Link>
            </PageHeader>
            <NoticeBox>
                {i18n.t(
                    'Suspected, confirmed, and probable cases and deaths by place, case fatality among confirmed cases, and recovered. Cases stay in Tracker.'
                )}
            </NoticeBox>
            {busy ? <p>{i18n.t('Loading…')}</p> : null}
            {['DENIED', 'FAILED', 'PARTIAL'].includes(readState) ? (
                <NoticeBox warning title={i18n.t('Daily cases incomplete')}>
                    {i18n.t('A complete, authorized case read is required to calculate daily cases.')} {readReason}
                </NoticeBox>
            ) : null}
            {readState === 'MISSING' ? (
                <NoticeBox warning title={i18n.t('Daily cases')}>
                    {i18n.t('The Cases program is not installed.')} <Link to="/setup">{i18n.t('Open Setup')}</Link>
                </NoticeBox>
            ) : null}
            {metaError ? <NoticeBox error title={i18n.t('Daily cases metadata')}>{metaError}</NoticeBox> : null}
            <InputField
                type="date"
                label={i18n.t('Data as of')}
                value={meta.asOf || table.asOf}
                disabled={!['COMPLETE', 'EMPTY'].includes(readState)}
                onChange={({ value }) => setMeta({ ...meta, asOf: value })}
            />
            <InputField
                label={i18n.t('Footnotes (imported cases)')}
                value={meta.footnotes || ''}
                disabled={!['COMPLETE', 'EMPTY'].includes(readState)}
                onChange={({ value }) => setMeta({ ...meta, footnotes: value })}
            />
            <Button onClick={save} disabled={metaError || !['COMPLETE', 'EMPTY'].includes(readState)}>{i18n.t('Save data-as-of date')}</Button>
            {['COMPLETE', 'EMPTY'].includes(readState) ? <div className={classes.tableWrap} style={{ marginTop: 16 }}>
                <table className={classes.dataTable}>
                    <thead>
                        <tr>
                            <th>{i18n.t('Place')}</th>
                            <th className="num">{i18n.t('Suspected')}</th>
                            <th className="num">{i18n.t('Probable')}</th>
                            <th className="num">{i18n.t('Confirmed')}</th>
                            <th className="num">{i18n.t('Deaths confirmed')}</th>
                            <th className="num">{i18n.t('CFR confirmed %')}</th>
                            <th className="num">{i18n.t('Recovered')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {table.rows.map((r) => (
                            <tr key={r.ou}>
                                <td>{ouName(r.ou) || r.ou}</td>
                                <td className="num">
                                    {r.suspected} / {r.deathsSuspected} d
                                </td>
                                <td className="num">
                                    {r.probable} / {r.deathsProbable} d
                                </td>
                                <td className="num">
                                    {r.confirmed} / {r.deathsConfirmed} d
                                </td>
                                <td className="num">{r.deathsConfirmed}</td>
                                <td className="num">
                                    {r.cfrConfirmed ?? '—'}
                                </td>
                                <td className="num">{r.recovered}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div> : null}
            <p className="muted">
                {i18n.t('Data as of')} {meta.asOf || table.asOf || '—'}
                {meta.footnotes ? ` · ${meta.footnotes}` : ''}
            </p>
        </>
    )
}
