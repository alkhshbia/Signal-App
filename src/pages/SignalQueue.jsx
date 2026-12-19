import i18n from '@dhis2/d2-i18n'
import {
    Button,
    ButtonStrip,
    Checkbox,
    Chip,
    DataTable,
    DataTableBody,
    DataTableCell,
    DataTableColumnHeader,
    DataTableHead,
    DataTableRow,
    InputField,
    NoticeBox,
    Pagination,
    SegmentedControl,
    SingleSelectField,
    SingleSelectOption,
} from '@dhis2/ui'
import { rowsToCsv } from 'dhis2-report'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useApp } from '../app/AppProvider.jsx'
import {
    CROSS_QUEUES,
    PAGE_SIZE,
    QUEUE_LABELS,
    SCOPE_QUEUE,
    filterQueue,
    queueCountsFor,
    queueLabel,
    sortSignals,
} from '../app/queuesLogic.js'
import {
    PageHeader,
    RiskTag,
    SlaBadge,
    StageTag,
    optionItems,
    selectOptions,
    useToast,
} from '../app/shared.jsx'
import { TestDataMark } from '../app/TestDataMark.jsx'
import classes from '../App.module.css'
import { loadGeo } from '../domain/charts.js'
import { escapeAttribution, mapTiles } from '../domain/config.js'
import { downloadCsvText } from '../domain/exportGuard.js'
import { OPTION_CODES } from '../domain/ids.js'
import { optLabel } from '../domain/options.js'
import {
    isOpen,
    isOverdue,
    isPartialData,
    ouAncestor,
    ouName,
    querySignalPage,
    serverListsReady,
} from '../domain/store.js'
import { isTestSurveillanceRecord } from '../domain/testRecords.js'
import { fmtDateTime } from '../domain/time.js'
import { BULK_LIMIT, listFieldChanges } from '../domain/workflow.js'
import { BulkAssignForm } from './BulkAssignForm.jsx'

const STAGE_COLOR = {
    RAW: '#6b7280',
    TRIAGE: '#2563eb',
    VERIFICATION: '#7c3aed',
    RISK_ASSESSMENT: '#d97706',
    EARLY_ACTION: '#dc2626',
    MONITORING: '#0d9488',
    CLOSED: '#16a34a',
    DISCARDED: '#9ca3af',
    DUPLICATE: '#a16207',
}

const BOARD_COLS = [
    'RAW',
    'TRIAGE',
    'VERIFICATION',
    'RISK_ASSESSMENT',
    'EARLY_ACTION',
    'MONITORING',
]

const EMPTY_FILTERS = {
    q: '',
    stage: '',
    hazardGroup: '',
    region: '',
    risk: '',
    from: '',
    to: '',
    hazard: '',
    sector: '',
    method: '',
    source: '',
    origin: '',
}

const BOARD_TILE_STAGE = {
    RAW: classes.stRaw,
    TRIAGE: classes.stTriage,
    VERIFICATION: classes.stVerification,
    RISK_ASSESSMENT: classes.stRiskAssessment,
    EARLY_ACTION: classes.stEarlyAction,
    MONITORING: classes.stMonitoring,
}

const BOARD_TILE_RISK = {
    VERY_HIGH: classes.rkVeryHigh,
    HIGH: classes.rkHigh,
    MODERATE: classes.rkModerate,
    LOW: classes.rkLow,
}

export function buildMapPopup(items, { optLabelFn = optLabel } = {}) {
    const container = document.createElement('div')
    for (const s of items.slice(0, 10)) {
        const row = document.createElement('div')
        const link = document.createElement('a')
        link.setAttribute(
            'href',
            `#/signal/${encodeURIComponent(String(s.id ?? ''))}`
        )
        link.textContent = String(s.a?.key || s.id || '')
        row.appendChild(link)
        row.appendChild(
            document.createTextNode(
                ` – ${optLabelFn('hazard', s.a?.hazard)} – ${optLabelFn('stage', s.a?.stage)}`
            )
        )
        container.appendChild(row)
    }
    if (items.length > 10) {
        const more = document.createElement('div')
        more.textContent = `+${items.length - 10}`
        container.appendChild(more)
    }
    return container
}

export function buildMapTooltip(items, { ouNameFn = ouName } = {}) {
    const el = document.createElement('span')
    el.textContent = `${items.length} · ${ouNameFn(items[0]?.orgUnit)}`
    return el
}

function boardSort(items) {
    return items.slice().sort((a, b) => {
        const ao = isOverdue(a) ? 0 : 1
        const bo = isOverdue(b) ? 0 : 1
        if (ao !== bo) {
            return ao - bo
        }
        const riskRank = (s) =>
            ['VERY_HIGH', 'HIGH', 'MODERATE', 'LOW'].indexOf(s.a?.risk) 
        const ar = riskRank(a)
        const br = riskRank(b)
        const ax = ar === -1 ? 99 : ar
        const bx = br === -1 ? 99 : br
        if (ax !== bx) {
            return ax - bx
        }
        return String(b.enrolledAt || '').localeCompare(String(a.enrolledAt || ''))
    })
}

