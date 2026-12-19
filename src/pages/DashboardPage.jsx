import i18n from '@dhis2/d2-i18n'
import {
    Button,
    CircularLoader,
    InputField,
    NoticeBox,
    SingleSelectField,
    SingleSelectOption,
} from '@dhis2/ui'
import { PageHeader, useToast } from 'dhis2-app-kit'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, NavLink, Navigate, useParams } from 'react-router-dom'
import { useApp } from '../app/AppProvider.jsx'
import { originOf } from '../app/queuesLogic.js'
import {
    ChartHost,
    RiskTag,
    StageTag,
    SlaBadge,
} from '../app/shared.jsx'
import classes from '../App.module.css'
import {
    COLORS,
    PALETTE,
    donut,
    geoHasPolygons,
    hbars,
    lines,
    mapSvg,
    loadGeo,
    vbars,
} from '../domain/charts.js'
import { hazardGroupOf } from '../domain/config.js'
import { blocksToPdf, downloadCsv, downloadCsvText } from '../domain/exportGuard.js'
import { isReceived } from '../domain/figures.js'
import {
    computeConversionFunnel,
    computeHazardGeoHeat,
    computeSourceUsefulness,
} from '../domain/funnel.js'
import { OPTION_CODES } from '../domain/ids.js'
import { loadInvestigations } from '../domain/investigation.js'
import {
    attackRateByPlace,
    countByPlace,
    loadOuPopulation,
    placeTableRows,
} from '../domain/maps.js'
import { optLabel } from '../domain/options.js'
import {
    computeSiteKpis,
    loadReportingSites,
    weekStartOf,
} from '../domain/reportingSites.js'
import {
    categoryLabel,
    dayOf,
    daysBetween,
    eraLabel,
    kpis,
    periodKey,
    themeOf,
} from '../domain/s717.js'
import {
    hoursBetween,
    isOpen,
    isOverdue,
    ouName,
} from '../domain/store.js'
import { fmtDate, fmtDateTime, fmtDuration } from '../domain/time.js'
import {
    computeWhoKpis,
    weeklyEpiCsv,
    weeklyEpiSummary,
} from '../domain/whoKpis.js'
import {
    DASH_TABS,
    DEFAULT_FILTERS,
    resolveDashboardTab,
} from './dashboard/constants.js'
import K717Panel from './dashboard/K717Panel.jsx'
import {
    countBy,
    groupPerf,
    loadPerfData,
    median,
    ouAncestor,
    overdueCorrectives,
    peopleStats,
    scoped,
} from './dashboard/perfScope.js'
import { IncidentCell, Section } from './dashboard/shared.jsx'
import {
    PERF_CSV_HEAD,
    caStatusCounts,
    fullByHazardGroupBars,
    hazardsForChart,
    intervalCounts,
    perfCsvRows,
} from './dashboard/tabHelpers.js'

function Kpi({ label, value, sub, tone, stage }) {
    const stageCls = stage
        ? ` tone-${String(stage).toLowerCase()}`
        : ''
    return (
        <div
            className={`kpi${tone === 'bad' ? ' bad' : ''}${tone === 'good' ? ' good' : ''}${stageCls}`}
        >
            <div className="kpi-val">{value}</div>
            <div className="kpi-label">{label}</div>
            {sub ? <div className="sub">{sub}</div> : null}
        </div>
    )
}

/** Blank filter sentinel so DHIS2 SingleSelect shows "—" instead of an empty chip. */
const BLANK = '—'
function blankVal(v) {
    return !v || v === BLANK ? '' : v
}
function selectVal(v) {
    return v || BLANK
}

function pctTxt(x) {
    if (!x || x.pct === null || x.pct === undefined) {
        return '—'
    }
    return `${x.pct}%`
}

function PctCell({ x }) {
    if (!x || !x.n) {
        return '—'
    }
    const cls =
        x.pct >= 80 ? 'good' : x.pct >= 50 ? 'mid' : 'bad'
    return (
        <span className={`pct ${cls}`}>
            {x.pct}%
            <span className="sub">
                {' '}
                {x.met}/{x.n}
            </span>
        </span>
    )
}

function IntervalBadge({ iv }) {
    if (!iv) {
        return null
    }
    return (
        <span className={`badge iv-${String(iv).toLowerCase()}`}>
            {optLabel('interval717', iv)}
        </span>
    )
}

function CaStatusBadge({ status }) {
    if (!status) {
        return null
    }
    return (
        <span className={`badge ca-${String(status).toLowerCase()}`}>
            {optLabel('caStatus', status)}
        </span>
    )
}

function RiskChip({ risk }) {
    return <RiskTag risk={risk} />
}

function CsvButton({ onClick, children = '⬇ CSV' }) {
    return (
        <button type="button" className="btn btn-ok" onClick={onClick}>
            {children}
        </button>
    )
}

function BeHead({ title, n, className, children }) {
    return (
        <div className={`be-head ${className || ''}`}>
            <div className="be-title">
                <span>{title}</span>
                <strong>{n}</strong>
            </div>
            {children ? <div className="be-iv">{children}</div> : null}
        </div>
    )
}

