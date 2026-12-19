import i18n from '@dhis2/d2-i18n'
import {
    DataTable,
    DataTableBody,
    DataTableCell,
    DataTableColumnHeader,
    DataTableHead,
    DataTableRow,
    NoticeBox,
    Tab,
    TabBar,
} from '@dhis2/ui'
import { PageHeader } from 'dhis2-app-kit'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../app/AppProvider.jsx'
import classes from '../App.module.css'
import { cfg } from '../domain/config.js'
import { optLabel } from '../domain/options.js'

/**
 * First-class surveillance case definitions + EBS event definitions library (R7).
 */
export default function DefinitionsPage() {
    const { can, version } = useApp()
    const [tab, setTab] = useState('case')
    const c = cfg()
    const defs = useMemo(() => c?.definitions || [], [c, version])
    const ibs = useMemo(() => c?.ibsRules || [], [c, version])
    const ebs = useMemo(
        () =>
            defs.filter(
                (d) =>
                    d.sector === 'OTHER' ||
                    String(d.code || '').startsWith('MEDIA') ||
                    String(d.code || '').startsWith('CBS')
            ),
        [defs]
    )
    const caseDefs = useMemo(
        () => defs.filter((d) => !ebs.includes(d)),
        [defs, ebs]
    )
    const list = tab === 'ebs' ? ebs : caseDefs

    return (
        <>
            <PageHeader title={i18n.t('Definitions')}>
                {can('configure') ? (
                    <Link className={classes.link} to="/admin/definitions">
                        {i18n.t('Edit in Configuration')} →
                    </Link>
                ) : null}
            </PageHeader>
            <NoticeBox title={i18n.t('WHO Annex-style definitions')}>
                {i18n.t(
                    'Surveillance case definitions and EBS event definitions for triage and IBS rules. Thresholds alone are not enough.'
                )}
            </NoticeBox>
            <TabBar>
                <Tab selected={tab === 'case'} onClick={() => setTab('case')}>
                    {i18n.t('Case definitions')} ({caseDefs.length})
                </Tab>
                <Tab selected={tab === 'ebs'} onClick={() => setTab('ebs')}>
                    {i18n.t('EBS event definitions')} ({ebs.length})
                </Tab>
                <Tab selected={tab === 'ibs'} onClick={() => setTab('ibs')}>
                    {i18n.t('Linked IBS rules')} ({ibs.length})
                </Tab>
            </TabBar>
            {tab === 'ibs' ? (
                <div className={classes.tableWrap} style={{ marginTop: 16 }}>
                    <DataTable>
                        <DataTableHead>
                            <DataTableRow>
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
                                    {i18n.t('Definition')}
                                </DataTableColumnHeader>
                            </DataTableRow>
                        </DataTableHead>
                        <DataTableBody>
                            {ibs.map((r) => (
                                <DataTableRow key={r.id || r.hazard}>
                                    <DataTableCell>
                                        {optLabel('hazard', r.hazard)}
                                    </DataTableCell>
                                    <DataTableCell>{r.type}</DataTableCell>
                                    <DataTableCell>
                                        {r.type === 'ABSOLUTE'
                                            ? r.value
                                            : `${r.value}`}
                                    </DataTableCell>
                                    <DataTableCell>
                                        {r.definitionCode ||
                                            r.signalDefinition ||
                                            '—'}
                                    </DataTableCell>
                                </DataTableRow>
                            ))}
                        </DataTableBody>
                    </DataTable>
                    <p style={{ marginTop: 12 }}>
                        <Link className={classes.link} to="/ibs">
                            {i18n.t('IBS threshold library')} →
                        </Link>
                    </p>
                </div>
            ) : (
                <div className={classes.tableWrap} style={{ marginTop: 16 }}>
                    <DataTable>
                        <DataTableHead>
                            <DataTableRow>
                                <DataTableColumnHeader>
                                    {i18n.t('Code')}
                                </DataTableColumnHeader>
                                <DataTableColumnHeader>
                                    {i18n.t('Sector')}
                                </DataTableColumnHeader>
                                <DataTableColumnHeader>
                                    {i18n.t('Definition')}
                                </DataTableColumnHeader>
                            </DataTableRow>
                        </DataTableHead>
                        <DataTableBody>
                            {list.map((d) => (
                                <DataTableRow key={d.code}>
                                    <DataTableCell>
                                        <code>{d.code}</code>
                                    </DataTableCell>
                                    <DataTableCell>
                                        {optLabel('sector', d.sector) ||
                                            d.sector}
                                    </DataTableCell>
                                    <DataTableCell>
                                        {d.en || d.fr || '—'}
                                    </DataTableCell>
                                </DataTableRow>
                            ))}
                        </DataTableBody>
                    </DataTable>
                </div>
            )}
        </>
    )
}