function ensureLeaflet() {
    return new Promise((resolve, reject) => {
        if (window.L) {
            resolve(window.L)
            return
        }
        if (!document.getElementById('signal-leaflet-css')) {
            const link = document.createElement('link')
            link.id = 'signal-leaflet-css'
            link.rel = 'stylesheet'
            link.href = 'vendor/leaflet.css'
            document.head.appendChild(link)
        }
        const existing = document.getElementById('signal-leaflet-js')
        if (existing) {
            existing.addEventListener('load', () => resolve(window.L))
            existing.addEventListener('error', reject)
            return
        }
        const script = document.createElement('script')
        script.id = 'signal-leaflet-js'
        script.src = 'vendor/leaflet.js'
        script.onload = () => resolve(window.L)
        script.onerror = reject
        document.body.appendChild(script)
    })
}

function centroid(geom) {
    if (!geom) {
        return null
    }
    if (geom.type === 'Point') {
        return [geom.coordinates[1], geom.coordinates[0]]
    }
    const pts = []
    const walk = (c) => {
        if (typeof c[0] === 'number') {
            pts.push(c)
        } else {
            c.forEach(walk)
        }
    }
    walk(geom.coordinates)
    if (!pts.length) {
        return null
    }
    const lon = pts.reduce((s, p) => s + p[0], 0) / pts.length
    const lat = pts.reduce((s, p) => s + p[1], 0) / pts.length
    return [lat, lon]
}

function regionalFallback(list) {
    const counts = new Map()
    for (const s of list) {
        const rid = ouAncestor(s.orgUnit, 2) || s.orgUnit
        counts.set(rid, (counts.get(rid) || 0) + 1)
    }
    return [...counts.entries()]
        .map(([id, n]) => ({ id, name: ouName(id), n }))
        .sort((a, b) => b.n - a.n)
}

function MapView({ list, S }) {
    const mapEl = useRef(null)
    const mapRef = useRef(null)
    const [status, setStatus] = useState('loading')
    const [regions, setRegions] = useState([])

    useEffect(() => {
        let cancelled = false
        let map
        ;(async () => {
            try {
                const L = await ensureLeaflet()
                const geo = await loadGeo()
                if (cancelled || !mapEl.current) {
                    return
                }
                if (!geo.size) {
                    setRegions(regionalFallback(list))
                    setStatus('no-geo')
                    return
                }
                setStatus('ready')
                if (mapRef.current) {
                    mapRef.current.remove()
                    mapRef.current = null
                }
                map = L.map(mapEl.current, { scrollWheelZoom: false })
                mapRef.current = map
                map.on('click', () => map.scrollWheelZoom.enable())
                map.on('mouseout', () => map.scrollWheelZoom.disable())
                // G-08: the declared, configurable tile server; no tiles when the URL is empty.
                const tiles = mapTiles()
                if (tiles.url) {
                    L.tileLayer(tiles.url, {
                        maxZoom: 18,
                        // Plain text only: the setting is escaped before Leaflet renders it as HTML.
                        attribution: escapeAttribution(tiles.attribution),
                    }).addTo(map)
                }

                const bounds = []
                const layers = []
                for (const o of geo.values()) {
                    if (o.level === 2 && o.geometry?.type !== 'Point') {
                        const layer = L.geoJSON(o.geometry, {
                            style: {
                                color: '#475569',
                                weight: 1,
                                fillOpacity: 0.03,
                            },
                        })
                        layers.push(layer)
                        bounds.push(layer.getBounds())
                    }
                }

                const groups = new Map()
                for (const s of list) {
                    let ou = s.orgUnit
                    let g = geo.get(ou)
                    while (!g && S.ous.get(ou)?.parent) {
                        ou = S.ous.get(ou).parent.id
                        g = geo.get(ou)
                    }
                    const c = g && centroid(g.geometry)
                    if (!c) {
                        continue
                    }
                    const k = c.join(',')
                    if (!groups.has(k)) {
                        groups.set(k, { c, items: [] })
                    }
                    groups.get(k).items.push(s)
                }

                for (const { c, items } of groups.values()) {
                    const worst = items
                        .map((s) => s.a.stage || 'RAW')
                        .sort(
                            (a, b) =>
                                Object.keys(STAGE_COLOR).indexOf(b) -
                                Object.keys(STAGE_COLOR).indexOf(a)
                        )[0]
                    const m = L.circleMarker(c, {
                        radius: 6 + Math.min(14, items.length * 2),
                        color: '#fff',
                        weight: 1.5,
                        fillColor: STAGE_COLOR[worst] || '#6b7280',
                        fillOpacity: 0.85,
                    })
                    layers.push(m)
                    m.bindPopup(buildMapPopup(items))
                    m.bindTooltip(buildMapTooltip(items))
                    bounds.push(L.latLngBounds([c, c]))
                }

                if (bounds.length) {
                    const b = L.latLngBounds([])
                    bounds.forEach((x) => b.extend(x))
                    map.fitBounds(b, { padding: [20, 20] })
                } else {
                    map.setView([11.8, 42.6], 7)
                }
                layers.forEach((l) => l.addTo(map))
                // Height comes from CSS modules; invalidate after layout.
                setTimeout(() => {
                    if (!cancelled && mapRef.current) {
                        mapRef.current.invalidateSize()
                    }
                }, 80)
                setTimeout(() => {
                    if (!cancelled && mapRef.current) {
                        mapRef.current.invalidateSize()
                    }
                }, 300)
            } catch (e) {
                console.error(e)
                if (!cancelled) {
                    setRegions(regionalFallback(list))
                    setStatus('error')
                }
            }
        })()
        return () => {
            cancelled = true
            if (mapRef.current) {
                mapRef.current.remove()
                mapRef.current = null
            }
        }
    }, [list, S])

    if (status === 'no-geo' || status === 'error') {
        return (
            <div>
                <NoticeBox title={i18n.t('Map')}>
                    {i18n.t(
                        'Map needs organisation unit geometry. Showing signals by region instead.'
                    )}
                </NoticeBox>
                <DataTable>
                    <DataTableHead>
                        <DataTableRow>
                            <DataTableColumnHeader>
                                {i18n.t('Region')}
                            </DataTableColumnHeader>
                            <DataTableColumnHeader>
                                {i18n.t('Signals')}
                            </DataTableColumnHeader>
                        </DataTableRow>
                    </DataTableHead>
                    <DataTableBody>
                        {regions.map((r) => (
                            <DataTableRow key={r.id}>
                                <DataTableCell>{r.name}</DataTableCell>
                                <DataTableCell>{r.n}</DataTableCell>
                            </DataTableRow>
                        ))}
                    </DataTableBody>
                </DataTable>
            </div>
        )
    }

    return (
        <div className={classes.mapWrap}>
            <div
                ref={mapEl}
                className={`${classes.mapCanvas} map`}
                role="application"
                aria-label={i18n.t('Map')}
            />
            <aside className={`${classes.mapLegend} legend`}>
                <p className={classes.mapLegendTitle}>{i18n.t('Stage')}</p>
                {Object.keys(STAGE_COLOR).map((k) => (
                    <span key={k} className={classes.mapLegendItem}>
                        <i
                            style={{ background: STAGE_COLOR[k] }}
                            aria-hidden="true"
                        />
                        {optLabel('stage', k)}
                    </span>
                ))}
            </aside>
        </div>
    )
}