function PerfTable({ groups, labelFn, title }) {
    return (
        <div className="table-wrap">
            <table className="table compact">
                <thead>
                    <tr>
                        {[
                            title,
                            i18n.t('kpiReceived'),
                            i18n.t('eventsN'),
                            i18n.t('kpiOpen'),
                            i18n.t('highRisk'),
                            i18n.t('cases'),
                            i18n.t('deaths'),
                            i18n.t('CFR % (verified deaths/cases)'),
                            i18n.t('medDetDays'),
                            i18n.t('detection7'),
                            i18n.t('notification1'),
                            i18n.t('response7'),
                            i18n.t('allTargets'),
                        ].map((h) => (
                            <th key={h}>{h}</th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {groups.map((g) => (
                        <tr key={g.key || '—'}>
                            <td>{labelFn(g.key)}</td>
                            <td className="num">{g.n}</td>
                            <td className="num">{g.events}</td>
                            <td className="num">{g.open}</td>
                            <td className="num">{g.high}</td>
                            <td className="num">{g.cases ?? '—'}</td>
                            <td className="num">{g.deaths ?? '—'}</td>
                            <td className="num">{g.cfr === null ? '—' : <><bdi dir="ltr">{g.cfr}</bdi><div className="sub"><bdi dir="ltr">{g.cfrDeaths}/{g.cfrCases}</bdi></div></>}</td>
                            <td className="num">
                                {g.K.median.detection ?? '—'}
                            </td>
                            <td>
                                <PctCell x={g.K.detection} />
                            </td>
                            <td>
                                <PctCell x={g.K.notification} />
                            </td>
                            <td>
                                <PctCell x={g.K.response} />
                            </td>
                            <td>
                                <PctCell x={g.K.full} />
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    )
}

export default function DashboardPage() {
    const { tab: tabParam } = useParams()
    const { S, version, refreshSignals } = useApp()
    const toast = useToast()
    const tab = resolveDashboardTab(tabParam)
    const requestedStage = tab === 'people' ? 'logs' : tab === 'risk' ? 'risks' : null

    const [f, setF] = useState({ ...DEFAULT_FILTERS })
    const [data, setData] = useState(null)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState(null)
    const [refreshing, setRefreshing] = useState(false)
    const [geo, setGeo] = useState(null)
    const [popByOu, setPopByOu] = useState(() => new Map())
    const forceRefresh = useRef(false)

    useEffect(() => {
        let cancelled = false
        const force = forceRefresh.current
        setLoading(true)
        setError(null)
        loadPerfData({
            force,
            includeLogs: requestedStage === 'logs',
            includeRisks: requestedStage === 'risks',
        }).then((result) => {
            if (!cancelled) {
                setData({ ...result, requestedStage })
            }
        }).catch((e) => {
            if (!cancelled) {
                setError(e?.message || String(e))
                setData(null)
            }
        }).finally(() => {
            if (!cancelled) {
                forceRefresh.current = false
                setLoading(false)
            }
        })
        return () => {
            cancelled = true
        }
    }, [version, requestedStage])

    useEffect(() => {
        if (
            tab === 'location' ||
            tab === 'operational' ||
            tab === 'hazard' ||
            tab === 'funnel'
        ) {
            loadGeo()
                .then(setGeo)
                .catch(() => setGeo(new Map()))
            loadOuPopulation()
                .then(setPopByOu)
                .catch(() => setPopByOu(new Map()))
        }
    }, [tab])

    const sc = useMemo(() => {
        if (!data) {
            return null
        }
        void version
        return scoped(data, f, S.signals)
    }, [data, f, S.signals, version])

    const regions = useMemo(
        () =>
            [...S.ous.values()]
                .filter((o) => o.level === 2)
                .sort((a, b) => a.displayName.localeCompare(b.displayName)),
        [version]
    )

    const setFilter = (key, value) => {
        setF((prev) => {
            const next = { ...prev, [key]: value }
            if (key === 'hazardGroup') {
                next.hazard = ''
            }
            return next
        })
    }

    const onRefresh = async () => {
        setRefreshing(true)
        try {
            // refreshSignals bumps version, triggering the current tab's effect.
            forceRefresh.current = true
            await refreshSignals()
        } catch (e) {
            forceRefresh.current = false
            toast(e?.message || String(e), { critical: true })
        } finally {
            setRefreshing(false)
        }
    }

    const onReset = () => setF({ ...DEFAULT_FILTERS })

    if (!tab) {
        return <Navigate to="/dashboard/overview" replace />
    }

    if (loading && !data) {
        return (
            <>
                <PageHeader title={i18n.t('Dashboard')} />
                <div className="loading" role="status">
                    <span aria-hidden="true"><CircularLoader /></span>
                    <span>{i18n.t('Loading…')}</span>
                </div>
            </>
        )
    }

    return (
        <div className="perf-page">
            <PageHeader title={i18n.t('Dashboard')}>
                <Button
                    small
                    onClick={onRefresh}
                    loading={refreshing || loading}
                    icon={<span aria-hidden>↻</span>}
                >
                    {i18n.t('Refresh')}
                </Button>
                <Button
                    small
                    onClick={async () => {
                        const root = document.querySelector('.perf-page')
                        if (!root) {return}
                        try {
                            const blocks = [
                                ...root.querySelectorAll(
                                    '[data-pdf-block], .card, .kpi'
                                ),
                            ].slice(0, 40)
                            await blocksToPdf(
                                blocks,
                                `dashboard-${tab}-${new Date().toISOString().slice(0, 10)}.pdf`,
                                { title: i18n.t('Dashboard') }
                            )
                            toast(i18n.t('PDF exported'), { success: true })
                        } catch (e) {
                            toast(e?.message || String(e), { critical: true })
                        }
                    }}
                >
                    PDF
                </Button>
                <Link to="/reports" className="btn">
                    {i18n.t('Reports')}
                </Link>
            </PageHeader>

            <nav className={`${classes.subTabs} dash-tabs`} aria-label={i18n.t('Dashboard')}>
                {DASH_TABS.map((t) => (
                    <NavLink
                        key={t.id}
                        to={`/dashboard/${t.id}`}
                        className={({ isActive }) =>
                            `dash-tab${isActive ? ' dash-tab-on' : ''}`
                        }
                    >
                        {t.label()}
                    </NavLink>
                ))}
            </nav>

            {error ? (
                <NoticeBox warning title={i18n.t('7-1-7 data')}>
                    {error}
                </NoticeBox>
            ) : null}

            <div className="filters card filter-grid">
                <p className="muted" style={{ gridColumn: '1 / -1', margin: 0 }}>
                    {i18n.t('Dashboard counts use detected date, falling back to enrollment date, and active region, hazard group, hazard, method, verification and status filters.')}
                </p>
                <SingleSelectField
                    label={i18n.t('region')}
                    selected={selectVal(f.region)}
                    dense
                    onChange={({ selected }) =>
                        setFilter('region', blankVal(selected))
                    }
                >
                    <SingleSelectOption value={BLANK} label="—" />
                    {regions.map((o) => (
                        <SingleSelectOption
                            key={o.id}
                            value={o.id}
                            label={o.displayName}
                        />
                    ))}
                </SingleSelectField>
                <SingleSelectField
                    label={i18n.t('hazardGroup')}
                    selected={selectVal(f.hazardGroup)}
                    dense
                    onChange={({ selected }) =>
                        setFilter('hazardGroup', blankVal(selected))
                    }
                >
                    <SingleSelectOption value={BLANK} label="—" />
                    {OPTION_CODES.hazardGroup.map((c) => (
                        <SingleSelectOption
                            key={c}
                            value={c}
                            label={optLabel('hazardGroup', c)}
                        />
                    ))}
                </SingleSelectField>
                <SingleSelectField
                    label={i18n.t('hazard')}
                    selected={selectVal(f.hazard)}
                    dense
                    onChange={({ selected }) =>
                        setFilter('hazard', blankVal(selected))
                    }
                >
                    <SingleSelectOption value={BLANK} label="—" />
                    {OPTION_CODES.hazard
                        .filter(
                            (c) =>
                                !f.hazardGroup ||
                                hazardGroupOf(c) === f.hazardGroup
                        )
                        .map((c) => (
                            <SingleSelectOption
                                key={c}
                                value={c}
                                label={optLabel('hazard', c)}
                            />
                        ))}
                </SingleSelectField>
                <SingleSelectField
                    label={i18n.t('verificationF')}
                    selected={f.verification}
                    dense
                    onChange={({ selected }) =>
                        setFilter('verification', selected || 'all')
                    }
                >
                    <SingleSelectOption value="all" label={i18n.t('all')} />
                    <SingleSelectOption
                        value="verified"
                        label={i18n.t('verifiedOnly')}
                    />
                    <SingleSelectOption
                        value="unverified"
                        label={i18n.t('unverifiedOnly')}
                    />
                </SingleSelectField>
                <SingleSelectField
                    label={i18n.t('statusF')}
                    selected={f.status}
                    dense
                    onChange={({ selected }) =>
                        setFilter('status', selected || 'all')
                    }
                >
                    <SingleSelectOption value="all" label={i18n.t('all')} />
                    <SingleSelectOption value="open" label={i18n.t('openOnly')} />
                    <SingleSelectOption
                        value="closed"
                        label={i18n.t('closedOnly')}
                    />
                </SingleSelectField>
                <InputField
                    type="date"
                    label={i18n.t('detectedFrom')}
                    value={f.from}
                    dense
                    onChange={({ value }) => setFilter('from', value || '')}
                />
                <InputField
                    type="date"
                    label={i18n.t('detectedTo')}
                    value={f.to}
                    dense
                    onChange={({ value }) => setFilter('to', value || '')}
                />
                {(tab === 'overview' || tab === 'k717') && (
                    <SingleSelectField
                        label={i18n.t('granularity')}
                        selected={f.gran}
                        dense
                        onChange={({ selected }) =>
                            setFilter('gran', selected || 'year')
                        }
                    >
                        <SingleSelectOption value="year" label={i18n.t('year')} />
                        <SingleSelectOption
                            value="quarter"
                            label={i18n.t('quarter')}
                        />
                        <SingleSelectOption value="month" label={i18n.t('month')} />
                    </SingleSelectField>
                )}
                {tab === 'bottlenecks' && (
                    <SingleSelectField
                        label={i18n.t('interval717')}
                        selected={selectVal(f.interval)}
                        dense
                        onChange={({ selected }) =>
                            setFilter('interval', blankVal(selected))
                        }
                    >
                        <SingleSelectOption value={BLANK} label="—" />
                        {OPTION_CODES.interval717.map((c) => (
                            <SingleSelectOption
                                key={c}
                                value={c}
                                label={optLabel('interval717', c)}
                            />
                        ))}
                    </SingleSelectField>
                )}
                {tab === 'corrective' && (
                    <SingleSelectField
                        label={i18n.t('implStatus')}
                        selected={selectVal(f.caStatus)}
                        dense
                        onChange={({ selected }) =>
                            setFilter('caStatus', blankVal(selected))
                        }
                    >
                        <SingleSelectOption value={BLANK} label="—" />
                        {OPTION_CODES.caStatus.map((c) => (
                            <SingleSelectOption
                                key={c}
                                value={c}
                                label={optLabel('caStatus', c)}
                            />
                        ))}
                    </SingleSelectField>
                )}
                {tab === 'location' && (
                    <>
                        <SingleSelectField
                            label={i18n.t('mapLevel')}
                            selected={String(f.level || 2)}
                            dense
                            onChange={({ selected }) =>
                                setFilter('level', Number(selected) || 2)
                            }
                        >
                            <SingleSelectOption
                                value="2"
                                label={i18n.t('region')}
                            />
                            <SingleSelectOption
                                value="3"
                                label={i18n.t('district')}
                            />
                        </SingleSelectField>
                        <SingleSelectField
                            label={i18n.t('mapMetric')}
                            selected={f.metric || 'signals'}
                            dense
                            onChange={({ selected }) =>
                                setFilter('metric', selected || 'signals')
                            }
                        >
                            <SingleSelectOption
                                value="signals"
                                label={i18n.t('kpiReceived')}
                            />
                            <SingleSelectOption
                                value="events"
                                label={i18n.t('eventsN')}
                            />
                            <SingleSelectOption
                                value="full"
                                label={i18n.t('pctFull')}
                            />
                            <SingleSelectOption
                                value="detection"
                                label={i18n.t('pctDetection')}
                            />
                            <SingleSelectOption
                                value="notification"
                                label={i18n.t('pctNotification')}
                            />
                            <SingleSelectOption
                                value="response"
                                label={i18n.t('pctResponse')}
                            />
                            <SingleSelectOption
                                value="medDet"
                                label={i18n.t('medianDetection')}
                            />
                            <SingleSelectOption
                                value="cases"
                                label={i18n.t('cases')}
                            />
                            <SingleSelectOption
                                value="hazard"
                                label={i18n.t('Hazard count')}
                            />
                            <SingleSelectOption
                                value="attackRate"
                                label={i18n.t('Attack rate')}
                            />
                        </SingleSelectField>
                    </>
                )}
                <div className="filter-actions">
                    <Button small onClick={onRefresh} loading={refreshing || loading} icon={<span aria-hidden>↻</span>}>
                        {i18n.t('Refresh')}
                    </Button>
                    <Button small secondary onClick={onReset}>
                        {i18n.t('reset')}
                    </Button>
                </div>
            </div>

            {loading ? <div className="loading" role="status">{i18n.t('Loading…')}</div> : null}
            {sc && !loading && data.requestedStage === requestedStage ? (
                <TabBody
                    key={tab}
                    tab={tab}
                    sc={sc}
                    data={data}
                    f={f}
                    geo={geo}
                    popByOu={popByOu}
                />
            ) : null}
        </div>
    )
}

function TabBody({ tab, sc, data, f, geo, popByOu }) {
    if (tab === 'overview') {
        return <OverviewTab sc={sc} gran={f.gran} />
    }
    if (tab === 'funnel') {
        return <FunnelInsightTab sc={sc} geo={geo} />
    }
    if (tab === 'k717') {
        return <K717Panel sc={sc} gran={f.gran} data={data} />
    }
    if (tab === 'bottlenecks') {
        return <BottlenecksTab sc={sc} />
    }
    if (tab === 'corrective') {
        return <CorrectiveTab sc={sc} f={f} data={data} />
    }
    if (tab === 'operational') {
        return <OperationalTab sc={sc} geo={geo} />
    }
    if (tab === 'reporting') {
        return <ReportingTab />
    }
    if (tab === 'hazard') {
        return <HazardTab sc={sc} f={f} geo={geo} />
    }
    if (tab === 'location') {
        return <LocationTab sc={sc} f={f} geo={geo} popByOu={popByOu} />
    }
    if (tab === 'people') {
        return <PeopleTab sc={sc} data={data} />
    }
    if (tab === 'risk') {
        return <RiskTab sc={sc} data={data} />
    }
    return null
}

function ReportingTab() {
    const [state, setState] = useState({ sites: [], weeks: [] })
    const weekStart = weekStartOf()
    useEffect(() => {
        loadReportingSites()
            .then(setState)
            .catch(() => setState({ sites: [], weeks: [] }))
    }, [])
    const kpis = useMemo(
        () => computeSiteKpis(state, weekStart),
        [state, weekStart]
    )
    return (
        <>
            <NoticeBox title={i18n.t('Reporting-site KPIs')}>
                {i18n.t(
                    'Weekly coverage, completeness, timeliness and zero-report compliance for enrolled organisation units (WHO Tables 22 & 28).'
                )}{' '}
                <Link to="/reporting-sites">{i18n.t('Manage sites')}</Link>
            </NoticeBox>
            <div className="kpis" style={{ marginTop: 12 }}>
                <Kpi
                    label={i18n.t('Enrolled sites')}
                    value={kpis.enrolled}
                />
                <Kpi
                    label={i18n.t('Coverage %')}
                    value={
                        kpis.coveragePct == null ? '—' : `${kpis.coveragePct}%`
                    }
                    sub={`${kpis.submitted}/${kpis.enrolled}`}
                />
                <Kpi
                    label={i18n.t('Completeness %')}
                    value={
                        kpis.completenessPct == null
                            ? '—'
                            : `${kpis.completenessPct}%`
                    }
                />
                <Kpi
                    label={i18n.t('Timeliness %')}
                    value={
                        kpis.timelinessPct == null
                            ? '—'
                            : `${kpis.timelinessPct}%`
                    }
                    sub={`${kpis.onTime}/${kpis.enrolled}`}
                />
                <Kpi
                    label={i18n.t('Zero-report %')}
                    value={
                        kpis.zeroCompliancePct == null
                            ? '—'
                            : `${kpis.zeroCompliancePct}%`
                    }
                    sub={`${kpis.zero} zero / ${kpis.missing} missing`}
                />
            </div>
            <p className="muted">
                {i18n.t('Week of')} {weekStart}
            </p>
        </>
    )
}

function MapOrTable({
    geo,
    level,
    values,
    legendTitle,
    hue = 'blue',
    fmt,
    tableHead,
}) {
    const canMap = geo && geoHasPolygons(geo, level)
    if (geo == null) {
        return <p className="muted">{i18n.t('Loading map…')}</p>
    }
    if (canMap) {
        return (
            <ChartHost
                deps={[
                    [...(values || new Map()).entries()]
                        .map(([k, v]) => `${k}:${v}`)
                        .join('|'),
                    geo.size,
                    level,
                    legendTitle,
                ]}
                build={() =>
                    mapSvg(geo, {
                        level,
                        values: values || new Map(),
                        hue,
                        fmt: fmt || ((v) => String(Math.round(v * 10) / 10)),
                        legendTitle,
                        width: 720,
                        height: 480,
                    })
                }
            />
        )
    }
    const rows = placeTableRows(values, (id) => ouName(id) || id)
    return (
        <>
            <p className="muted">
                {i18n.t(
                    'No organisation unit boundaries with geometry were found for this map level. Upload boundaries in DHIS2 Maintenance → Organisation units, or try another map level.'
                )}
            </p>
            {rows.length ? (
                <div className="table-wrap">
                    <table className="table compact">
                        <thead>
                            <tr>
                                <th>{tableHead || i18n.t('Area')}</th>
                                <th className="num">{legendTitle}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((r) => (
                                <tr key={r.id}>
                                    <td>{r.label}</td>
                                    <td className="num">
                                        {fmt
                                            ? fmt(r.value)
                                            : Math.round(r.value * 10) / 10}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            ) : (
                <p className="muted">—</p>
            )}
        </>
    )
}

function FunnelInsightTab({ sc, geo }) {
    const funnel = useMemo(
        () => computeConversionFunnel(sc.sigs),
        [sc.sigs]
    )
    const sources = useMemo(
        () => computeSourceUsefulness(sc.sigs),
        [sc.sigs]
    )
    const heat = useMemo(
        () => computeHazardGeoHeat(sc.sigs, ouAncestor, 2).slice(0, 40),
        [sc.sigs]
    )
    const hazardPlace = useMemo(() => countByPlace(sc.sigs, 2), [sc.sigs])
    const canHeatMap = geo && geoHasPolygons(geo, 2)
    const steps = [
        {
            id: 'signals',
            label: i18n.t('Signals'),
            n: funnel.signals,
            hint: i18n.t('All logged signals'),
        },
        {
            id: 'events',
            label: i18n.t('Verified events'),
            n: funnel.events,
            hint: i18n.t('{{pct}}% of signals', {
                pct: funnel.rates.signalToEvent ?? '—',
            }),
        },
        {
            id: 'alerts',
            label: i18n.t('Alerts'),
            n: funnel.alerts,
            hint: i18n.t('{{pct}}% of events', {
                pct: funnel.rates.eventToAlert ?? '—',
            }),
        },
        {
            id: 'closed',
            label: i18n.t('Response closed'),
            n: funnel.responseClosed,
            hint: i18n.t('{{pct}}% of alerts', {
                pct: funnel.rates.alertToClosed ?? '—',
            }),
        },
    ]
    const maxN = Math.max(1, ...steps.map((s) => s.n))

    return (
        <>
            <NoticeBox title={i18n.t('WHO conversion')}>
                {i18n.t(
                    'Signal → Event (verified) → Alert (intervention required) → Response closed. Monitoring and discard are valid exits before Alert.'
                )}
            </NoticeBox>
            <div className="kpis" style={{ marginTop: 12 }}>
                {steps.map((s) => (
                    <Kpi
                        key={s.id}
                        label={s.label}
                        value={s.n}
                        sub={s.hint}
                    />
                ))}
                <Kpi
                    label={i18n.t('Monitoring (no alert)')}
                    value={funnel.monitoring}
                />
                <Kpi
                    label={i18n.t('Discarded / duplicate')}
                    value={funnel.discarded}
                />
            </div>
            <Section title={i18n.t('Funnel')}>
                <div style={{ display: 'grid', gap: 8, maxWidth: 560 }}>
                    {steps.map((s) => (
                        <div key={s.id}>
                            <div
                                style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    fontSize: 13,
                                    marginBottom: 2,
                                }}
                            >
                                <span>{s.label}</span>
                                <strong>{s.n}</strong>
                            </div>
                            <div
                                style={{
                                    height: 18,
                                    background: '#e2e8f0',
                                    borderRadius: 3,
                                    overflow: 'hidden',
                                }}
                            >
                                <div
                                    style={{
                                        width: `${(100 * s.n) / maxN}%`,
                                        height: '100%',
                                        background: '#0093d5',
                                    }}
                                />
                            </div>
                        </div>
                    ))}
                </div>
            </Section>
            <div className="grid2">
                <Section title={i18n.t('Source usefulness')}>
                    <div className="table-wrap">
                        <table className="table compact">
                            <thead>
                                <tr>
                                    <th>{i18n.t('Source')}</th>
                                    <th className="num">{i18n.t('Signals')}</th>
                                    <th className="num">{i18n.t('Events')}</th>
                                    <th className="num">{i18n.t('Alerts')}</th>
                                    <th className="num">
                                        {i18n.t('Alert yield %')}
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {sources.slice(0, 20).map((r) => (
                                    <tr key={r.source}>
                                        <td>
                                            {optLabel('source', r.source)}
                                        </td>
                                        <td className="num">{r.signals}</td>
                                        <td className="num">{r.events}</td>
                                        <td className="num">{r.alerts}</td>
                                        <td className="num">
                                            {r.alertYield == null
                                                ? '—'
                                                : `${r.alertYield}%`}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </Section>
                <Section
                    title={
                        canHeatMap
                            ? i18n.t('Hazard choropleth')
                            : i18n.t('Hazard × geography (top 40)')
                    }
                >
                    {canHeatMap ? (
                        <MapOrTable
                            geo={geo}
                            level={2}
                            values={hazardPlace}
                            legendTitle={i18n.t('Signals')}
                            hue="blue"
                        />
                    ) : geo == null ? (
                        <p className="muted">{i18n.t('Loading map…')}</p>
                    ) : (
                    <div className="table-wrap">
                        <table className="table compact">
                            <thead>
                                <tr>
                                    <th>{i18n.t('Hazard')}</th>
                                    <th>{i18n.t('Area')}</th>
                                    <th className="num">{i18n.t('Signals')}</th>
                                    <th className="num">{i18n.t('Alerts')}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {heat.map((r) => (
                                    <tr key={`${r.hazard}-${r.geo}`}>
                                        <td>
                                            {optLabel('hazard', r.hazard)}
                                        </td>
                                        <td>{ouName(r.geo) || r.geo}</td>
                                        <td className="num">{r.n}</td>
                                        <td className="num">{r.alerts}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    )}
                </Section>
            </div>
        </>
    )
}

function OverviewTab({ sc, gran }) {
    const { sigs, K } = sc
    const live = sigs.filter((s) => s.a.historical !== 'true')
    const received = useMemo(() => sigs.filter(isReceived), [sigs])
    const open = sigs.filter(isOpen)
    const overdue = sigs.filter(isOverdue)
    const mTriage = median(
        live
            .filter((s) => s.a.triagedAt)
            .map((s) => hoursBetween(s.enrolledAt, s.a.triagedAt))
            .filter((x) => x !== null && x >= 0)
    )
    const mVerif = median(
        live
            .filter((s) => s.a.triagedAt && s.a.verifiedAt)
            .map((s) => hoursBetween(s.a.triagedAt, s.a.verifiedAt))
            .filter((x) => x !== null && x >= 0)
    )
    const byPeriod = useMemo(() => {
        const m = new Map()
        for (const s of received) {
            const p = periodKey(s, gran === 'year' ? 'month' : gran)
            if (!p) {
                continue
            }
            m.set(p, (m.get(p) || 0) + 1)
        }
        return [...m.entries()].sort()
    }, [received, gran])

    return (
        <>
            <div className="kpis">
                <Kpi label={i18n.t('kpiReceived')} value={received.length} />
                <Kpi label={i18n.t('kpiOpen')} value={open.length} />
                <Kpi
                    label={i18n.t('kpiOverdue')}
                    value={overdue.length}
                    tone={overdue.length ? 'bad' : undefined}
                />
                <Kpi
                    label={i18n.t('kpiVerified')}
                    value={sigs.filter((s) => s.a.verifiedAt).length}
                />
                <Kpi
                    label={i18n.t('kpiDiscarded')}
                    value={
                        sigs.filter((s) =>
                            ['DISCARDED', 'DUPLICATE'].includes(s.a.stage)
                        ).length
                    }
                />
                <Kpi
                    label={i18n.t('full717')}
                    value={pctTxt(K.full)}
                    sub={`${K.full.met}/${K.full.n}`}
                    tone={
                        K.full.pct >= 80
                            ? 'good'
                            : K.full.pct !== null && K.full.pct < 50
                              ? 'bad'
                              : undefined
                    }
                />
            </div>
            <div className="grid2">
                <Section title={i18n.t('s717')}>
                    <ChartHost
                        deps={[K.detection.pct, K.notification.pct, K.response.pct, K.full.pct]}
                        build={() =>
                            vbars(
                                [
                                    {
                                        label: i18n.t('detection7'),
                                        value: K.detection.pct,
                                        color: COLORS.detection,
                                        sub: `${K.detection.met}/${K.detection.n}`,
                                    },
                                    {
                                        label: i18n.t('notification1'),
                                        value: K.notification.pct,
                                        color: COLORS.notification,
                                        sub: `${K.notification.met}/${K.notification.n}`,
                                    },
                                    {
                                        label: i18n.t('response7'),
                                        value: K.response.pct,
                                        color: COLORS.response,
                                        sub: `${K.response.met}/${K.response.n}`,
                                    },
                                    {
                                        label: i18n.t('allTargets'),
                                        value: K.full.pct,
                                        color: COLORS.full,
                                        sub: `${K.full.met}/${K.full.n}`,
                                    },
                                ],
                                { pct: true, height: 220 }
                            )
                        }
                    />
                    <div className="kv-row">
                        <span>
                            {i18n.t('medianTriage')}:{' '}
                            <strong>
                                {mTriage !== null ? fmtDuration(mTriage) : '—'}
                            </strong>
                        </span>
                        <span>
                            {i18n.t('medianVerif')}:{' '}
                            <strong>
                                {mVerif !== null ? fmtDuration(mVerif) : '—'}
                            </strong>
                        </span>
                    </div>
                    <p className="sub">{i18n.t('excludesHistorical')}</p>
                </Section>
                <Section title={i18n.t('byStage')}>
                    <ChartHost
                        deps={[open.length]}
                        build={() =>
                            hbars(
                                [
                                    'RAW',
                                    'TRIAGE',
                                    'VERIFICATION',
                                    'RISK_ASSESSMENT',
                                    'EARLY_ACTION',
                                    'MONITORING',
                                ].map((c, i) => ({
                                    label: optLabel('stage', c),
                                    value: open.filter(
                                        (s) => (s.a.stage || 'RAW') === c
                                    ).length,
                                    color: PALETTE[i],
                                })),
                                { labelW: 160 }
                            )
                        }
                    />
                </Section>
                <Section title={i18n.t('byHazard')}>
                    <ChartHost
                        deps={[sigs.length]}
                        build={() =>
                            hbars(
                                countBy(sigs, (s) => s.a.hazard)
                                    .slice(0, 10)
                                    .map(([c, v]) => ({
                                        label: optLabel('hazard', c),
                                        value: v,
                                    })),
                                { labelW: 260 }
                            )
                        }
                    />
                </Section>
                <Section title={i18n.t('bySource')}>
                    <ChartHost
                        deps={[sigs.length]}
                        build={() =>
                            donut(
                                countBy(sigs, (s) => s.a.source)
                                    .slice(0, 8)
                                    .map(([c, v], i) => ({
                                        label: optLabel('source', c),
                                        value: v,
                                        color: PALETTE[i],
                                    }))
                            )
                        }
                    />
                </Section>
                <Section title={i18n.t('byOrigin')}>
                    <ChartHost
                        deps={[sigs.length]}
                        build={() =>
                            donut(
                                countBy(sigs, (s) => originOf(s)).map(
                                    ([c, v], i) => ({
                                        label: optLabel('origin', c),
                                        value: v,
                                        color: PALETTE[(i + 3) % PALETTE.length],
                                    })
                                )
                            )
                        }
                    />
                </Section>
            </div>
            <Section title={i18n.t('signalsPerPeriod')}>
                {byPeriod.length ? (
                    <ChartHost
                        deps={[byPeriod.length]}
                        build={() =>
                            lines([
                                {
                                    name: i18n.t('kpiReceived'),
                                    color: COLORS.primary,
                                    points: byPeriod.map(([p, v]) => ({
                                        label: p,
                                        value: v,
                                    })),
                                },
                            ])
                        }
                    />
                ) : (
                    <p className="muted">—</p>
                )}
            </Section>
            <Section title={`${i18n.t('overdueList')} (${overdue.length})`}>
                {overdue.length ? (
                    <div className="table-wrap">
                        <table className="table compact">
                            <tbody>
                                {overdue.slice(0, 25).map((s) => (
                                    <tr key={s.id}>
                                        <td>
                                            <Link to={`/signal/${s.id}`}>
                                                {s.a.key}
                                            </Link>
                                        </td>
                                        <td>
                                            {optLabel('hazard', s.a.hazard)}
                                        </td>
                                        <td>{ouName(s.orgUnit)}</td>
                                        <td>
                                            <StageTag stage={s.a.stage} />
                                        </td>
                                        <td>{s.a.owner || '—'}</td>
                                        <td>
                                            <SlaBadge sig={s} />
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <p className="muted">—</p>
                )}
            </Section>
        </>
    )
}

function BottlenecksTab({ sc }) {
    const b = sc.bes.filter(
        (x) => (x.v.beKind || 'BOTTLENECK') === 'BOTTLENECK'
    )
    const e = sc.bes.filter((x) => x.v.beKind === 'ENABLER')
    const sigById = (id) => sc.sigs.find((s) => s.id === id)
    const byIv = (list) => intervalCounts(list, OPTION_CODES.interval717)
    const freq = (list, kind) => {
        const m = new Map()
        for (const x of list) {
            const k = x.v.beCategory || '—'
            m.set(k, (m.get(k) || 0) + 1)
        }
        return [...m.entries()]
            .sort((a, c) => c[1] - a[1])
            .map(([k, v]) => ({
                label:
                    k === '—'
                        ? i18n.t('uncategorised')
                        : categoryLabel(k, kind),
                value: v,
                color:
                    kind === 'ENABLER' ? COLORS.enabler : COLORS.bottleneck,
            }))
    }
    const themes = (list) => {
        const m = new Map()
        for (const x of list) {
            const k = themeOf(x.v.beCategory) || i18n.t('uncategorised')
            m.set(k, (m.get(k) || 0) + 1)
        }
        return [...m.entries()]
            .sort((a, c) => c[1] - a[1])
            .map(([k, v], i) => ({
                label: k,
                value: v,
                color: PALETTE[i % PALETTE.length],
            }))
    }
    const jee = (list) => {
        const m = new Map()
        for (const x of list) {
            if (x.v.beJee) {
                m.set(x.v.beJee, (m.get(x.v.beJee) || 0) + 1)
            }
        }
        return [...m.entries()]
            .sort((a, c) => c[1] - a[1])
            .map(([k, v]) => ({ label: k, value: v }))
    }
    const ivB = byIv(b)
    const ivE = byIv(e)

    const beTable = (list, kind) => (
        <div className="table-wrap">
            <table className="table compact">
                <thead>
                    <tr>
                        <th>#</th>
                        <th>{i18n.t('incident')}</th>
                        <th>{i18n.t('createdOn')}</th>
                        <th>{i18n.t('detected')}</th>
                        <th>{i18n.t('region')}</th>
                        <th>
                            {kind === 'ENABLER'
                                ? i18n.t('enabler')
                                : i18n.t('bottleneck')}
                        </th>
                        <th>{i18n.t('interval')}</th>
                        <th>{i18n.t('category')}</th>
                        {kind === 'BOTTLENECK' ? <th>JEE</th> : null}
                        <th>★</th>
                    </tr>
                </thead>
                <tbody>
                    {list.map((x, i) => {
                        const s = sigById(x.trackedEntity)
                        return (
                            <tr key={x.event || i}>
                                <td>{i + 1}</td>
                                <td>
                                    <IncidentCell sig={s} />
                                </td>
                                <td>{fmtDate(x.createdAt)}</td>
                                <td>
                                    {s ? fmtDate(s.a.detectedAt) : ''}
                                </td>
                                <td>
                                    {s
                                        ? ouName(ouAncestor(s.orgUnit, 2))
                                        : ''}
                                </td>
                                <td>{x.v.beDescription}</td>
                                <td>
                                    <IntervalBadge iv={x.v.beInterval} />
                                </td>
                                <td className="small">
                                    {categoryLabel(x.v.beCategory, kind)}
                                </td>
                                {kind === 'BOTTLENECK' ? (
                                    <td>{x.v.beJee || ''}</td>
                                ) : null}
                                <td>
                                    {x.v.beTop === 'true' ? '★' : ''}
                                </td>
                            </tr>
                        )
                    })}
                </tbody>
            </table>
        </div>
    )

    const exportBe = (kind) => {
        const list = kind === 'ENABLER' ? e : b
        downloadCsv(
            kind === 'ENABLER' ? '7-1-7-enablers' : '7-1-7-bottlenecks',
            [
                [
                    'S/N',
                    kind === 'ENABLER' ? 'Enabler' : 'Bottleneck',
                    '7-1-7 Interval',
                    'Thematic Area',
                    'Category',
                    'JEE Technical Area',
                    'Top priority',
                    'Event ID',
                    'Hazard',
                    'Region',
                    'Detected',
                    'Created',
                ],
                ...list.map((x, i) => {
                    const s = sigById(x.trackedEntity)
                    return [
                        i + 1,
                        x.v.beDescription,
                        optLabel('interval717', x.v.beInterval),
                        themeOf(x.v.beCategory),
                        categoryLabel(x.v.beCategory, kind),
                        x.v.beJee || '',
                        x.v.beTop === 'true' ? 'Yes' : '',
                        s?.a?.key || '',
                        s ? optLabel('hazard', s.a.hazard) : '',
                        s ? ouName(ouAncestor(s.orgUnit, 2)) : '',
                        s ? dayOf(s.a.detectedAt) || '' : '',
                        dayOf(x.createdAt) || '',
                    ]
                }),
            ]
        )
    }

    return (
        <>
            <div className="grid2">
                <BeHead
                    title={i18n.t('totalBottlenecks')}
                    n={b.length}
                    className="blue"
                >
                    {OPTION_CODES.interval717.map((k) => (
                        <div key={k}>
                            <span
                                className={`dot iv-${k.toLowerCase()}`}
                            />
                            {optLabel('interval717', k)}
                            <strong>{ivB[k]}</strong>
                        </div>
                    ))}
                </BeHead>
                <BeHead
                    title={i18n.t('totalEnablers')}
                    n={e.length}
                    className="green"
                >
                    {OPTION_CODES.interval717.map((k) => (
                        <div key={k}>
                            <span
                                className={`dot iv-${k.toLowerCase()}`}
                            />
                            {optLabel('interval717', k)}
                            <strong>{ivE[k]}</strong>
                        </div>
                    ))}
                </BeHead>
            </div>
            <div className="grid2">
                <Section title={i18n.t('bottleneckCategories')}>
                    {b.length ? (
                        <ChartHost
                            deps={[b.length]}
                            build={() =>
                                hbars(freq(b, 'BOTTLENECK'), {
                                    labelW: 330,
                                })
                            }
                        />
                    ) : (
                        <p className="muted">—</p>
                    )}
                </Section>
                <Section title={i18n.t('enablerCategories')}>
                    {e.length ? (
                        <ChartHost
                            deps={[e.length]}
                            build={() =>
                                hbars(freq(e, 'ENABLER'), { labelW: 330 })
                            }
                        />
                    ) : (
                        <p className="muted">—</p>
                    )}
                </Section>
            </div>
            <div className="grid2">
                <Section title={i18n.t('bottleneckThemes')}>
                    {b.length ? (
                        <ChartHost
                            deps={[b.length]}
                            build={() => donut(themes(b))}
                        />
                    ) : (
                        <p className="muted">—</p>
                    )}
                </Section>
                <Section title={i18n.t('jeeAreas')}>
                    {jee(b).length ? (
                        <ChartHost
                            deps={[b.length]}
                            build={() =>
                                hbars(jee(b), { labelW: 60 })
                            }
                        />
                    ) : (
                        <p className="muted">—</p>
                    )}
                </Section>
            </div>
            <Section
                title={`${i18n.t('bottleneckTable')} (${b.length})`}
            >
                {b.length ? beTable(b, 'BOTTLENECK') : (
                    <p className="muted">—</p>
                )}
                <div className="btn-row" style={{ marginTop: 8 }}>
                    <CsvButton onClick={() => exportBe('BOTTLENECK')} />
                </div>
            </Section>
            <Section title={`${i18n.t('enablerTable')} (${e.length})`}>
                {e.length ? beTable(e, 'ENABLER') : (
                    <p className="muted">—</p>
                )}
                <div className="btn-row" style={{ marginTop: 8 }}>
                    <CsvButton onClick={() => exportBe('ENABLER')} />
                </div>
            </Section>
        </>
    )
}

function CorrectiveTab({ sc, f, data }) {
    const all = sc.cas.filter(
        (c) => !f.caStatus || c.v.caStatus === f.caStatus
    )
    const imm = all.filter(
        (c) => (c.v.caTerm || 'IMMEDIATE') === 'IMMEDIATE'
    )
    const lt = all.filter((c) => c.v.caTerm === 'LONG_TERM')
    const ib = caStatusCounts(imm, OPTION_CODES.caStatus)
    const colors = {
        NOT_STARTED: '#546e7a',
        IN_PROGRESS: '#1565c0',
        STUCK: '#c62828',
        DEFERRED: '#ef6c00',
        COMPLETED: '#2e7d32',
    }
    const overdue = overdueCorrectives(imm)
    const sigById = (id) => sc.sigs.find((s) => s.id === id)
    const bDesc = (id) =>
        ((data.bes || []).find((x) => x.event === id) || { v: {} }).v
    const corrK = kpis([], [], sc.cas)

    const tbl = (list, longTerm) => (
        <div className="table-wrap">
            <table className="table compact">
                <thead>
                    <tr>
                        <th>#</th>
                        <th>{i18n.t('incident')}</th>
                        <th>{i18n.t('interval')}</th>
                        <th>{i18n.t('bottleneck')}</th>
                        <th>{i18n.t('correctiveAction')}</th>
                        <th>{i18n.t('responsible')}</th>
                        <th>{i18n.t('responsibleInstitution')}</th>
                        {longTerm ? (
                            <>
                                <th>{i18n.t('opportunities')}</th>
                                <th>{i18n.t('timeframe')}</th>
                            </>
                        ) : (
                            <>
                                <th>{i18n.t('targetStart')}</th>
                                <th>{i18n.t('targetEnd')}</th>
                                <th>{i18n.t('status')}</th>
                            </>
                        )}
                        <th>★</th>
                    </tr>
                </thead>
                <tbody>
                    {list.map((c, i) => {
                        const s = sigById(c.trackedEntity)
                        const bv = bDesc(c.v.caBottleneck)
                        const od = overdue.includes(c)
                        return (
                            <tr
                                key={c.event || i}
                                className={od ? 'row-overdue' : ''}
                            >
                                <td>{i + 1}</td>
                                <td>
                                    <IncidentCell sig={s} />
                                </td>
                                <td>
                                    <IntervalBadge iv={bv.beInterval} />
                                </td>
                                <td className="small">
                                    {bv.beDescription || ''}
                                </td>
                                <td>{c.v.caDescription}</td>
                                <td>{c.v.caPerson}</td>
                                <td>{c.v.caInstitution}</td>
                                {longTerm ? (
                                    <>
                                        <td className="small">
                                            {c.v.caOpportunities}
                                        </td>
                                        <td>{c.v.caTimeframe}</td>
                                    </>
                                ) : (
                                    <>
                                        <td>{fmtDate(c.v.caStart)}</td>
                                        <td>
                                            {fmtDate(c.v.caEnd)}
                                            {od ? (
                                                <div className="sub danger">
                                                    ⚠ {i18n.t('overdue')}
                                                </div>
                                            ) : null}
                                        </td>
                                        <td>
                                            <CaStatusBadge
                                                status={c.v.caStatus}
                                            />
                                        </td>
                                    </>
                                )}
                                <td>
                                    {c.v.caTop === 'true' ? '★' : ''}
                                </td>
                            </tr>
                        )
                    })}
                </tbody>
            </table>
        </div>
    )

    const exportCa = () => {
        downloadCsv('7-1-7-corrective-actions', [
            [
                'S/N',
                'Event ID',
                'Incident',
                'Region',
                'Verification Status',
                'Date of Detection',
                'Incident Status',
                '7-1-7 Interval',
                'Bottleneck Description',
                'Corrective Action',
                'Immediate / long-term',
                'Responsible Person',
                'Responsible Institution',
                'Target Start',
                'Target End',
                'Implementation Status',
                'Completion date',
                'Opportunities for planning and funding',
                'Target timeframe',
                'Top priority',
                'Created Date',
            ],
            ...all.map((c, i) => {
                const s = sigById(c.trackedEntity) || { a: {} }
                const b = bDesc(c.v.caBottleneck)
                return [
                    i + 1,
                    s.a.key || '',
                    optLabel('hazard', s.a.hazard),
                    s.orgUnit
                        ? ouName(ouAncestor(s.orgUnit, 2))
                        : '',
                    s.a.verifiedAt ? 'Confirmed' : 'Unverified',
                    dayOf(s.a.detectedAt) || '',
                    s.a.stage && isOpen(s) ? 'Open' : 'Closed',
                    optLabel('interval717', b.beInterval),
                    b.beDescription || '',
                    c.v.caDescription,
                    optLabel('caTerm', c.v.caTerm),
                    c.v.caPerson,
                    c.v.caInstitution,
                    c.v.caStart,
                    c.v.caEnd,
                    optLabel('caStatus', c.v.caStatus),
                    c.v.caCompleted,
                    c.v.caOpportunities,
                    c.v.caTimeframe,
                    c.v.caTop === 'true' ? 'Yes' : '',
                    dayOf(c.createdAt),
                ]
            }),
        ])
    }

    return (
        <>
            <div className="grid2">
                <BeHead
                    title={`⚡ ${i18n.t('immediateActions')}`}
                    n={imm.length}
                    className="blue"
                >
                    {OPTION_CODES.caStatus.map((s) => (
                        <div key={s}>
                            <span
                                className="dot"
                                style={{ background: colors[s] }}
                            />
                            {optLabel('caStatus', s)}
                            <strong>{ib[s]}</strong>
                            <span className="sub">
                                {imm.length
                                    ? ` ${Math.round((ib[s] / imm.length) * 100)}%`
                                    : ''}
                            </span>
                        </div>
                    ))}
                </BeHead>
                <BeHead
                    title={`◷ ${i18n.t('longTermActions')}`}
                    n={lt.length}
                    className="purple"
                >
                    <div>
                        ★ {i18n.t('topPriority')}
                        <strong>
                            {lt.filter((c) => c.v.caTop === 'true').length}
                        </strong>
                        <span className="sub"> / {lt.length}</span>
                    </div>
                    <div>
                        ⚠ {i18n.t('overdueImmediate')}
                        <strong>{overdue.length}</strong>
                    </div>
                </BeHead>
            </div>
            <div className="grid2">
                <Section title={i18n.t('kpi4')}>
                    <ChartHost
                        deps={[sc.cas.length, corrK.corrective?.pct]}
                        build={() =>
                            vbars(
                                [
                                    {
                                        label: i18n.t('kpi4'),
                                        value: corrK.corrective?.pct,
                                        color: COLORS.ok,
                                        sub: `${sc.cas.filter((c) => c.v.caStatus === 'COMPLETED').length}/${sc.cas.length}`,
                                    },
                                ],
                                { pct: true, height: 200, width: 300 }
                            )
                        }
                    />
                </Section>
                <Section title={i18n.t('immediateByStatus')}>
                    <ChartHost
                        deps={[imm.length]}
                        build={() =>
                            vbars(
                                OPTION_CODES.caStatus.map((s) => ({
                                    label: optLabel('caStatus', s),
                                    value: ib[s],
                                    color: colors[s],
                                })),
                                { height: 220 }
                            )
                        }
                    />
                </Section>
            </div>
            <Section
                title={`${i18n.t('immediateList')} (${imm.length})`}
            >
                {imm.length ? tbl(imm, false) : (
                    <p className="muted">—</p>
                )}
                <div className="btn-row" style={{ marginTop: 8 }}>
                    <CsvButton onClick={exportCa} />
                </div>
            </Section>
            <Section title={`${i18n.t('longTermList')} (${lt.length})`}>
                {lt.length ? tbl(lt, true) : (
                    <p className="muted">—</p>
                )}
            </Section>
        </>
    )
}

function OperationalTab({ sc, geo }) {
    const open = sc.sigs.filter(isOpen)
    const highRisk = open.filter((s) =>
        ['HIGH', 'VERY_HIGH'].includes(s.a.risk)
    )
    const incomplete = sc.rows
        .filter(
            (r) =>
                isOpen(r.sig) &&
                r.k.incompleteEras?.length &&
                r.k.notification
        )
        .sort((a, b) =>
            String(a.k.notification || '').localeCompare(
                String(b.k.notification || '')
            )
        )
    const reviews = open
        .filter((s) => s.a.stage === 'MONITORING' && s.a.nextReview)
        .sort((a, b) => a.a.nextReview.localeCompare(b.a.nextReview))
    const counts = new Map()
    for (const s of open) {
        const r = ouAncestor(s.orgUnit, 2)
        counts.set(r, (counts.get(r) || 0) + 1)
    }
    const RISKC = {
        VERY_HIGH: '#b71c1c',
        HIGH: '#e65100',
        MODERATE: '#f9a825',
        LOW: '#2e7d32',
    }
    const [invState, setInvState] = useState(null)
    useEffect(() => {
        loadInvestigations()
            .then(setInvState)
            .catch(() => setInvState({ bySignal: {} }))
    }, [sc.sigs])
    const who = computeWhoKpis(sc.sigs, invState)
    const week = weeklyEpiSummary(sc.sigs)
    const whoTone = (k) =>
        k.pct == null
            ? undefined
            : k.pct >= 80
              ? 'good'
              : k.pct < 50
                ? 'bad'
                : undefined
    const whoPct = (k) => (k.pct == null ? '—' : `${k.pct}%`)

    return (
        <>
            <div className="kpis">
                {[
                    'RAW',
                    'TRIAGE',
                    'VERIFICATION',
                    'RISK_ASSESSMENT',
                    'EARLY_ACTION',
                    'MONITORING',
                ].map((st) => (
                    <Kpi
                        key={st}
                        stage={st}
                        label={optLabel('stage', st)}
                        value={
                            open.filter((s) => (s.a.stage || 'RAW') === st)
                                .length
                        }
                    />
                ))}
                <Kpi
                    stage="overdue"
                    label={i18n.t('kpiOverdue')}
                    value={open.filter(isOverdue).length}
                    tone="bad"
                />
            </div>
            <div className="kpis" style={{ marginTop: 8 }}>
                <Kpi
                    label={i18n.t('Verified ≤ 48h')}
                    value={whoPct(who.verified48h)}
                    sub={`${who.verified48h.met}/${who.verified48h.n}`}
                    tone={whoTone(who.verified48h)}
                />
                <Kpi
                    label={i18n.t('Risk assessed ≤ 48h after verification')}
                    value={whoPct(who.riskAssessed48h)}
                    sub={`${who.riskAssessed48h.met}/${who.riskAssessed48h.n}`}
                    tone={whoTone(who.riskAssessed48h)}
                />
                <Kpi
                    label={i18n.t('Investigations ≤ 72h after verification')}
                    value={whoPct(who.investigation72h)}
                    sub={`${who.investigation72h.met}/${who.investigation72h.n}`}
                    tone={whoTone(who.investigation72h)}
                />
                <Kpi
                    label={i18n.t('Lab confirm ≤ 72h')}
                    value={whoPct(who.labConfirm72h)}
                    sub={`${who.labConfirm72h.met}/${who.labConfirm72h.n}`}
                    tone={whoTone(who.labConfirm72h)}
                />
                <div style={{ alignSelf: 'center' }}>
                    <Button
                        small
                        onClick={() =>
                            downloadCsvText(
                                `weekly-epi-${week.weekEnd}.csv`,
                                weeklyEpiCsv(week)
                            )
                        }
                    >
                        {i18n.t('Export weekly epi summary')}
                    </Button>
                </div>
            </div>
            <div className="grid2">
                <Section title={i18n.t('openSignalsMap')}>
                    {geo ? (
                        <>
                            <ChartHost
                                deps={[open.length, geo.size]}
                                build={() =>
                                    mapSvg(geo, {
                                        level: 2,
                                        values: counts,
                                        legendTitle: i18n.t('kpiOpen'),
                                        markers: open.map((s) => ({
                                            ou: s.orgUnit,
                                            color: RISKC[s.a.risk] || '#546e7a',
                                            r:
                                                s.a.risk === 'VERY_HIGH'
                                                    ? 8
                                                    : s.a.risk === 'HIGH'
                                                      ? 7
                                                      : 5,
                                            label: `${s.a.key} · ${optLabel('hazard', s.a.hazard)} · ${optLabel('risk', s.a.risk) || '—'}`,
                                        })),
                                    })
                                }
                            />
                            {!geo.size ? (
                                <p className="muted">
                                    {i18n.t(
                                        'No organisation unit boundaries with geometry were found for this map level. Upload boundaries in DHIS2 Maintenance → Organisation units, or try another map level.'
                                    )}
                                </p>
                            ) : null}
                            <div className="legend">
                                {Object.entries(RISKC).map(([k, c]) => (
                                    <span key={k}>
                                        <i style={{ background: c }} />{' '}
                                        {optLabel('risk', k)}
                                    </span>
                                ))}
                                <span>
                                    <i style={{ background: '#546e7a' }} />{' '}
                                    {i18n.t('notAssessed')}
                                </span>
                            </div>
                        </>
                    ) : (
                        <p className="muted">{i18n.t('Loading map…')}</p>
                    )}
                </Section>
                <Section title={`${i18n.t('highRiskOpen')} (${highRisk.length})`}>
                    {highRisk.length ? (
                        <div className="table-wrap">
                            <table className="table compact">
                                <tbody>
                                    {highRisk.map((s) => (
                                            <tr key={s.id}>
                                                <td>
                                                    <IncidentCell sig={s} />
                                                </td>
                                                <td>
                                                    <RiskChip risk={s.a.risk} />
                                                </td>
                                                <td>
                                                    <StageTag
                                                        stage={s.a.stage}
                                                    />
                                                </td>
                                                <td>{s.a.owner || '—'}</td>
                                                <td>
                                                    <SlaBadge sig={s} />
                                                </td>
                                            </tr>
                                        ))}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        <p className="muted">—</p>
                    )}
                </Section>
            </div>
            <Section
                title={`${i18n.t('incompleteEras')} (${incomplete.length})`}
            >
                <p className="sub">{i18n.t('incompleteErasHelp')}</p>
                <div className="table-wrap">
                    <table className="table compact">
                        <thead>
                            <tr>
                                <th>{i18n.t('incident')}</th>
                                <th>{i18n.t('notified')}</th>
                                <th>{i18n.t('daysSinceNotif')}</th>
                                <th>{i18n.t('missingEras')}</th>
                                <th>{i18n.t('owner')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {incomplete.length ? (
                                incomplete.map((r) => {
                                    const d = daysBetween(
                                        r.k.notification,
                                        dayOf(new Date())
                                    )
                                    return (
                                        <tr
                                            key={r.sig.id}
                                            className={
                                                d > 7 ? 'row-overdue' : ''
                                            }
                                        >
                                            <td>
                                                <IncidentCell sig={r.sig} />
                                            </td>
                                            <td>
                                                {fmtDate(r.k.notification)}
                                            </td>
                                            <td
                                                className={
                                                    d > 7
                                                        ? 'days-overdue'
                                                        : ''
                                                }
                                            >
                                                {d}
                                                {d > 7 ? ' ⚠' : ''}
                                            </td>
                                            <td>
                                                {(
                                                    r.k.incompleteEras || []
                                                ).map((n) => (
                                                    <span
                                                        key={n}
                                                        className="era-chip c-notdone"
                                                        title={eraLabel(n)}
                                                    >
                                                        ERA{n}{' '}
                                                    </span>
                                                ))}
                                            </td>
                                            <td>{r.sig.a.owner || '—'}</td>
                                        </tr>
                                    )
                                })
                            ) : (
                                <tr>
                                    <td
                                        colSpan={5}
                                        className="muted"
                                        style={{ textAlign: 'center' }}
                                    >
                                        —
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </Section>
            <div className="grid2">
                <Section
                    title={`${i18n.t('upcomingReviews')} (${reviews.length})`}
                >
                    {reviews.length ? (
                        <div className="table-wrap">
                            <table className="table compact">
                                <tbody>
                                    {reviews.slice(0, 20).map((s) => (
                                            <tr key={s.id}>
                                                <td>
                                                    <Link to={`/signal/${s.id}`}>
                                                        {s.a.key}
                                                    </Link>
                                                </td>
                                                <td>
                                                    {fmtDate(s.a.nextReview)}
                                                </td>
                                                <td>
                                                    <RiskChip risk={s.a.risk} />
                                                </td>
                                                <td>
                                                    <SlaBadge sig={s} />
                                                </td>
                                            </tr>
                                        ))}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        <p className="muted">—</p>
                    )}
                </Section>
                <Section
                    title={`${i18n.t('overdueCorrective')} (${overdueCorrectives(sc.cas).length})`}
                >
                    {(() => {
                        const caOver = overdueCorrectives(sc.cas)
                        return caOver.length ? (
                            <div className="table-wrap">
                                <table className="table compact">
                                    <tbody>
                                        {caOver.map((c) => {
                                            const s = sc.sigs.find(
                                                (x) => x.id === c.trackedEntity
                                            )
                                            return (
                                                <tr key={c.event}>
                                                    <td>
                                                        <IncidentCell
                                                            sig={s}
                                                        />
                                                    </td>
                                                    <td>
                                                        {c.v.caDescription}
                                                    </td>
                                                    <td>{c.v.caPerson}</td>
                                                    <td>
                                                        {fmtDate(c.v.caEnd)}
                                                    </td>
                                                    <td>
                                                        <CaStatusBadge
                                                            status={
                                                                c.v.caStatus
                                                            }
                                                        />
                                                    </td>
                                                </tr>
                                            )
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        ) : (
                            <p className="muted">—</p>
                        )
                    })()}
                </Section>
            </div>
        </>
    )
}

function HazardTab({ sc, f, geo }) {
    const byHaz = groupPerf(sc.rows, sc.sigs, (s) => s.a.hazard)
    const byGroup = groupPerf(sc.rows, sc.sigs, (s) => s.a.hazardGroup)
    const allHaz = hazardsForChart(byHaz)
    const hazardFilter = f?.hazard || ''
    const hazValues = useMemo(
        () =>
            countByPlace(sc.sigs, 2, {
                hazard: hazardFilter || undefined,
            }),
        [sc.sigs, hazardFilter]
    )
    const fullBars = fullByHazardGroupBars(byGroup, PALETTE).map((b) => ({
        label: optLabel('hazardGroup', b.key),
        value: b.value,
        color: b.color,
        sub: `${b.met}/${b.n}`,
    }))

    return (
        <>
            <Section
                title={
                    hazardFilter
                        ? `${i18n.t('Hazard choropleth')}: ${optLabel('hazard', hazardFilter)}`
                        : i18n.t('Hazard choropleth')
                }
            >
                <MapOrTable
                    geo={geo}
                    level={2}
                    values={hazValues}
                    legendTitle={i18n.t('Signals')}
                    hue="blue"
                />
            </Section>
            <div className="grid2">
                <Section title={i18n.t('signalsByHazard')}>
                    <ChartHost
                        deps={[allHaz.map((g) => g.n).join('|')]}
                        build={() =>
                            hbars(
                                allHaz.map((g) => ({
                                    label: optLabel('hazard', g.key),
                                    value: g.n,
                                })),
                                { labelW: 280 }
                            )
                        }
                    />
                </Section>
                <Section title={i18n.t('fullByHazardGroup')}>
                    {fullBars.length ? (
                        <ChartHost
                            deps={[fullBars.map((b) => b.value).join('|')]}
                            build={() => vbars(fullBars, { pct: true })}
                        />
                    ) : (
                        <p className="muted">—</p>
                    )}
                </Section>
            </div>
            <Section title={i18n.t('perfByHazardGroup')}>
                <PerfTable
                    groups={byGroup}
                    labelFn={(k) => optLabel('hazardGroup', k)}
                    title={i18n.t('hazardGroup')}
                />
            </Section>
            <Section title={i18n.t('perfByHazard')}>
                <PerfTable
                    groups={allHaz.filter((g) => g.n > 0)}
                    labelFn={(k) => optLabel('hazard', k)}
                    title={i18n.t('hazard')}
                />
                <div className="btn-row" style={{ marginTop: 8 }}>
                    <CsvButton
                        onClick={() =>
                            downloadCsv('performance-by-hazard', [
                                PERF_CSV_HEAD,
                                ...perfCsvRows(byHaz, (k) =>
                                    optLabel('hazard', k)
                                ),
                            ])
                        }
                    />
                </div>
            </Section>
        </>
    )
}

function LocationTab({ sc, f, geo, popByOu }) {
    const lvl = +f.level || 2
    const groups = groupPerf(sc.rows, sc.sigs, (s) =>
        ouAncestor(s.orgUnit, lvl)
    )
    const metric = f.metric || 'signals'
    const attack = useMemo(
        () =>
            attackRateByPlace(sc.sigs, lvl, popByOu || new Map(), {
                hazard: f.hazard || undefined,
            }),
        [sc.sigs, lvl, popByOu, f.hazard]
    )
    const hazardVals = useMemo(
        () =>
            countByPlace(sc.sigs, lvl, {
                hazard: f.hazard || undefined,
            }),
        [sc.sigs, lvl, f.hazard]
    )
    const vals = new Map()
    if (metric === 'hazard') {
        for (const [k, v] of hazardVals) {
            vals.set(k, v)
        }
    } else if (metric === 'attackRate') {
        for (const [k, v] of attack.values) {
            vals.set(k, v)
        }
    } else {
        for (const g of groups) {
            let v
            if (metric === 'events') {
                v = g.events
            } else if (metric === 'cases') {
                v = g.cases
            } else if (metric === 'full') {
                v = g.K.full.pct
            } else if (metric === 'detection') {
                v = g.K.detection.pct
            } else if (metric === 'notification') {
                v = g.K.notification.pct
            } else if (metric === 'response') {
                v = g.K.response.pct
            } else if (metric === 'medDet') {
                v = g.K.median.detection
            } else {
                v = g.n
            }
            if (v !== null && v !== undefined) {
                vals.set(g.key, v)
            }
        }
    }
    const isPct = ['full', 'detection', 'notification', 'response'].includes(
        metric
    )
    const legendTitle = {
        signals: i18n.t('kpiReceived'),
        events: i18n.t('eventsN'),
        full: i18n.t('pctFull'),
        detection: i18n.t('pctDetection'),
        notification: i18n.t('pctNotification'),
        response: i18n.t('pctResponse'),
        medDet: i18n.t('medianDetection'),
        cases: i18n.t('cases'),
        hazard: i18n.t('Hazard count'),
        attackRate:
            attack.mode === 'rate'
                ? i18n.t('Attack rate / 100,000')
                : i18n.t('Cases (population unavailable)'),
    }[metric]
    const canMap = geo && geoHasPolygons(geo, lvl)
    const r6 = metric === 'hazard' || metric === 'attackRate'

    return (
        <>
            <Section title={i18n.t('perfMap')}>
                {r6 ? (
                    <MapOrTable
                        geo={geo}
                        level={lvl}
                        values={vals}
                        legendTitle={legendTitle}
                        hue={metric === 'attackRate' ? 'red' : 'blue'}
                    />
                ) : geo ? (
                    canMap ? (
                        <ChartHost
                            deps={[groups.length, metric, lvl, geo.size]}
                            build={() =>
                                mapSvg(geo, {
                                    level: lvl,
                                    values: vals,
                                    max: isPct ? 100 : undefined,
                                    hue: isPct
                                        ? 'rag'
                                        : metric === 'medDet'
                                          ? 'red'
                                          : 'blue',
                                    fmt: (v) =>
                                        isPct
                                            ? `${Math.round(v)}%`
                                            : String(Math.round(v * 10) / 10),
                                    legendTitle,
                                    width: 720,
                                    height: 480,
                                })
                            }
                        />
                    ) : (
                        <MapOrTable
                            geo={geo}
                            level={lvl}
                            values={vals}
                            legendTitle={legendTitle}
                            hue="blue"
                        />
                    )
                ) : (
                    <p className="muted">{i18n.t('Loading map…')}</p>
                )}
            </Section>
            <Section title={i18n.t('Attack rate choropleth')}>
                <MapOrTable
                    geo={geo}
                    level={lvl}
                    values={attack.values}
                    legendTitle={
                        attack.mode === 'rate'
                            ? i18n.t('Attack rate / 100,000')
                            : i18n.t('Cases (population unavailable)')
                    }
                    hue="red"
                />
                {attack.mode === 'rate' ? (
                    <p className="muted">
                        {i18n.t(
                            'Attack rates use reported cases per 100,000 population. Areas without a population denominator are omitted.'
                        )}
                    </p>
                ) : null}
            </Section>
            <Section title={i18n.t('perfByLocation')}>
                <PerfTable
                    groups={groups}
                    labelFn={(k) => (k === '—' ? '—' : ouName(k) || '—')}
                    title={lvl === 2 ? i18n.t('region') : i18n.t('district')}
                />
                <div className="btn-row" style={{ marginTop: 8 }}>
                    <CsvButton
                        onClick={() =>
                            downloadCsv('performance-by-location', [
                                PERF_CSV_HEAD,
                                ...perfCsvRows(groups, (k) =>
                                    k === '—'
                                        ? '—'
                                        : ouName(k) || k
                                ),
                            ])
                        }
                    />
                </div>
            </Section>
        </>
    )
}

function PeopleTab({ sc, data }) {
    const ppl = peopleStats(sc, data.logs)
    const dur = (x) =>
        x === null || x === undefined ? '—' : fmtDuration(x)
    const bySource = groupPerf(sc.rows, sc.sigs, (s) => s.a.source)

    return (
        <>
            <p className="sub">{i18n.t('peopleHelp')}</p>
            <Section title={i18n.t('perfByUser')}>
                {ppl.length ? (
                    <div className="table-wrap">
                        <table className="table compact">
                            <thead>
                                <tr>
                                    {[
                                        i18n.t('user'),
                                        i18n.t('reported'),
                                        i18n.t('triaged'),
                                        i18n.t('medianTime'),
                                        i18n.t('verified'),
                                        i18n.t('medianTime'),
                                        i18n.t('assessed'),
                                        i18n.t('medianTime'),
                                        i18n.t('actionsN'),
                                        i18n.t('closedN'),
                                        i18n.t('ownedOpen'),
                                        i18n.t('ownedOverdue'),
                                    ].map((h, i) => (
                                        <th key={`${h}-${i}`}>{h}</th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {ppl.map((p) => (
                                    <tr key={p.user}>
                                        <td>{p.user}</td>
                                        <td className="num">{p.created}</td>
                                        <td className="num">{p.triageN}</td>
                                        <td>{dur(p.mTriage)}</td>
                                        <td className="num">{p.verifyN}</td>
                                        <td>{dur(p.mVerify)}</td>
                                        <td className="num">{p.riskN}</td>
                                        <td>{dur(p.mRisk)}</td>
                                        <td className="num">{p.actions}</td>
                                        <td className="num">{p.closed}</td>
                                        <td className="num">{p.ownedOpen}</td>
                                        <td
                                            className={`num${p.ownedOverdue ? ' danger' : ''}`}
                                        >
                                            {p.ownedOverdue}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <p className="muted">—</p>
                )}
                <div className="btn-row" style={{ marginTop: 8 }}>
                    <Button
                        small
                        onClick={() =>
                            downloadCsv('performance-by-user', [
                                [
                                    'User',
                                    'Reported',
                                    'Triaged',
                                    'Median triage h',
                                    'Verified',
                                    'Median verification h',
                                    'Assessed',
                                    'Median assessment h',
                                    'Actions',
                                    'Closed',
                                    'Owned open',
                                    'Owned overdue',
                                ],
                                ...ppl.map((p) => [
                                    p.user,
                                    p.created,
                                    p.triageN,
                                    p.mTriage === null
                                        ? ''
                                        : Math.round(p.mTriage * 10) / 10,
                                    p.verifyN,
                                    p.mVerify === null
                                        ? ''
                                        : Math.round(p.mVerify * 10) / 10,
                                    p.riskN,
                                    p.mRisk === null
                                        ? ''
                                        : Math.round(p.mRisk * 10) / 10,
                                    p.actions,
                                    p.closed,
                                    p.ownedOpen,
                                    p.ownedOverdue,
                                ]),
                            ])
                        }
                    >
                        ⬇ CSV
                    </Button>
                </div>
            </Section>
            <div className="grid2">
                <Section title={i18n.t('workload')}>
                    {ppl.length ? (
                        <ChartHost
                            deps={[ppl.length]}
                            build={() =>
                                hbars(
                                    ppl.slice(0, 12).map((p) => ({
                                        label: p.user,
                                        value:
                                            p.triageN +
                                            p.verifyN +
                                            p.riskN +
                                            p.actions,
                                    }))
                                )
                            }
                        />
                    ) : (
                        <p className="muted">—</p>
                    )}
                </Section>
                <Section title={i18n.t('perfBySource')}>
                    <PerfTable
                        groups={bySource}
                        labelFn={(k) => optLabel('source', k)}
                        title={i18n.t('source')}
                    />
                </Section>
            </div>
        </>
    )
}

function RiskTab({ sc, data }) {
    const list = (data.risks || [])
        .filter((r) => sc.ids.has(r.trackedEntity))
        .sort((a, b) =>
            String(b.createdAt).localeCompare(String(a.createdAt))
        )
    // Assign ascending version numbers (oldest = V1).
    const versions = new Map()
    for (const r of [...list].reverse()) {
        const n = (versions.get(r.trackedEntity) || 0) + 1
        versions.set(r.trackedEntity, n)
        r._ver = n
    }
    const lvl = (r) => r.v.raDecided || r.v.raComputed
    const byLevel = ['VERY_HIGH', 'HIGH', 'MODERATE', 'LOW'].map((l) => ({
        label: optLabel('risk', l),
        value: list.filter((r) => lvl(r) === l).length,
        color: {
            VERY_HIGH: '#b71c1c',
            HIGH: '#e65100',
            MODERATE: '#f9a825',
            LOW: '#2e7d32',
        }[l],
    }))
    const sigById = (id) => sc.sigs.find((s) => s.id === id)
    const openAssessed = list.filter((r) => {
        const s = sigById(r.trackedEntity)
        return s && isOpen(s)
    }).length

    return (
        <>
            <div className="grid2">
                <Section title={i18n.t('assessmentsByLevel')}>
                    <ChartHost
                        deps={[list.length]}
                        build={() => vbars(byLevel, { height: 220 })}
                    />
                </Section>
                <Section title={i18n.t('register')}>
                    <div className="kpis">
                        <Kpi label={i18n.t('records')} value={list.length} />
                        <Kpi
                            label={i18n.t('signalsAssessed')}
                            value={new Set(list.map((r) => r.trackedEntity)).size}
                        />
                        <Kpi label={i18n.t('openOnly')} value={openAssessed} />
                    </div>
                </Section>
            </div>
            <Section title={i18n.t('riskRegister')}>
                {list.length ? (
                    <div className="table-wrap">
                        <table className="table compact">
                            <thead>
                                <tr>
                                    {[
                                        i18n.t('assessment'),
                                        i18n.t('raTool'),
                                        i18n.t('risk'),
                                        i18n.t('confidence'),
                                        i18n.t('decision'),
                                        i18n.t('assessor'),
                                        i18n.t('dateDone'),
                                        i18n.t('eventStatus'),
                                        '',
                                    ].map((h, i) => (
                                        <th key={h || `col-${i}`}>{h}</th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {list.map((r) => {
                                    const s = sigById(r.trackedEntity)
                                    const risk = lvl(r)
                                    const latest =
                                        r._ver === versions.get(r.trackedEntity)
                                    const verLabel = latest
                                        ? `V${r._ver} of ${versions.get(r.trackedEntity)} · ${i18n.t('latest')}`
                                        : `V${r._ver}`
                                    const tool =
                                        optLabel('raTool', r.v.raTool) +
                                        (r.v.raPreVerification === 'true'
                                            ? ` · ${i18n.t('preVerification')}`
                                            : '')
                                    return (
                                        <tr
                                            key={r.event}
                                            className={`rk-${String(risk || '')
                                                .toLowerCase()}`}
                                        >
                                            <td>
                                                {s ? (
                                                    <>
                                                        <Link
                                                            to={`/signal/${s.id}`}
                                                        >
                                                            {s.a.key}
                                                        </Link>
                                                        <div className="sub">
                                                            {optLabel(
                                                                'hazard',
                                                                s.a.hazard
                                                            )}{' '}
                                                            ·{' '}
                                                            {ouName(
                                                                ouAncestor(
                                                                    s.orgUnit,
                                                                    2
                                                                ) || s.orgUnit
                                                            )}
                                                        </div>
                                                        <div>
                                                            <span
                                                                className={`badge ${latest ? 'b-ok' : 'b-muted'}`}
                                                            >
                                                                {verLabel}
                                                            </span>
                                                        </div>
                                                    </>
                                                ) : (
                                                    '—'
                                                )}
                                            </td>
                                            <td>{tool}</td>
                                            <td>
                                                <RiskChip risk={risk} />
                                            </td>
                                            <td>
                                                {optLabel(
                                                    'confidence',
                                                    r.v.raConfidence
                                                )}
                                            </td>
                                            <td>
                                                {optLabel(
                                                    'decision',
                                                    r.v.raDecision
                                                )}
                                            </td>
                                            <td>
                                                {(r.createdBy || {}).username ||
                                                    ''}
                                            </td>
                                            <td>{fmtDateTime(r.createdAt)}</td>
                                            <td>
                                                {s ? (
                                                    <span
                                                        className={`badge ${isOpen(s) ? 'status-open' : 'status-closed'}`}
                                                    >
                                                        {isOpen(s)
                                                            ? i18n.t('open')
                                                            : i18n.t('closed')}
                                                    </span>
                                                ) : (
                                                    '—'
                                                )}
                                            </td>
                                            <td>
                                                {s ? (
                                                    <Link
                                                        className="link"
                                                        to={`/reports?tpl=qira&sig=${s.id}&ev=${r.event}`}
                                                    >
                                                        📄 {i18n.t('report')}
                                                    </Link>
                                                ) : null}
                                            </td>
                                        </tr>
                                    )
                                })}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <p className="muted">—</p>
                )}
            </Section>
        </>
    )
}
