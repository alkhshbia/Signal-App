import i18n from '@dhis2/d2-i18n'
import {
    Button,
    CircularLoader,
    NoticeBox,
    Tab,
    TabBar,
} from '@dhis2/ui'
import { PageHeader, useToast } from 'dhis2-app-kit'
import { useCallback, useEffect, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { useApp } from '../app/AppProvider.jsx'
import classes from '../App.module.css'
import { cfg, saveConfig } from '../domain/config.js'
import { ADMIN_TABS, setPath } from './admin/adminUtils.js'
import { AiTab } from './admin/AiTab.jsx'
import { ContactsTab } from './admin/ContactsTab.jsx'
import { DefinitionsTab } from './admin/DefinitionsTab.jsx'
import { EiosTab } from './admin/EiosTab.jsx'
import { GeneralTab } from './admin/GeneralTab.jsx'
import { HazardsTab } from './admin/HazardsTab.jsx'
import { HistoryTab } from './admin/HistoryTab.jsx'
import { IbsTab } from './admin/IbsTab.jsx'
import { RiskTab } from './admin/RiskTab.jsx'
import { RulesTab } from './admin/RulesTab.jsx'
import { SlaTab } from './admin/SlaTab.jsx'
import { SourcesTab } from './admin/SourcesTab.jsx'
import { TaxonomyTab } from './admin/TaxonomyTab.jsx'
import { TemplatesTab } from './admin/TemplatesTab.jsx'
import { UsersTab } from './admin/UsersTab.jsx'

export default function AdminPage() {
    const { tab: tabParam } = useParams()
    const navigate = useNavigate()
    const { can, me, S, reloadConfig, refreshSignals, version } = useApp()
    const toast = useToast()
    const tab = ADMIN_TABS.some((t) => t.id === tabParam)
        ? tabParam
        : 'general'

    const [draft, setDraft] = useState(null)
    const [dirty, setDirty] = useState(false)
    const [saving, setSaving] = useState(false)

    useEffect(() => {
        if (!can('configure')) {return}
        const c = cfg()
        if (c) {
            setDraft(JSON.parse(JSON.stringify(c)))
            setDirty(false)
        }
    }, [can, version])

    const mark = useCallback((path, value) => {
        setDraft((d) => setPath(d, path, value))
        setDirty(true)
    }, [])

    const update = useCallback((fn) => {
        setDraft((d) => {
            const next = JSON.parse(JSON.stringify(d))
            fn(next)
            return next
        })
        setDirty(true)
    }, [])

    if (!can('configure')) {
        return (
            <>
                <PageHeader title={i18n.t('Configuration')} />
                <NoticeBox error title={i18n.t('No access')}>
                    {i18n.t(
                        'Configuration requires an administrator-approved role. Ask your DHIS2 administrator to review your access, then reload.'
                    )}{' '}
                    <a href="#/setup">{i18n.t('Open Setup')}</a>
                </NoticeBox>
            </>
        )
    }

    if (!tabParam) {
        return <Navigate to="/admin/general" replace />
    }

    if (!draft) {
        return (
            <>
                <PageHeader title={i18n.t('Configuration')} />
                <div className={classes.loading}>
                    <CircularLoader />
                </div>
            </>
        )
    }

    const onSave = async () => {
        setSaving(true)
        try {
            const saved = await saveConfig(draft, me.username)
            await reloadConfig?.()
            setDirty(false)
            setDraft(JSON.parse(JSON.stringify(draft)))
            toast(i18n.t('Configuration saved'), { success: true })
            if (saved && saved._privateSharing === 'failed') {
                toast(
                    i18n.t(
                        'Contacts were saved, but their sharing could not be limited to the SIG groups. Check the sharing of the dataStore key signal-mgmt/contacts.'
                    ),
                    { warning: true }
                )
            }
        } catch (e) {
            toast(e.message || String(e), { critical: true })
        } finally {
            setSaving(false)
        }
    }

    const onCancel = () => {
        setDraft(JSON.parse(JSON.stringify(cfg())))
        setDirty(false)
    }

    return (
        <>
            <PageHeader title={i18n.t('Configuration')}>
                <div className={classes.saveBar}>
                    {dirty ? (
                        <span className={classes.dirtyDot}>
                            ● {i18n.t('Unsaved changes')}
                        </span>
                    ) : null}
                    <Button secondary disabled={!dirty} onClick={onCancel}>
                        {i18n.t('Cancel')}
                    </Button>
                    <Button
                        primary
                        disabled={!dirty}
                        loading={saving}
                        onClick={onSave}
                    >
                        {i18n.t('Save')}
                    </Button>
                </div>
            </PageHeader>

            <TabBar scrollable>
                {ADMIN_TABS.map((t) => (
                    <Tab
                        key={t.id}
                        selected={tab === t.id}
                        onClick={() => navigate(`/admin/${t.id}`)}
                    >
                        {t.label}
                    </Tab>
                ))}
            </TabBar>

            <div className={classes.tabPanel}>
                {tab === 'general' && (
                    <GeneralTab draft={draft} mark={mark} S={S} />
                )}
                {tab === 'hazards' && (
                    <HazardsTab draft={draft} mark={mark} update={update} />
                )}
                {tab === 'sla' && <SlaTab draft={draft} mark={mark} />}
                {tab === 'definitions' && (
                    <DefinitionsTab draft={draft} update={update} mark={mark} />
                )}
                {tab === 'ibs' && (
                    <IbsTab
                        draft={draft}
                        mark={mark}
                        update={update}
                        dirty={dirty}
                        me={me}
                        toast={toast}
                        setDraft={setDraft}
                        setDirty={setDirty}
                        reloadConfig={reloadConfig}
                        refreshSignals={refreshSignals}
                    />
                )}
                {tab === 'risk' && (
                    <RiskTab draft={draft} mark={mark} update={update} />
                )}
                {tab === 's717' && (
                    <TaxonomyTab draft={draft} mark={mark} update={update} S={S} />
                )}
                {tab === 'contacts' && (
                    <ContactsTab
                        draft={draft}
                        mark={mark}
                        update={update}
                        toast={toast}
                    />
                )}
                {tab === 'templates' && (
                    <TemplatesTab draft={draft} mark={mark} update={update} />
                )}
                {tab === 'rules' && (
                    <RulesTab draft={draft} mark={mark} update={update} />
                )}
                {tab === 'ai' && (
                    <AiTab
                        draft={draft}
                        mark={mark}
                        update={update}
                        toast={toast}
                    />
                )}
                {tab === 'sources' && (
                    <SourcesTab
                        draft={draft}
                        update={update}
                        toast={toast}
                    />
                )}
                {tab === 'eios' && (
                    <EiosTab draft={draft} mark={mark} S={S} toast={toast} />
                )}
                {tab === 'users' && <UsersTab toast={toast} />}
                {tab === 'history' && (
                    <HistoryTab
                        setDraft={setDraft}
                        setDirty={setDirty}
                        navigate={navigate}
                        toast={toast}
                    />
                )}
            </div>
        </>
    )
}

