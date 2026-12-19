import i18n from '@dhis2/d2-i18n'
import {
    Button,
    InputField,
    NoticeBox,
    OrganisationUnitTree,
    SingleSelectField,
    SingleSelectOption,
} from '@dhis2/ui'
import { PageHeader, useToast } from 'dhis2-app-kit'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../app/AppProvider.jsx'
import classes from '../App.module.css'
import { loadPartners } from '../domain/ewarStore.js'
import {
    WEEK_STATUSES,
    computeSiteKpis,
    descendantsAtLevel,
    enrollOrgUnits,
    loadReportingSites,
    saveReportingSites,
    searchOrgUnits,
    unenrollSite,
    upsertWeekSubmission,
    weekStartOf,
} from '../domain/reportingSites.js'
import { S, ouLabel, ouName } from '../domain/store.js'

/**
 * Enroll DHIS2 organisation units as reporting sites + weekly submissions.
 * Coverage / timeliness KPIs use those org units (WHO Tables 22 & 28).
 */
export default function ReportingSitesPage() {
    const { can, me, version } = useApp()
    const toast = useToast()
    const [state, setState] = useState({ sites: [], weeks: [] })
    const [weekStart, setWeekStart] = useState(() => weekStartOf())
    const [busy, setBusy] = useState(true)
    const [picked, setPicked] = useState([]) // { id, path }
    const [query, setQuery] = useState('')
    const [bulkParent, setBulkParent] = useState('')
    const [bulkLevel, setBulkLevel] = useState('4')
    const [partners, setPartners] = useState([])
    const [partnerId, setPartnerId] = useState('')
    const [formType, setFormType] = useState('INDICATOR')

    const roots = useMemo(
        () => (me?.organisationUnits || []).map((o) => o.id),
        [me]
    )

    const levels = useMemo(() => {
        const set = new Set()
        for (const o of S.ous.values()) {
            if (o.level) {
                set.add(+o.level)
            }
        }
        return [...set].sort((a, b) => a - b)
    }, [version])

    const reload = useCallback(async () => {
        setBusy(true)
        try {
            setState(await loadReportingSites())
            setPartners(await loadPartners().catch(() => []))
        } catch (e) {
            toast(e.message || String(e), { critical: true })
        } finally {
            setBusy(false)
        }
    }, [toast])

    useEffect(() => {
        reload()
    }, [reload])

    const kpis = useMemo(
        () => computeSiteKpis(state, weekStart),
        [state, weekStart]
    )

    const matches = useMemo(
        () => searchOrgUnits(S.ous, query),
        [query, version]
    )

    const persist = async (next) => {
        setState(next)
        await saveReportingSites(next)
    }

    const onTreeChange = ({ id, path, checked }) => {
        setPicked((prev) => {
            if (checked) {
                if (prev.some((p) => p.id === id)) {
                    return prev
                }
                return [...prev, { id, path }]
            }
            return prev.filter((p) => p.id !== id)
        })
        if (checked) {
            setBulkParent(id)
        }
    }

    const enrollPicked = async () => {
        if (!picked.length) {
            return
        }
        const ous = picked
            .map((p) => S.ous.get(p.id))
            .filter(Boolean)
        if (!ous.length) {
            toast(i18n.t('Organisation unit not found'), { critical: true })
            return
        }
        await persist(withPartner(enrollOrgUnits(state, ous), ous))
        setPicked([])
        toast(i18n.t('Saved.'), { success: true })
    }

    const enrollOne = async (ou) => {
        await persist(withPartner(enrollOrgUnits(state, [ou]), [ou]))
        toast(i18n.t('Saved.'), { success: true })
    }

    const withPartner = (next, ous) => {
        if (!partnerId) {
            return next
        }
        const ids = new Set(ous.map((o) => o.id))
        return {
            ...next,
            sites: next.sites.map((s) =>
                ids.has(s.id) ? { ...s, partnerId } : s
            ),
        }
    }

    const enrollBulk = async () => {
        if (!bulkParent) {
            toast(i18n.t('Select a parent organisation unit'), {
                critical: true,
            })
            return
        }
        const ous = descendantsAtLevel(S.ous, bulkParent, +bulkLevel)
        if (!ous.length) {
            toast(i18n.t('No organisation units at that level'), {
                critical: true,
            })
            return
        }
        await persist(withPartner(enrollOrgUnits(state, ous), ous))
        toast(
            i18n.t('{{n}} organisation units enrolled.', { n: ous.length }),
            { success: true }
        )
    }

    const setWeek = async (siteId, status) => {
        const next = upsertWeekSubmission(state, {
            weekStart,
            siteId,
            status,
            onTime: status !== 'MISSING',
            submittedAt: new Date().toISOString(),
            formType,
        })
        await persist(next)
    }

    const dropSite = async (orgUnitId) => {
        await persist(unenrollSite(state, orgUnitId))
    }

    if (!can('configure') && !can('alerts') && !can('triage')) {
        return (
            <>
                <PageHeader title={i18n.t('Reporting sites')} />
                <NoticeBox warning>{i18n.t('No access')}</NoticeBox>
            </>
        )
    }

    const active = (state.sites || []).filter((s) => s.active !== false)
    const enrolledIds = new Set(active.map((s) => s.orgUnitId || s.id))

    return (
        <>
            <PageHeader title={i18n.t('Reporting sites')}>
                <Link className={classes.link} to="/dashboard/reporting">
                    {i18n.t('Reporting KPIs')} →
                </Link>
            </PageHeader>
            <NoticeBox title={i18n.t('WHO Tables 22 & 28')}>
                {i18n.t(
                    'Enroll DHIS2 organisation units as reporting sites. Record weekly reported / zero-report / missing. Coverage and timeliness use those org units on the Dashboard Reporting tab.'
                )}
            </NoticeBox>
            {busy ? <p>{i18n.t('Loading…')}</p> : null}

            <div className="kpis" style={{ marginTop: 12 }}>
                <div className="kpi">
                    <div className="kpi-label">{i18n.t('Coverage %')}</div>
                    <div className="kpi-value">
                        {kpis.coveragePct ?? '—'}
                    </div>
                </div>
                <div className="kpi">
                    <div className="kpi-label">{i18n.t('Timeliness %')}</div>
                    <div className="kpi-value">
                        {kpis.timelinessPct ?? '—'}
                    </div>
                </div>
                <div className="kpi">
                    <div className="kpi-label">
                        {i18n.t('Zero-report %')}
                    </div>
                    <div className="kpi-value">
                        {kpis.zeroCompliancePct ?? '—'}
                    </div>
                </div>
                <div className="kpi">
                    <div className="kpi-label">{i18n.t('Missing')}</div>
                    <div className="kpi-value">{kpis.missing}</div>
                </div>
            </div>

            <div
                style={{
                    display: 'grid',
                    gridTemplateColumns: 'minmax(240px, 360px) 1fr',
                    gap: 16,
                    marginTop: 16,
                }}
            >
                <div>
                    <h3 style={{ marginTop: 0 }}>
                        {i18n.t('Organisation unit tree')}
                    </h3>
                    {roots.length ? (
                        <div
                            style={{
                                maxHeight: 360,
                                overflow: 'auto',
                                border: '1px solid #c5d4e0',
                                borderRadius: 4,
                                padding: 8,
                                background: '#fff',
                            }}
                        >
                            <OrganisationUnitTree
                                roots={roots}
                                selected={picked.map((p) => p.path).filter(Boolean)}
                                onChange={onTreeChange}
                            />
                        </div>
                    ) : (
                        <NoticeBox>
                            {i18n.t(
                                'No organisation units assigned to your user.'
                            )}
                        </NoticeBox>
                    )}
                    <SingleSelectField
                        dense
                        label={i18n.t('Reporting partner')}
                        selected={partnerId || '—'}
                        onChange={({ selected }) =>
                            setPartnerId(selected === '—' ? '' : selected)
                        }
                    >
                        <SingleSelectOption value="—" label="—" />
                        {partners.map((p) => (
                            <SingleSelectOption
                                key={p.id}
                                value={p.id}
                                label={p.name}
                            />
                        ))}
                    </SingleSelectField>
                    <div style={{ marginTop: 8 }}>
                        <Button
                            primary
                            onClick={enrollPicked}
                            disabled={!picked.length}
                        >
                            {i18n.t('Enroll selected')}
                            {picked.length ? ` (${picked.length})` : ''}
                        </Button>
                    </div>
                    <InputField
                        label={i18n.t('Search organisation units')}
                        value={query}
                        onChange={({ value }) => setQuery(value)}
                    />
                    {matches.length ? (
                        <ul style={{ paddingLeft: 18, marginTop: 4 }}>
                            {matches.map((o) => (
                                <li key={o.id} style={{ marginBottom: 4 }}>
                                    {ouLabel(o.id) || o.displayName}{' '}
                                    <Button
                                        small
                                        secondary
                                        disabled={enrolledIds.has(o.id)}
                                        onClick={() => enrollOne(o)}
                                    >
                                        {enrolledIds.has(o.id)
                                            ? i18n.t('Enrolled')
                                            : i18n.t('Enroll')}
                                    </Button>
                                </li>
                            ))}
                        </ul>
                    ) : null}
                    <h3>{i18n.t('Bulk enroll a level')}</h3>
                    <p className="muted">
                        {i18n.t(
                            'Pick a parent in the tree, then enroll every unit at the chosen level underneath (for example facilities under a district).'
                        )}
                    </p>
                    <p>
                        {i18n.t('Parent')}:{' '}
                        {bulkParent
                            ? ouLabel(bulkParent) || ouName(bulkParent)
                            : '—'}
                    </p>
                    <SingleSelectField
                        dense
                        label={i18n.t('Level')}
                        selected={String(bulkLevel)}
                        onChange={({ selected }) =>
                            setBulkLevel(selected || '4')
                        }
                    >
                        {(levels.length ? levels : [2, 3, 4]).map((lv) => (
                            <SingleSelectOption
                                key={lv}
                                value={String(lv)}
                                label={`${i18n.t('Level')} ${lv}`}
                            />
                        ))}
                    </SingleSelectField>
                    <div style={{ marginTop: 8 }}>
                        <Button onClick={enrollBulk} disabled={!bulkParent}>
                            {i18n.t('Enroll all at this level')}
                        </Button>
                    </div>
                </div>

                <div>
                    <InputField
                        type="date"
                        label={i18n.t('Week start (Monday)')}
                        value={weekStart}
                        onChange={({ value }) => setWeekStart(value)}
                    />
                    <SingleSelectField
                        dense
                        label={i18n.t('Form')}
                        selected={formType}
                        onChange={({ selected }) =>
                            setFormType(selected || 'INDICATOR')
                        }
                    >
                        <SingleSelectOption
                            value="INDICATOR"
                            label={i18n.t('Weekly indicator form')}
                        />
                        <SingleSelectOption
                            value="MORTALITY"
                            label={i18n.t('Mortality form')}
                        />
                        <SingleSelectOption
                            value="EVENT"
                            label={i18n.t('Event-based form')}
                        />
                    </SingleSelectField>
                    <div className={classes.tableWrap} style={{ marginTop: 16 }}>
                        <table className={classes.dataTable}>
                            <thead>
                                <tr>
                                    <th>{i18n.t('Organisation unit')}</th>
                                    <th>{i18n.t('Partner')}</th>
                                    <th>{i18n.t('This week')}</th>
                                    <th>{i18n.t('Set status')}</th>
                                    <th />
                                </tr>
                            </thead>
                            <tbody>
                                {active.map((s) => {
                                    const row = (state.weeks || []).find(
                                        (w) =>
                                            w.siteId === s.id &&
                                            w.weekStart === weekStart
                                    )
                                    return (
                                        <tr key={s.id}>
                                            <td>
                                                {ouLabel(s.orgUnitId || s.id) ||
                                                    s.name}
                                            </td>
                                            <td>
                                                {partners.find(
                                                    (p) => p.id === s.partnerId
                                                )?.name || '—'}
                                            </td>
                                            <td>
                                                {row?.status || 'MISSING'}
                                                {row?.formType
                                                    ? ` · ${row.formType}`
                                                    : ''}
                                            </td>
                                            <td>
                                                <SingleSelectField
                                                    dense
                                                    selected={
                                                        row?.status || 'MISSING'
                                                    }
                                                    onChange={({ selected }) =>
                                                        setWeek(
                                                            s.id,
                                                            selected
                                                        )
                                                    }
                                                >
                                                    {WEEK_STATUSES.map(
                                                        (st) => (
                                                            <SingleSelectOption
                                                                key={st}
                                                                value={st}
                                                                label={st}
                                                            />
                                                        )
                                                    )}
                                                </SingleSelectField>
                                            </td>
                                            <td>
                                                <Button
                                                    small
                                                    secondary
                                                    onClick={() =>
                                                        dropSite(s.id)
                                                    }
                                                >
                                                    {i18n.t('Unenroll')}
                                                </Button>
                                            </td>
                                        </tr>
                                    )
                                })}
                            </tbody>
                        </table>
                    </div>
                    {!active.length && !busy ? (
                        <p className="muted">
                            {i18n.t(
                                'No organisation units enrolled yet. Select from the tree or search.'
                            )}
                        </p>
                    ) : null}
                </div>
            </div>
        </>
    )
}