function BoardView({ list }) {
    const closedCount = list.filter(
        (s) => !BOARD_COLS.includes(s.a.stage || 'RAW')
    ).length
    return (
        <div className={classes.viewPanel}>
            <div className={classes.board}>
                {BOARD_COLS.map((c) => {
                    const items = boardSort(
                        list.filter((s) => (s.a.stage || 'RAW') === c)
                    )
                    return (
                        <div key={c} className={classes.boardCol}>
                            <div className={classes.boardColHead}>
                                <span className={classes.boardColLabel}>
                                    {optLabel('stage', c)}
                                </span>
                                <span className={classes.count}>
                                    {items.length}
                                </span>
                            </div>
                            {items.slice(0, 60).map((s) => {
                                const riskCls =
                                    BOARD_TILE_RISK[s.a?.risk] ||
                                    BOARD_TILE_STAGE[c] ||
                                    ''
                                return (
                                    <Link
                                        key={s.id}
                                        to={`/signal/${s.id}`}
                                        className={`${classes.boardTile} ${riskCls}`}
                                    >
                                        <div className={classes.key}>
                                            {s.a.key}
                                        </div>
                                        {s.a.title ? (
                                            <div
                                                className={classes.tileTitle}
                                                title={s.a.title}
                                            >
                                                {s.a.title}
                                            </div>
                                        ) : null}
                                        <TestDataMark record={s} />
                                        <div className={classes.sub}>
                                            {optLabel('hazard', s.a.hazard)}
                                            {s.orgUnit
                                                ? ` · ${ouName(s.orgUnit)}`
                                                : ''}
                                        </div>
                                        <div className={classes.tileFoot}>
                                            <RiskTag risk={s.a.risk} />
                                            <SlaBadge sig={s} />
                                        </div>
                                    </Link>
                                )
                            })}
                            {items.length > 60 ? (
                                <div className={classes.sub}>
                                    +{items.length - 60}
                                </div>
                            ) : null}
                        </div>
                    )
                })}
            </div>
            {closedCount ? (
                <p className={classes.sub}>
                    {closedCount}{' '}
                    {optLabel('stage', 'CLOSED').toLowerCase()} /{' '}
                    {optLabel('stage', 'DISCARDED').toLowerCase()} /{' '}
                    {optLabel('stage', 'DUPLICATE').toLowerCase()}
                </p>
            ) : null}
        </div>
    )
}

/** Label text for screen readers only (checkboxes in the table have no visible label). */
const VISUALLY_HIDDEN = { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }

/**
 * One queue component for every stage list (spec L-04): search, filters with removable chips, sort, paging,
 * List / Board / Map, SLA badges and CSV. Each page passes its stage scope; Overdue, Assigned to me,
 * Unassigned, Possible duplicates and Recently closed are cross-stage views reachable from every list,
 * so their counts are the same everywhere.
 */
