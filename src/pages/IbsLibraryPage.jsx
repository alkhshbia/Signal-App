import i18n from '@dhis2/d2-i18n'
import {
    DataTable,
    DataTableBody,
    DataTableCell,
    DataTableColumnHeader,
    DataTableHead,
    DataTableRow,
    NoticeBox,
} from '@dhis2/ui'
import { PageHeader, useToast } from 'dhis2-app-kit'
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../app/AppProvider.jsx'
import classes from '../App.module.css'
import { cfg } from '../domain/config.js'
import { optLabel } from '../domain/options.js'
import { fmtDateTime } from '../domain/time.js'
import { IbsScanControls } from './admin/IbsScanControls.jsx'

/**
 * First-class IBS threshold definitions library (WHO: threshold → Signal, not Alert).
 */
export default function IbsLibraryPage() {
    const { can, version, me, reloadConfig, refreshSignals } = useApp()
    const toast = useToast()
    const c = cfg()
    const rules = useMemo(() => c?.ibsRules || [], [c, version])
    const enabled = rules.filter((r) => r.enabled !== false)

    return (
        <>
            <PageHeader title={i18n.t('IBS thresholds')}>
                {can('configure') ? (
                    <Link className={classes.link} to="/admin/ibs">
                        {i18n.t('Edit rules & run scan')} →
                    </Link>
                ) : null}
            </PageHeader>
            <NoticeBox title={i18n.t('WHO note')}>
                {i18n.t(
                    'Crossing an IBS alert threshold creates a Signal for triage/verification — not a WHO Alert. Alerts follow risk assessment when intervention is required.'
                )}
            </NoticeBox>
            {can('scan') && !can('configure') && rules.length ? (
                <div className={classes.section} style={{ marginTop: 12 }}>
                    <IbsScanControls
                        me={me}
                        toast={toast}
                        onDone={async () => {
                            await reloadConfig?.()
                            await refreshSignals?.()
                        }}
                    />
                </div>
            ) : null}
            {c?.lastScan ? (
                <p className={classes.muted} style={{ marginTop: 12 }}>
                    {i18n.t('Last scan')}: {fmtDateTime(c.lastScan.at)} ·{' '}
                    {JSON.stringify(c.lastScan.result || {})}
                </p>
            ) : null}
            <p className={classes.muted}>
                {i18n.t('{{n}} enabled / {{t}} total rules', {
                    n: enabled.length,
                    t: rules.length,
                })}
            </p>
            {!rules.length ? (
                <NoticeBox title={i18n.t('No rules')}>
                    {i18n.t(
                        'No IBS threshold rules yet. Admins can seed defaults under Configuration → IBS.'
                    )}{' '}
                    {can('configure') ? (
                        <Link to="/admin/ibs">{i18n.t('Open IBS configuration')}</Link>
                    ) : null}
                </NoticeBox>
            ) : (
                <div className={classes.tableWrap} style={{ marginTop: 12 }}>
                    <DataTable>
                        <DataTableHead>
                            <DataTableRow>
                                <DataTableColumnHeader>
                                    {i18n.t('Status')}
                                </DataTableColumnHeader>
                                <DataTableColumnHeader>
                                    {i18n.t('Name')}
                                </DataTableColumnHeader>
                                <DataTableColumnHeader>
                                    {i18n.t('Hazard')}
                                </DataTableColumnHeader>
                                <DataTableColumnHeader>
                                    {i18n.t('Type')}
                                </DataTableColumnHeader>
                                <DataTableColumnHeader>
                                    {i18n.t('Threshold')}
                                </DataTableColumnHeader>
                                <DataTableColumnHeader>
                                    {i18n.t('Weeks / level')}
                                </DataTableColumnHeader>
                            </DataTableRow>
                        </DataTableHead>
                        <DataTableBody>
                            {rules.map((r) => (
                                <DataTableRow key={r.id}>
                                    <DataTableCell>
                                        {r.enabled !== false
                                            ? i18n.t('On')
                                            : i18n.t('Off')}
                                    </DataTableCell>
                                    <DataTableCell>
                                        {r.name || r.id}
                                    </DataTableCell>
                                    <DataTableCell>
                                        {optLabel('hazard', r.hazard)}
                                    </DataTableCell>
                                    <DataTableCell>{r.type}</DataTableCell>
                                    <DataTableCell>
                                        {r.type === 'ABSOLUTE'
                                            ? r.value
                                            : `${r.value} (min ${r.min || '—'})`}
                                    </DataTableCell>
                                    <DataTableCell>
                                        {r.weeks || '—'} / L{r.level || '—'}
                                    </DataTableCell>
                                </DataTableRow>
                            ))}
                        </DataTableBody>
                    </DataTable>
                </div>
            )}
            <div style={{ marginTop: 16 }}>
                <Link className={classes.link} to="/incoming?origin=IBS">
                    {i18n.t('View IBS-origin signals')} →
                </Link>
            </div>
        </>
    )
}
