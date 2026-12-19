import i18n from '@dhis2/d2-i18n'
import { CircularLoader, NoticeBox, Tab, TabBar } from '@dhis2/ui'
import { useCallback, useEffect, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { useToast } from '../app/shared.jsx'
import { loadSignal } from '../domain/store.js'
import { utcStamp } from '../domain/time.js'
import { setAttrs } from '../domain/workflow.js'
import { isEventRecord } from '../domain/workflowChain.js'
import { ActionBar } from './signal/ActionBar.jsx'
import { ActionForm } from './signal/forms/ActionForm.jsx'
import { AssignForm } from './signal/forms/AssignForm.jsx'
import { CloseForm } from './signal/forms/CloseForm.jsx'
import { LinkForm } from './signal/forms/LinkForm.jsx'
import { NotifyForm } from './signal/forms/NotifyForm.jsx'
import { ReopenForm } from './signal/forms/ReopenForm.jsx'
import { RiskForm } from './signal/forms/RiskForm.jsx'
import { TriageForm } from './signal/forms/TriageForm.jsx'
import { VerifyForm } from './signal/forms/VerifyForm.jsx'
import { IhrDecision } from './signal/IhrDecision.jsx'
import { Signal717Tab } from './signal/Signal717Tab.jsx'
import { SignalEnrichTab } from './signal/SignalEnrichTab.jsx'
import { SignalHeader } from './signal/SignalHeader.jsx'
import classes from './signal/SignalPage.module.css'
import { ActionsTab } from './signal/tabs/ActionsTab.jsx'
import { EventsHistoryTab } from './signal/tabs/EventsHistoryTab.jsx'
import { NotificationsTab } from './signal/tabs/NotificationsTab.jsx'
import { OverviewTab } from './signal/tabs/OverviewTab.jsx'
import { RelatedTab } from './signal/tabs/RelatedTab.jsx'
import { ResponseTab } from './signal/tabs/ResponseTab.jsx'
import { TimelineTab } from './signal/tabs/TimelineTab.jsx'

const TABS = [
    ['overview', () => i18n.t('Overview')],
    ['triage', () => i18n.t('Triage')],
    ['verification', () => i18n.t('Verification')],
    ['risk', () => i18n.t('Risk assessment')],
    ['actions', () => i18n.t('Early actions')],
    ['response', () => i18n.t('Control measures')],
    ['s717', () => '7-1-7'],
    ['enrich', () => i18n.t('Enrichment')],
    ['timeline', () => i18n.t('Timeline')],
    ['related', () => i18n.t('Related')],
    ['notifications', () => i18n.t('Notifications')],
]

export default function SignalPage() {
    const { id } = useParams()
    const [params] = useSearchParams()
    const toast = useToast()
    const [sig, setSig] = useState(null)
    const [error, setError] = useState(null)
    const [loading, setLoading] = useState(true)
    const [tab, setTab] = useState('overview')
    const [modal, setModal] = useState(null)

    const refresh = useCallback(async () => {
        if (!id) {return}
        const full = await loadSignal(id)
        setSig(full)
        return full
    }, [id])

    useEffect(() => {
        let cancelled = false
        setLoading(true)
        setError(null)
        const requested = params.get('tab')
        setTab(
            TABS.some(([key]) => key === requested) ? requested : 'overview'
        )
        ;(async () => {
            try {
                const full = await loadSignal(id)
                if (!cancelled) {
                    setSig(full)
                    setLoading(false)
                }
            } catch (e) {
                if (!cancelled) {
                    setError(e?.message || String(e))
                    setLoading(false)
                }
            }
        })()
        return () => {
            cancelled = true
        }
    }, [id, params])

    const done = useCallback(
        async (nextTab) => {
            setModal(null)
            await refresh()
            if (nextTab) {setTab(nextTab)}
        },
        [refresh]
    )

    const onLifecycleAction = useCallback(
        async (act) => {
            if (!act?.action || !sig) {
                return
            }
            const [kind, value] = act.action.split(':')
            if (kind === 'tab') {
                setTab(value)
                return
            }
            if (kind === 'modal') {
                setModal({ type: value })
                return
            }
            if (kind === 'quick' && value === 'complete') {
                try {
                    await setAttrs(
                        sig,
                        {
                            responseDoneAt: utcStamp(),
                            responseStartAt:
                                sig.a.responseStartAt || utcStamp(),
                        },
                        'RESPONSE_COMPLETE',
                        'Lifecycle strip'
                    )
                    toast(i18n.t('Response marked complete.'), {
                        success: true,
                    })
                    await refresh()
                } catch (e) {
                    toast(e.message || String(e), { critical: true })
                }
            }
        },
        [sig, refresh, toast]
    )

    if (loading) {
        return (
            <div className={classes.loadingWrap} role="status">
                <CircularLoader />
                <span>{i18n.t('Loading…')}</span>
            </div>
        )
    }

    if (error || !sig) {
        return (
            <div className={classes.errorBox}>
                <NoticeBox error title={i18n.t('Signal')}>
                    {error || i18n.t('Signal')}
                </NoticeBox>
            </div>
        )
    }

    return (
        <div>
            <SignalHeader
                sig={sig}
                onLifecycleAction={onLifecycleAction}
                actionBar={
                    <ActionBar
                        sig={sig}
                        onTriage={() => setModal({ type: 'triage' })}
                        onVerify={() => setModal({ type: 'verify' })}
                        onRisk={(opts) =>
                            setModal({ type: 'risk', pre: !!opts?.pre })
                        }
                        onAction={(ev) =>
                            setModal({ type: 'action', ev: ev || null })
                        }
                        onClose={(opts) =>
                            setModal({ type: 'close', admin: !!opts?.admin })
                        }
                        onReopen={() => setModal({ type: 'reopen' })}
                        onAssign={() => setModal({ type: 'assign' })}
                        onNotify={(opts) =>
                            setModal({
                                type: 'notify',
                                templateId: opts?.templateId,
                                sector: opts?.sector,
                            })
                        }
                        onLink={() => setModal({ type: 'link' })}
                        onCompleteResponse={() =>
                            onLifecycleAction({
                                action: 'quick:complete',
                            })
                        }
                        onAar={() => setTab('s717')}
                    />
                }
            />

            {isEventRecord(sig) ? (
                <IhrDecision sig={sig} onSaved={refresh} />
            ) : null}

            <TabBar>
                {TABS.map(([key, label]) => (
                    <Tab
                        key={key}
                        selected={tab === key}
                        onClick={() => setTab(key)}
                    >
                        {label()}
                    </Tab>
                ))}
            </TabBar>

            <div className={classes.tabBody}>
                {tab === 'overview' ? (
                    <OverviewTab
                        sig={sig}
                        onOpen717={() => setTab('s717')}
                    />
                ) : null}
                {tab === 'triage' ? (
                    <EventsHistoryTab
                        sig={sig}
                        stage="triage"
                        onOpenForm={() => setModal({ type: 'triage' })}
                    />
                ) : null}
                {tab === 'verification' ? (
                    <EventsHistoryTab
                        sig={sig}
                        stage="verification"
                        onOpenForm={() => setModal({ type: 'verify' })}
                    />
                ) : null}
                {tab === 'risk' ? (
                    <EventsHistoryTab
                        sig={sig}
                        stage="risk"
                        onOpenForm={() => setModal({ type: 'risk' })}
                    />
                ) : null}
                {tab === 'actions' ? (
                    <ActionsTab
                        sig={sig}
                        onAdd={() => setModal({ type: 'action' })}
                        onEdit={(ev) => setModal({ type: 'action', ev })}
                    />
                ) : null}
                {tab === 'response' ? (
                    <ResponseTab sig={sig} toast={toast} />
                ) : null}
                {tab === 's717' ? (
                    <Signal717Tab
                        sig={sig}
                        onRefresh={refresh}
                        toast={toast}
                    />
                ) : null}
                {tab === 'enrich' ? (
                    <SignalEnrichTab
                        sig={sig}
                        onRefresh={refresh}
                        toast={toast}
                    />
                ) : null}
                {tab === 'timeline' ? (
                    <TimelineTab
                        sig={sig}
                        onStepAction={onLifecycleAction}
                    />
                ) : null}
                {tab === 'related' ? (
                    <RelatedTab
                        sig={sig}
                        onRefresh={refresh}
                        toast={toast}
                        onOpenLink={() => setModal({ type: 'link' })}
                    />
                ) : null}
                {tab === 'notifications' ? (
                    <NotificationsTab
                        sig={sig}
                        onNotify={() => setModal({ type: 'notify' })}
                    />
                ) : null}
            </div>

            {modal?.type === 'triage' ? (
                <TriageForm
                    sig={sig}
                    onClose={() => setModal(null)}
                    onDone={done}
                    toast={toast}
                />
            ) : null}
            {modal?.type === 'verify' ? (
                <VerifyForm
                    sig={sig}
                    onClose={() => setModal(null)}
                    onDone={done}
                    toast={toast}
                    onNotifySector={(opts) =>
                        setModal({
                            type: 'notify',
                            templateId: opts.templateId,
                            sector: opts.sector,
                        })
                    }
                />
            ) : null}
            {modal?.type === 'risk' ? (
                <RiskForm
                    sig={sig}
                    pre={!!modal.pre}
                    onClose={() => setModal(null)}
                    onDone={done}
                    toast={toast}
                />
            ) : null}
            {modal?.type === 'action' ? (
                <ActionForm
                    sig={sig}
                    ev={modal.ev}
                    onClose={() => setModal(null)}
                    onDone={done}
                    toast={toast}
                />
            ) : null}
            {modal?.type === 'close' ? (
                <CloseForm
                    sig={sig}
                    admin={!!modal.admin}
                    onClose={() => setModal(null)}
                    onDone={done}
                    toast={toast}
                />
            ) : null}
            {modal?.type === 'reopen' ? (
                <ReopenForm
                    sig={sig}
                    onClose={() => setModal(null)}
                    onDone={done}
                    toast={toast}
                />
            ) : null}
            {modal?.type === 'assign' ? (
                <AssignForm
                    sig={sig}
                    onClose={() => setModal(null)}
                    onDone={done}
                    toast={toast}
                />
            ) : null}
            {modal?.type === 'notify' ? (
                <NotifyForm
                    sig={sig}
                    templateId={modal.templateId}
                    sector={modal.sector}
                    onClose={() => setModal(null)}
                    onDone={done}
                    toast={toast}
                />
            ) : null}
            {modal?.type === 'link' ? (
                <LinkForm
                    sig={sig}
                    onClose={() => setModal(null)}
                    onDone={done}
                    toast={toast}
                />
            ) : null}
        </div>
    )
}
