import i18n from '@dhis2/d2-i18n'
import { Button, NoticeBox } from '@dhis2/ui'
import { PageHeader, useToast } from 'dhis2-app-kit'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../app/AppProvider.jsx'
import { ResourceFields } from '../app/shared.jsx'
import classes from '../App.module.css'
import { loadSystemMe, saveSystemMe } from '../domain/ewarStore.js'
import {
    computeSiteKpis,
    loadReportingSites,
    weekStartOf,
} from '../domain/reportingSites.js'

export default function SystemMePage() {
    const { S } = useApp()
    const toast = useToast()
    const [doc, setDoc] = useState(null)
    const [site, setSite] = useState(null)

    useEffect(() => {
        ;(async () => {
            setDoc(await loadSystemMe())
            const st = await loadReportingSites()
            setSite(computeSiteKpis(st, weekStartOf()))
        })().catch((e) => toast(e.message || String(e), { critical: true }))
    }, [toast])

    const save = async () => {
        setDoc(await saveSystemMe(doc))
        toast(i18n.t('Saved.'), { success: true })
    }

    if (!doc) {
        return <p>{i18n.t('Loading…')}</p>
    }

    const verified = (S.signals || []).filter((s) => s.a?.verifiedAt).length
    const assessed = (S.signals || []).filter((s) => s.a?.assessedAt).length

    return (
        <>
            <PageHeader title={i18n.t('System M&E')}>
                <Link className={classes.link} to="/dashboard/k717">
                    {i18n.t('Event 7-1-7 monitoring')} →
                </Link>
            </PageHeader>
            <NoticeBox title={i18n.t('Separate from event monitoring')}>
                {i18n.t(
                    'This page watches the surveillance system: reporting completeness, verification, assessment, and the resources the poster names. It is not the follow-up of one event.'
                )}
            </NoticeBox>
            <div className="kpis" style={{ marginTop: 12 }}>
                <div className="kpi">
                    <div className="kpi-label">{i18n.t('Signals')}</div>
                    <div className="kpi-value">{(S.signals || []).length}</div>
                </div>
                <div className="kpi">
                    <div className="kpi-label">{i18n.t('Verified events')}</div>
                    <div className="kpi-value">{verified}</div>
                </div>
                <div className="kpi">
                    <div className="kpi-label">{i18n.t('Assessed')}</div>
                    <div className="kpi-value">{assessed}</div>
                </div>
                <div className="kpi">
                    <div className="kpi-label">{i18n.t('Completeness %')}</div>
                    <div className="kpi-value">
                        {site?.completenessPct ?? '—'}
                    </div>
                </div>
            </div>
            <h3>{i18n.t('Resources')}</h3>
            <ResourceFields
                doc={doc}
                setDoc={setDoc}
                coordinationLabel={i18n.t('Coordination and political commitment')}
                notesLabel={i18n.t('System M&E notes')}
            />
            <Button primary onClick={save}>
                {i18n.t('Save')}
            </Button>
        </>
    )
}