export function SignalQueue({
    title,
    intro,
    scope,
    scopeLabel,
    csvPrefix = 'signals',
    openTab = '',
    extraColumns = [],
    extraFilter = null,
    headerActions = null,
    onRefresh = null,
    serverList = '',
    children = null,
    footer = null,
    emptyText,
}) {
    const { S, version, refreshSignals, signalsLoaded, ensureSignals, can } = useApp()
    const toast = useToast()
    const navigate = useNavigate()
    const [searchParams, setSearchParams] = useSearchParams()
    const [queue, setQueue] = useState(SCOPE_QUEUE)
    const [highlight, setHighlight] = useState('')
    const [view, setView] = useState('list')
    const [filters, setFilters] = useState({ ...EMPTY_FILTERS })
    const [more, setMore] = useState(false)
    const [sort, setSort] = useState('received')
    const [dir, setDir] = useState(-1)
    const [page, setPage] = useState(1)
    // B-01a: bulk selection (kept across pages, cleared when the queue, filters or view change).
    const [selected, setSelected] = useState(() => new Map())
    const [bulkAssign, setBulkAssign] = useState(false)
    const bulkWrote = useRef(false)
    const [busy, setBusy] = useState(false)
    const searchTimer = useRef(null)

    useEffect(() => {
        const origin = searchParams.get('origin')
        const queueParam = searchParams.get('queue')
        const created = searchParams.get('created')
        if (created) {
            setHighlight(created)
            setQueue(SCOPE_QUEUE)
            setView('list')
            setFilters({ ...EMPTY_FILTERS })
            setPage(1)
        }
        let touched = false
        if (origin && OPTION_CODES.origin.includes(origin)) {
            setFilters((f) => ({ ...f, origin }))
            setQueue(SCOPE_QUEUE)
            setMore(true)
            touched = true
        }
        if (queueParam && Object.prototype.hasOwnProperty.call(QUEUE_LABELS, queueParam)) {
            setQueue(queueParam)
            touched = true
        }
        if (touched) {
            setPage(1)
            setSearchParams({}, { replace: true })
        }
    }, [searchParams, setSearchParams])

    const chainSignals = useMemo(
        () => (S.signals || []).filter(scope),
        [version, S.signals, scope]
    )

    const counts = useMemo(
        () => queueCountsFor(S.signals || [], chainSignals),
        [S.signals, chainSignals, version]
    )

    const filtered = useMemo(
        () =>
            filterQueue(S.signals || [], chainSignals, { queue, f: filters }).filter(
                (s) => !extraFilter || extraFilter.test(s)
            ),
        [S.signals, chainSignals, queue, filters, extraFilter]
    )

    const sorted = useMemo(
        () => sortSignals(filtered, sort, dir),
        [filtered, sort, dir]
    )

    // G-13: the list view of the page's own scope is paged on the server once the list field is filled.
    // Other views, cross-stage queues, browser-only filters and any server error use the loaded list.
    // Signals edited outside the app (Capture, an older connector or app) or missed by the fill would silently
    // drop out of a server list, so page on the server only while every loaded signal's list field is current.
    const listsInSync = useMemo(
        () =>
            !!serverList &&
            // A failed background load leaves nothing to compare with, so the server page stays.
            (!isPartialData() || (S.signalsPagination?.reason === 'REQUEST_FAILED' && !(S.signals || []).length)) &&
            // Before the full set is loaded (server mode boot) the check cannot run; it runs when the set arrives.
            (!signalsLoaded || listFieldChanges(S.signals).length === 0),
        [serverList, S.signals, version, signalsLoaded]
    )
    const wantServer =
        !!serverList &&
        serverListsReady() &&
        listsInSync &&
        view === 'list' &&
        queue === SCOPE_QUEUE &&
        !(extraFilter && extraFilter.active)
    const serverQuery = useMemo(
        () =>
            wantServer
                ? { list: serverList, filters, sort, dir, page, pageSize: PAGE_SIZE }
                : null,
        [wantServer, serverList, filters, sort, dir, page]
    )
    const [server, setServer] = useState(null)
    useEffect(() => {
        if (!serverQuery) {
            setServer(null)
            return undefined
        }
        let stale = false
        setServer((s) => (s ? { ...s, loading: true } : { loading: true }))
        querySignalPage(serverQuery)
            .then((res) => {
                if (!stale) {setServer(res ? { ...res, loading: false } : null)}
            })
            .catch((e) => {
                if (!stale) {
                    console.warn('server list page failed, using loaded list', e)
                    setServer(null)
                }
            })
        return () => {
            stale = true
        }
    }, [serverQuery, version])
    const onServer = !!(server && server.rows)
    useEffect(() => {
        setSelected(new Map())
    }, [queue, filters, view])

    // G-13: in server mode boot does not load every signal. The first page comes from the server; the full set
    // (cross-stage queue counts, board, map, browser-only filters, CSV) loads in the background, or at once
    // when this view cannot be answered by the server.
    useEffect(() => {
        if (signalsLoaded) {return}
        if (!serverQuery || (server && !server.loading)) {
            ensureSignals().catch((e) => console.warn('ensureSignals', e))
        }
    }, [signalsLoaded, serverQuery, server, ensureSignals])
    const loadingAll = !signalsLoaded && !onServer

    const total = onServer ? server.total : sorted.length
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
    const pageSafe = Math.min(page, pages)
    const rows = onServer
        ? server.rows
        : sorted.slice((pageSafe - 1) * PAGE_SIZE, pageSafe * PAGE_SIZE)

    const regions = useMemo(
        () =>
            [...S.ous.values()]
                .filter((o) => o.level === 2)
                .map((o) => ({ value: o.id, label: o.displayName }))
                .sort((a, b) => a.label.localeCompare(b.label)),
        [version, S.ous]
    )

    const setFilter = useCallback((key, value) => {
        setFilters((f) => ({ ...f, [key]: value || '' }))
        setPage(1)
    }, [])

    const onSearch = (value) => {
        clearTimeout(searchTimer.current)
        searchTimer.current = setTimeout(() => setFilter('q', value), 300)
    }

    const onSort = ({ name }) => {
        if (sort === name) {
            setDir((d) => d * -1)
        } else {
            setSort(name)
            setDir(name === 'received' ? -1 : 1)
        }
    }

    const sortDir = (name) => {
        if (sort !== name) {
            return 'default'
        }
        return dir > 0 ? 'asc' : 'desc'
    }

    const activeChips = Object.entries(filters).filter(([, v]) => v)
    const countLabel = (q) =>
        q === SCOPE_QUEUE && onServer && !activeChips.length
            ? server.total
            : signalsLoaded
              ? counts[q] ?? 0
              : '…'

    const refresh = async () => {
        setBusy(true)
        try {
            await refreshSignals()
            await onRefresh?.()
            toast(i18n.t('Data refreshed.'), { success: true })
        } catch (e) {
            toast(e?.message || String(e), { critical: true })
        } finally {
            setBusy(false)
        }
    }

    const exportCsv = (list = sorted) => {
        const head = [
            i18n.t('Key'),
            i18n.t('Title'),
            i18n.t('Hazard group'),
            i18n.t('Hazard'),
            i18n.t('Region'),
            i18n.t('Location'),
            i18n.t('Stage'),
            i18n.t('Risk'),
            i18n.t('Decision'),
            i18n.t('Owner'),
            i18n.t('Detection method'),
            i18n.t('Source'),
            i18n.t('Received'),
            i18n.t('Date of onset'),
            i18n.t('Detected'),
            i18n.t('Notified'),
            i18n.t('Verified at'),
            i18n.t('Early response completed'),
            i18n.t('Closed'),
            i18n.t('Cases'),
            i18n.t('Deaths'),
        ]
        const body = list.map((s) => [
            s.a.key,
            s.a.title,
            optLabel('hazardGroup', s.a.hazardGroup),
            optLabel('hazard', s.a.hazard),
            ouName(ouAncestor(s.orgUnit, 2)),
            ouName(s.orgUnit),
            optLabel('stage', s.a.stage),
            optLabel('risk', s.a.risk),
            optLabel('decision', s.a.decision),
            s.a.owner,
            optLabel('method', s.a.method),
            optLabel('source', s.a.source),
            s.enrolledAt,
            s.a.onset,
            s.a.detectedAt,
            s.a.notifiedAt,
            s.a.verifiedAt,
            s.a.responseDoneAt,
            s.a.closedAt,
            s.a.cases,
            s.a.deaths,
        ])
        const filt = Object.entries(filters)
            .filter(([, v]) => v)
            .map(([k, v]) => `${k}=${v}`)
            .join('; ')
        const meta = `# ${i18n.t('Signal management')} – ${title} – ${queueLabel(queue, scopeLabel || title)} – ${new Date().toISOString()} – ${i18n.t('Filters: {{f}}', { f: filt || i18n.t('None') })}`
        downloadCsvText(
            `${csvPrefix}-${new Date().toISOString().slice(0, 10)}.csv`,
            `${meta}\n${rowsToCsv([head, ...body])}`
        )
    }

    const selectOpts = (set) =>
        optionItems(set).map(({ value, label }) => (
            <SingleSelectOption key={value} value={value} label={label} />
        ))

    return (
        <>
            <PageHeader title={title}>
                <SegmentedControl
                    ariaLabel={i18n.t('View')}
                    selected={view}
                    options={[
                        { label: i18n.t('List'), value: 'list' },
                        { label: i18n.t('Board'), value: 'board' },
                        { label: i18n.t('Map'), value: 'map' },
                    ]}
                    onChange={({ value }) => setView(value)}
                />
                <ButtonStrip>
                    {headerActions}
                    <Button secondary onClick={refresh} loading={busy}>
                        {i18n.t('Refresh')}
                    </Button>
                    <Button secondary disabled={!signalsLoaded} onClick={() => exportCsv()}>
                        {i18n.t('Export CSV')}
                    </Button>
                </ButtonStrip>
            </PageHeader>
            {intro ? <p className={classes.sub}>{intro}</p> : null}
            {highlight && chainSignals.some((s) => s.id === highlight) ? (
                <NoticeBox title={title}>
                    {i18n.t('The saved record is highlighted in this list.')}{' '}
                    <Link to={`/signal/${highlight}${openTab ? `?tab=${openTab}` : ''}`}>
                        {i18n.t('Open record')}
                    </Link>
                </NoticeBox>
            ) : null}
            {children}
            <div className={classes.queueStrip} role="tablist" aria-label={i18n.t('Queues')}>
                {[SCOPE_QUEUE, ...CROSS_QUEUES].map((q) => (
                    <Chip
                        key={q}
                        dense
                        selected={queue === q}
                        onClick={() => {
                            setQueue(q)
                            setPage(1)
                        }}
                    >
                        {queueLabel(q, scopeLabel || title)} (
                        {countLabel(q)})
                    </Chip>
                ))}
            </div>
            {filtered.some((s) => isTestSurveillanceRecord(s)) ? (
                <NoticeBox warning title={i18n.t('Test data')}>
                    {i18n.t(
                        'Some titles are marked [DUMMY / NOT REAL]. Those rows are test data, not live surveillance. The records were not deleted.'
                    )}
                </NoticeBox>
            ) : null}

            {/* MoH-style: simple filter row first, then quiet queue strip */}
            <div className={classes.filtersCard}>
                <div className={classes.filterRow}>
                    <InputField
                        dense
                        placeholder={`${i18n.t('Search')}…`}
                        aria-label={i18n.t('Search')}
                        onChange={({ value }) => onSearch(value)}
                    />
                    <SingleSelectField
                        dense
                        clearable
                        selected={filters.stage}
                        placeholder={i18n.t('Stage')}
                        onChange={({ selected }) =>
                            setFilter('stage', selected)
                        }
                    >
                        {selectOpts('stage')}
                    </SingleSelectField>
                    <SingleSelectField
                        dense
                        clearable
                        selected={filters.risk}
                        placeholder={i18n.t('Risk')}
                        onChange={({ selected }) =>
                            setFilter('risk', selected)
                        }
                    >
                        {selectOpts('risk')}
                    </SingleSelectField>
                    <InputField
                        dense
                        type="date"
                        label={i18n.t('From')}
                        value={filters.from}
                        onChange={({ value }) => setFilter('from', value)}
                    />
                    <InputField
                        dense
                        type="date"
                        label={i18n.t('To')}
                        value={filters.to}
                        onChange={({ value }) => setFilter('to', value)}
                    />
                    {extraFilter ? extraFilter.element : null}
                    <div className={classes.filterActions}>
                        <Button
                            secondary
                            small
                            onClick={() => setMore((m) => !m)}
                        >
                            {more ? '− ' : '+ '}
                            {i18n.t('More filters')}
                        </Button>
                        <Button
                            secondary
                            small
                            onClick={() => {
                                setFilters({ ...EMPTY_FILTERS })
                                setPage(1)
                            }}
                        >
                            {i18n.t('Clear')}
                        </Button>
                    </div>
                </div>
                {more ? (
                    <div className={classes.filterRow}>
                        <SingleSelectField
                            dense
                            clearable
                            selected={filters.hazardGroup}
                            placeholder={i18n.t('Hazard group')}
                            onChange={({ selected }) =>
                                setFilter('hazardGroup', selected)
                            }
                        >
                            {selectOpts('hazardGroup')}
                        </SingleSelectField>
                        <SingleSelectField
                            dense
                            clearable
                            selected={filters.region}
                            placeholder={i18n.t('Region')}
                            onChange={({ selected }) =>
                                setFilter('region', selected)
                            }
                        >
                            {selectOptions(regions)}
                        </SingleSelectField>
                        <SingleSelectField
                            dense
                            clearable
                            selected={filters.hazard}
                            placeholder={i18n.t('Hazard')}
                            onChange={({ selected }) =>
                                setFilter('hazard', selected)
                            }
                        >
                            {selectOpts('hazard')}
                        </SingleSelectField>
                        <SingleSelectField
                            dense
                            clearable
                            selected={filters.sector}
                            placeholder={i18n.t('Sector')}
                            onChange={({ selected }) =>
                                setFilter('sector', selected)
                            }
                        >
                            {selectOpts('sector')}
                        </SingleSelectField>
                        <SingleSelectField
                            dense
                            clearable
                            selected={filters.method}
                            placeholder={i18n.t('Detection method')}
                            onChange={({ selected }) =>
                                setFilter('method', selected)
                            }
                        >
                            {selectOpts('method')}
                        </SingleSelectField>
                        <SingleSelectField
                            dense
                            clearable
                            selected={filters.source}
                            placeholder={i18n.t('Source')}
                            onChange={({ selected }) =>
                                setFilter('source', selected)
                            }
                        >
                            {selectOpts('source')}
                        </SingleSelectField>
                        <SingleSelectField
                            dense
                            clearable
                            selected={filters.origin}
                            placeholder={i18n.t('Origin system')}
                            onChange={({ selected }) =>
                                setFilter('origin', selected)
                            }
                        >
                            {selectOpts('origin')}
                        </SingleSelectField>
                    </div>
                ) : null}
                <div className={classes.filterMeta}>
                    {activeChips.length ? (
                        <>
                            <span className={classes.sub}>
                                {i18n.t('Filters')}:
                            </span>
                            {activeChips.map(([k, v]) => {
                                let label = v
                                if (k === 'region') {
                                    label = ouName(v)
                                } else if (
                                    [
                                        'stage',
                                        'hazardGroup',
                                        'hazard',
                                        'sector',
                                        'risk',
                                        'method',
                                        'source',
                                        'origin',
                                    ].includes(k)
                                ) {
                                    label = optLabel(
                                        k === 'sector' ? 'sector' : k,
                                        v
                                    )
                                } else if (k === 'q') {
                                    label = v
                                }
                                const chipLabel =
                                    k === 'q'
                                        ? i18n.t('Search')
                                        : k === 'region'
                                          ? i18n.t('Region')
                                          : k === 'hazardGroup'
                                            ? i18n.t('Hazard group')
                                            : k === 'method'
                                              ? i18n.t('Detection method')
                                              : k === 'origin'
                                                ? i18n.t('Origin system')
                                                : k === 'from'
                                                  ? i18n.t('From')
                                                  : k === 'to'
                                                    ? i18n.t('To')
                                                    : i18n.t(
                                                          k.charAt(0).toUpperCase() +
                                                              k.slice(1)
                                                      )
                                return (
                                    <Chip
                                        key={k}
                                        dense
                                        onRemove={() => setFilter(k, '')}
                                    >
                                        {chipLabel}: {label}
                                    </Chip>
                                )
                            })}
                            <Button
                                tertiary
                                small
                                onClick={() => {
                                    setFilters({ ...EMPTY_FILTERS })
                                    setPage(1)
                                }}
                            >
                                {i18n.t('Clear filters')}
                            </Button>
                        </>
                    ) : null}
                    <span className={`${classes.sub} ${classes.push}`}>
                        {i18n.t('Showing {{n}} of {{total}}', {
                            n: onServer ? rows.length : sorted.length,
                            total: onServer ? server.total : chainSignals.length,
                        })}
                    </span>
                </div>
            </div>

            {view === 'list' && loadingAll ? (
                <NoticeBox title={title}>{i18n.t('Loading signals…')}</NoticeBox>
            ) : view === 'list' ? (
                !rows.length ? (
                    <NoticeBox title={title}>
                        {emptyText || i18n.t('No signals match these filters.')}
                    </NoticeBox>
                ) : (
                    <div className={classes.listPanel}>
                        {selected.size ? (
                            <div
                                role="region"
                                aria-label={i18n.t('Selected signals')}
                                style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}
                            >
                                <strong>{i18n.t('{{n}} selected', { n: selected.size })}</strong>
                                {can('assign') ? (
                                    <Button
                                        small
                                        onClick={() => {
                                            const n = [...selected.values()].filter((s) => isOpen(s) && can('assign')).length
                                            if (!n) {
                                                toast(
                                                    i18n.t('None of the selected signals can be reassigned: they are closed or you may not reassign them.'),
                                                    { warning: true }
                                                )
                                                return
                                            }
                                            setBulkAssign(true)
                                        }}
                                    >
                                        {i18n.t('Reassign…')}
                                    </Button>
                                ) : null}
                                <Button
                                    small
                                    secondary
                                    disabled={!signalsLoaded}
                                    onClick={() => exportCsv([...selected.values()])}
                                >
                                    {i18n.t('Export selection')}
                                </Button>
                                <Button small secondary onClick={() => setSelected(new Map())}>
                                    {i18n.t('Clear selection')}
                                </Button>
                            </div>
                        ) : null}
                        <DataTable>
                            <DataTableHead>
                                <DataTableRow>
                                    <DataTableColumnHeader>
                                        <Checkbox
                                            dense
                                            label={<span style={VISUALLY_HIDDEN}>{i18n.t('Select all on this page')}</span>}
                                            checked={rows.length > 0 && rows.every((r) => selected.has(r.id))}
                                            onChange={({ checked }) =>
                                                setSelected((m) => {
                                                    const next = new Map(m)
                                                    let capped = false
                                                    for (const r of rows) {
                                                        if (!checked) {
                                                            next.delete(r.id)
                                                        } else if (next.size < BULK_LIMIT) {
                                                            next.set(r.id, r)
                                                        } else if (!next.has(r.id)) {
                                                            capped = true
                                                        }
                                                    }
                                                    if (capped) {
                                                        setTimeout(() => toast(i18n.t('You can select at most {{n}} signals; the rest of this page was not selected.', { n: BULK_LIMIT }), { warning: true }), 0)
                                                    }
                                                    return next
                                                })
                                            }
                                        />
                                    </DataTableColumnHeader>
                                    {[
                                        ['key', i18n.t('Key')],
                                        ['hazard', i18n.t('Hazard')],
                                        ['location', i18n.t('Location')],
                                        ['stage', i18n.t('Stage')],
                                        ['risk', i18n.t('Risk')],
                                        ['owner', i18n.t('Owner')],
                                        ['received', i18n.t('Received')],
                                        ['sla', i18n.t('SLA')],
                                    ].map(([name, label]) => (
                                        <DataTableColumnHeader
                                            key={name}
                                            name={name}
                                            sortDirection={sortDir(name)}
                                            onSortIconClick={onSort}
                                        >
                                            {label}
                                        </DataTableColumnHeader>
                                    ))}
                                    {extraColumns.map((c) => (
                                        <DataTableColumnHeader key={c.name}>
                                            {c.label}
                                        </DataTableColumnHeader>
                                    ))}
                                </DataTableRow>
                            </DataTableHead>
                            <DataTableBody>
                                {rows.map((s) => {
                                    const go = () =>
                                        navigate(`/signal/${s.id}${openTab ? `?tab=${openTab}` : ''}`)
                                    return (
                                        <DataTableRow
                                            key={s.id}
                                            className={
                                                s.id === highlight
                                                    ? classes.createdRow
                                                    : undefined
                                            }
                                        >
                                            <DataTableCell>
                                                <Checkbox
                                                    dense
                                                    label={<span style={VISUALLY_HIDDEN}>{i18n.t('Select {{key}}', { key: s.a.key || s.id })}</span>}
                                                    checked={selected.has(s.id)}
                                                    disabled={!selected.has(s.id) && selected.size >= BULK_LIMIT}
                                                    onChange={({ checked }) =>
                                                        setSelected((m) => {
                                                            const next = new Map(m)
                                                            if (checked) {
                                                                next.set(s.id, s)
                                                            } else {
                                                                next.delete(s.id)
                                                            }
                                                            return next
                                                        })
                                                    }
                                                />
                                            </DataTableCell>
                                            <DataTableCell onClick={go}>
                                                <Link
                                                    to={`/signal/${s.id}`}
                                                    className={classes.keyLink}
                                                    onClick={(e) =>
                                                        e.stopPropagation()
                                                    }
                                                >
                                                    {s.a.key || s.id}
                                                </Link>
                                                {s.a.title ? (
                                                    <div
                                                        className={classes.sub}
                                                    >
                                                        {s.a.title}
                                                    </div>
                                                ) : null}
                                                <TestDataMark record={s} />
                                                {s.possibleDup ||
                                                s.a?.historical === 'true' ? (
                                                    <div
                                                        className={
                                                            classes.keyTags
                                                        }
                                                    >
                                                        {s.possibleDup ? (
                                                            <span className="badge b-warn">
                                                                {i18n.t(
                                                                    'Possible duplicate'
                                                                )}
                                                            </span>
                                                        ) : null}
                                                        {s.a?.historical ===
                                                        'true' ? (
                                                            <span className="badge b-muted">
                                                                {i18n.t(
                                                                    'Historical'
                                                                )}
                                                            </span>
                                                        ) : null}
                                                    </div>
                                                ) : null}
                                            </DataTableCell>
                                            <DataTableCell onClick={go}>
                                                {optLabel(
                                                    'hazard',
                                                    s.a.hazard
                                                )}
                                                <div className={classes.sub}>
                                                    {optLabel(
                                                        'hazardGroup',
                                                        s.a.hazardGroup
                                                    )}
                                                </div>
                                            </DataTableCell>
                                            <DataTableCell onClick={go}>
                                                {ouName(s.orgUnit)}
                                                <div className={classes.sub}>
                                                    {ouName(
                                                        ouAncestor(
                                                            s.orgUnit,
                                                            2
                                                        )
                                                    )}
                                                </div>
                                            </DataTableCell>
                                            <DataTableCell onClick={go}>
                                                <StageTag stage={s.a.stage} />
                                            </DataTableCell>
                                            <DataTableCell onClick={go}>
                                                <RiskTag risk={s.a.risk} />
                                            </DataTableCell>
                                            <DataTableCell onClick={go}>
                                                {s.a.owner || (
                                                    <span
                                                        className={classes.sub}
                                                    >
                                                        —
                                                    </span>
                                                )}
                                            </DataTableCell>
                                            <DataTableCell onClick={go}>
                                                {fmtDateTime(s.enrolledAt)}
                                            </DataTableCell>
                                            <DataTableCell onClick={go}>
                                                <SlaBadge sig={s} />
                                            </DataTableCell>
                                            {extraColumns.map((c) => (
                                                <DataTableCell key={c.name}>
                                                    {c.render(s)}
                                                </DataTableCell>
                                            ))}
                                        </DataTableRow>
                                    )
                                })}
                            </DataTableBody>
                        </DataTable>
                        {pages > 1 ? (
                            <div className={classes.pager}>
                                <Pagination
                                    page={pageSafe}
                                    pageSize={PAGE_SIZE}
                                    pageCount={pages}
                                    total={total}
                                    hidePageSizeSelect
                                    onPageChange={setPage}
                                />
                            </div>
                        ) : null}
                    </div>
                )
            ) : null}

            {bulkAssign
                ? (() => {
                      const all = [...selected.values()]
                      const eligible = all.filter((s) => isOpen(s) && can('assign'))
                      return (
                          <BulkAssignForm
                              signals={eligible}
                              skipped={all.length - eligible.length}
                              toast={toast}
                              onClose={() => {
                                  setBulkAssign(false)
                                  if (bulkWrote.current) {
                                      bulkWrote.current = false
                                      refresh()
                                  }
                              }}
                              onWritten={(ids) => {
                                  bulkWrote.current = true
                                  setSelected((m) => {
                                      const next = new Map(m)
                                      ids.forEach((id) => next.delete(id))
                                      return next
                                  })
                              }}
                              onDone={() => {
                                  setSelected(new Map())
                                  refresh()
                              }}
                          />
                      )
                  })()
                : null}

            {view === 'board' ? <BoardView list={sorted} /> : null}
            {view === 'map' ? <MapView list={sorted} S={S} /> : null}
            {footer}
        </>
    )
}
