import i18n from '@dhis2/d2-i18n'
import { ChartHost } from '../../app/shared.jsx'
import {
    COLORS,
    lines,
    sparkline,
    vbars,
} from '../../domain/charts.js'
import { downloadCsv } from '../../domain/exportGuard.js'
import { optLabel } from '../../domain/options.js'
import {
    CELL_CLASS,
    ERAS,
    compute717,
    dayOf,
    daysBetween,
    eraLabel,
    kpis,
    periodKey,
    themeOf,
    categoryLabel,
} from '../../domain/s717.js'
import { isOpen, ouName } from '../../domain/store.js'
import { fmtDate } from '../../domain/time.js'
import { ouAncestor } from './perfScope.js'
import { IncidentCell, Section } from './shared.jsx'

function cellTxt(st, days) {
    if (st === 'na') {
        return 'N/A'
    }
    if (st === 'notdone') {
        return i18n.t('notDone')
    }
    if (st === 'invalid') {
        return `⚠ ${days}`
    }
    if (days === null || days === undefined) {
        return '—'
    }
    return String(days)
}

function cellClass(status) {
    return `cell ${CELL_CLASS[status] || ''}`
}

function StatCard({ label, x, color }) {
    return (
        <div className="stat-card" style={{ background: color }}>
            <div className="stat-l">{label}</div>
            <div className="stat-v">
                {String(x.met)}
                <small>
                    {' '}
                    / {x.n}
                </small>
            </div>
        </div>
    )
}

function EventGrid({ rows, limit = 200 }) {
    return (
        <table className="table compact grid717">
            <thead>
                <tr>
                    <th>#</th>
                    <th>{i18n.t('incident')}</th>
                    <th>{i18n.t('createdOn')}</th>
                    <th>{i18n.t('detect7')}</th>
                    <th>{i18n.t('notify1')}</th>
                    {ERAS.map((e) => (
                        <th key={e.n} title={eraLabel(e.n)}>
                            ERA{e.n}
                        </th>
                    ))}
                    <th>{i18n.t('respond7')}</th>
                </tr>
            </thead>
            <tbody>
                {rows.slice(0, limit).map((r, i) => {
                    const detSt =
                        r.k.detection_.status === 'na'
                            ? 'notdone'
                            : r.k.detection_.status
                    const notSt =
                        r.k.notification_.status === 'na'
                            ? 'notdone'
                            : r.k.notification_.status
                    const resSt =
                        r.k.response_.status === 'pending'
                            ? 'notdone'
                            : r.k.response_.status
                    return (
                        <tr key={r.sig.id}>
                            <td>{i + 1}</td>
                            <td>
                                <IncidentCell sig={r.sig} />
                            </td>
                            <td>{fmtDate(r.sig.enrolledAt)}</td>
                            <td className={cellClass(detSt)}>
                                {cellTxt(detSt, r.k.detection_.days)}
                            </td>
                            <td className={cellClass(notSt)}>
                                {cellTxt(notSt, r.k.notification_.days)}
                            </td>
                            {r.k.eras.map((e) => (
                                <td
                                    key={e.n}
                                    className={cellClass(e.cell)}
                                    title={eraLabel(e.n)}
                                >
                                    {cellTxt(e.cell, e.days)}
                                </td>
                            ))}
                            <td className={cellClass(resSt)}>
                                {r.k.response_.days !== null
                                    ? String(r.k.response_.days)
                                    : i18n.t('notDone')}
                            </td>
                        </tr>
                    )
                })}
            </tbody>
        </table>
    )
}

function GridLegend() {
    return (
        <div className="legend">
            {[
                ['c-met', i18n.t('targetMet')],
                ['c-missed', i18n.t('targetNotMet')],
                ['c-notdone', i18n.t('notDone')],
                ['c-na', i18n.t('notApplicable')],
            ].map(([c, l]) => (
                <span key={c}>
                    <i className={c} /> {l}
                </span>
            ))}
        </div>
    )
}

function KpiIndicatorTable({ rows, cas, gran, sigById }) {
    const periods = [
        ...new Set(
            rows.map((r) => periodKey(r.sig, gran)).filter(Boolean)
        ),
    ]
        .sort()
        .slice(-4)
    const byP = Object.fromEntries(
        periods.map((p) => [
            p,
            kpis(
                rows.filter((r) => periodKey(r.sig, gran) === p),
                [],
                cas.filter((c) => {
                    const s = sigById(c.trackedEntity)
                    return s && periodKey(s, gran) === p
                })
            ),
        ])
    )
    const pc = (x) => ({
        txt: x.pct === null || x.pct === undefined ? '—' : `${x.pct}%`,
        sub: `${x.met} / ${x.n}`,
        num: x.pct,
    })
    const delta =
        (key) =>
        (k) => {
            const idx = periods.findIndex((p) => byP[p] === k)
            if (idx < 1) {
                return null
            }
            const prev = byP[periods[idx - 1]][key].pct
            const cur = k[key].pct
            if (prev === null || cur === null) {
                return null
            }
            const d = cur - prev
            return {
                txt: `${d >= 0 ? '▲ +' : '▼ '}${d} pts`,
                sub: i18n.t('vsPeriod', { p: periods[idx - 1] }),
                num: d,
            }
        }
    const line = (id, label, fn, cls = '') => {
        const vals = periods.map((p) => fn(byP[p]))
        const sparkColor = cls.includes('det')
            ? COLORS.detection
            : cls.includes('not')
              ? COLORS.notification
              : cls.includes('res')
                ? COLORS.response
                : COLORS.full
        return (
            <tr key={id} className={cls}>
                <td>{id}</td>
                <td>{label}</td>
                {vals.map((v, i) => (
                    <td key={periods[i] || i} className="num">
                        {v ? (
                            <>
                                <strong>{v.txt}</strong>
                                {v.sub ? (
                                    <div className="sub">{v.sub}</div>
                                ) : null}
                            </>
                        ) : (
                            '—'
                        )}
                    </td>
                ))}
                <td>
                    <ChartHost
                        deps={[vals.map((v) => v?.num ?? '').join('|')]}
                        build={() =>
                            sparkline(
                                vals.map((v) => (v ? v.num : null)),
                                { color: sparkColor }
                            )
                        }
                    />
                </td>
            </tr>
        )
    }
    const exportCsv = () => {
        downloadCsv('7-1-7-kpis', [
            ['KPI', i18n.t('indicator'), ...periods],
            ...[
                ['1', i18n.t('kpi1'), (k) => k.withData],
                ['2', i18n.t('kpi2'), (k) => k.full.pct],
                ['2a', i18n.t('kpi2a'), (k) => k.detection.pct],
                ['2b', i18n.t('kpi2b'), (k) => k.notification.pct],
                ['2c', i18n.t('kpi2c'), (k) => k.response.pct],
                ['3', i18n.t('kpi3'), (k) => k.review.pct],
                ['4', i18n.t('kpi4'), (k) => k.corrective.pct],
            ].map(([id, l, fn]) => [
                id,
                l,
                ...periods.map((p) => {
                    const v = fn(byP[p])
                    return v === null || v === undefined ? '' : v
                }),
            ]),
        ])
    }
    return (
        <>
            <div className="table-wrap">
                <table className="table kpi-table">
                    <thead>
                        <tr>
                            <th>KPI</th>
                            <th>{i18n.t('indicator')}</th>
                            {periods.map((p) => (
                                <th key={p} className="num">
                                    {p}
                                </th>
                            ))}
                            <th>{i18n.t('trend')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {line('1', i18n.t('kpi1'), (k) => ({
                            txt: String(k.withData),
                            sub: i18n.t('ofEvents', { n: k.events }),
                            num: k.withData,
                        }))}
                        {line('2', i18n.t('kpi2'), (k) => pc(k.full), 'kpi-main')}
                        {line(
                            '2a',
                            i18n.t('kpi2a'),
                            (k) => pc(k.detection),
                            'det'
                        )}
                        {line(
                            '2b',
                            i18n.t('kpi2b'),
                            (k) => pc(k.notification),
                            'not'
                        )}
                        {line(
                            '2c',
                            i18n.t('kpi2c'),
                            (k) => pc(k.response),
                            'res'
                        )}
                        {line('3', i18n.t('kpi3'), (k) => pc(k.review))}
                        {line('4', i18n.t('kpi4'), (k) => pc(k.corrective))}
                        {line(
                            '5',
                            i18n.t('kpi5'),
                            delta('full'),
                            'kpi-main'
                        )}
                        {line(
                            '5a',
                            i18n.t('kpi5a'),
                            delta('detection'),
                            'det'
                        )}
                        {line(
                            '5b',
                            i18n.t('kpi5b'),
                            delta('notification'),
                            'not'
                        )}
                        {line(
                            '5c',
                            i18n.t('kpi5c'),
                            delta('response'),
                            'res'
                        )}
                    </tbody>
                </table>
            </div>
            <div className="btn-row">
                <button
                    type="button"
                    className="btn btn-ok"
                    onClick={exportCsv}
                >
                    ⬇ CSV
                </button>
            </div>
        </>
    )
}

function eventCols(r, recBySig) {
    const s = r.sig
    const k = r.k
    const rec = recBySig.get(s.id) || {}
    const eraCols = k.eras.flatMap((e) => [
        e.status === 'NA'
            ? 'N/A'
            : e.status === 'DONE'
              ? (e.days ?? '')
              : 'Not Done',
        e.date || (e.status === 'NA' ? 'N/A' : ''),
    ])
    return [
        s.a.key,
        optLabel('hazard', s.a.hazard),
        optLabel('hazardGroup', s.a.hazardGroup),
        isOpen(s) ? 'Open' : 'Closed',
        s.a.verifiedAt ? 'Confirmed' : 'Unverified',
        ouName(ouAncestor(s.orgUnit, 2)),
        ouName(ouAncestor(s.orgUnit, 3)),
        dayOf(s.enrolledAt),
        dayOf(s.raw && s.raw.updatedAt) || '',
        s.a.cases || '',
        rec.casesConfirmed || '',
        s.a.deaths || '',
        k.emergence || '',
        k.detection_.days ?? '',
        k.detection || '',
        k.notification_.days ?? '',
        k.notification || '',
        ...eraCols,
        k.response_.days ?? (k.notification ? 'Not Done' : ''),
        k.completion || '',
        rec.eventEndDate && k.emergence
            ? daysBetween(k.emergence, rec.eventEndDate)
            : '',
        dayOf(s.a.closedAt) || '',
        k.reviewHeld ? 'Yes' : 'No',
        k.reviewDate,
    ]
}

const EVENT_HEAD = [
    'Event ID',
    'Event type',
    'Hazard group',
    'Status',
    'Verification status',
    'Region',
    'District',
    'Created',
    'Edited',
    'Suspected',
    'Confirmed',
    'Deaths',
    'Emergence date',
    'Detect 7Days',
    'Detect date',
    'Notify 1Day',
    'Notify date',
    ...ERAS.flatMap((e) => [`ERA${e.n}`, `ERA${e.n} Date`]),
    'Respond 7Days',
    'Respond date',
    'Days to end of outbreak',
    'Close date',
    'Early action review',
    'Review date',
]

function exportEvents(rows, recBySig) {
    downloadCsv('7-1-7-events', [
        ['S/N', ...EVENT_HEAD],
        ...rows.map((r, i) => [i + 1, ...eventCols(r, recBySig)]),
    ])
}

function exportBe(sc, data, kind) {
    const rowsBySig = new Map(sc.rows.map((r) => [r.sig.id, r]))
    const list = (data.bes || []).filter(
        (b) =>
            sc.ids.has(b.trackedEntity) &&
            (b.v.beKind || 'BOTTLENECK') === kind
    )
    const sigById = (id) => sc.sigs.find((s) => s.id === id)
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
                ...EVENT_HEAD,
            ],
            ...list.map((b, i) => {
                const s = sigById(b.trackedEntity)
                const r = rowsBySig.get(b.trackedEntity) || {
                    sig: s,
                    k: compute717(
                        s,
                        (data.recBySig || new Map()).get(s?.id) || {}
                    ),
                }
                return [
                    i + 1,
                    b.v.beDescription,
                    optLabel('interval717', b.v.beInterval),
                    themeOf(b.v.beCategory),
                    categoryLabel(b.v.beCategory, kind),
                    b.v.beJee || '',
                    b.v.beTop === 'true' ? 'Yes' : '',
                    ...eventCols(r, data.recBySig || new Map()),
                ]
            }),
        ]
    )
}

function exportCa(sc, data) {
    const list = (data.cas || []).filter((c) =>
        sc.ids.has(c.trackedEntity)
    )
    const sigById = (id) => sc.sigs.find((s) => s.id === id)
    downloadCsv('7-1-7-corrective-actions', [
        [
            'S/N',
            'Event ID',
            'Incident',
            'Region',
            'District',
            'Verification Status',
            'Date of Emergence',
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
            'Last Updated',
        ],
        ...list.map((c, i) => {
            const s = sigById(c.trackedEntity) || { a: {} }
            const b =
                (data.bes || []).find(
                    (x) => x.event === c.v.caBottleneck
                ) || { v: {} }
            return [
                i + 1,
                s.a.key,
                optLabel('hazard', s.a.hazard),
                ouName(ouAncestor(s.orgUnit, 2)),
                ouName(ouAncestor(s.orgUnit, 3)),
                s.a.verifiedAt ? 'Confirmed' : 'Unverified',
                s.a.onset || '',
                dayOf(s.a.detectedAt) || '',
                s.a.stage && isOpen(s) ? 'Open' : 'Closed',
                optLabel('interval717', b.v.beInterval),
                b.v.beDescription || '',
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
                dayOf(c.updatedAt),
            ]
        }),
    ])
}

/** Full 7-1-7 performance panel. */
export default function K717Panel({ sc, gran, data }) {
    const { rows, cas, bes } = sc
    const K = kpis(rows, bes, cas)
    const trendP = [
        ...new Set(
            rows.map((r) => periodKey(r.sig, gran)).filter(Boolean)
        ),
    ].sort()
    const sigById = (id) => sc.sigs.find((s) => s.id === id)
    const withDataPct = K.events
        ? Math.round((K.withData / K.events) * 100)
        : 0

    return (
        <>
            <div className="ktiles">
                <div className="ktile dark">
                    <div>{i18n.t('totalEvents')}</div>
                    <strong>{String(K.events)}</strong>
                </div>
                <div className="ktile blue">
                    <div>{i18n.t('eventsWith717')}</div>
                    <strong>{String(K.withData)}</strong>
                    <span>
                        {' '}
                        / {K.events} ({withDataPct}%)
                    </span>
                </div>
                <div className="ktile teal">
                    <div>{i18n.t('eventsWithReview')}</div>
                    <strong>{String(K.review.met)}</strong>
                    <span>
                        {' '}
                        / {K.events} ({K.review.pct ?? 0}%)
                    </span>
                </div>
            </div>

            <Section title={i18n.t('perfSummary')}>
                <div className="stat-row">
                    <StatCard
                        label={i18n.t('detectionMet')}
                        x={K.detection}
                        color={COLORS.detection}
                    />
                    <StatCard
                        label={i18n.t('notificationMet')}
                        x={K.notification}
                        color={COLORS.notification}
                    />
                    <StatCard
                        label={i18n.t('responseMet')}
                        x={K.response}
                        color={COLORS.response}
                    />
                    <StatCard
                        label={i18n.t('allTargetsMet')}
                        x={K.full}
                        color={COLORS.full}
                    />
                </div>
                <ChartHost
                    deps={[
                        K.detection.pct,
                        K.notification.pct,
                        K.response.pct,
                        K.full.pct,
                    ]}
                    build={() =>
                        vbars(
                            [
                                {
                                    label: i18n.t('kDetection'),
                                    value: K.detection.pct,
                                    color: COLORS.detection,
                                },
                                {
                                    label: i18n.t('kNotification'),
                                    value: K.notification.pct,
                                    color: COLORS.notification,
                                },
                                {
                                    label: i18n.t('kResponse'),
                                    value: K.response.pct,
                                    color: COLORS.response,
                                },
                                {
                                    label: i18n.t('allTargets'),
                                    value: K.full.pct,
                                    color: COLORS.full,
                                },
                            ],
                            { pct: true, title: i18n.t('perfSummary') }
                        )
                    }
                />
                <p className="sub">
                    {i18n.t('mediansLine', {
                        d: K.median.detection ?? '—',
                        n: K.median.notification ?? '—',
                        r: K.median.response ?? '—',
                    })}
                </p>
            </Section>

            <Section title={i18n.t('trends717')}>
                {trendP.length ? (
                    <ChartHost
                        deps={[trendP.join('|'), gran]}
                        build={() => {
                            const seriesOf = (key, color, name) => ({
                                name,
                                color,
                                points: trendP.map((p) => ({
                                    label: p,
                                    value: kpis(
                                        rows.filter(
                                            (r) =>
                                                periodKey(r.sig, gran) ===
                                                p
                                        )
                                    )[key].pct,
                                })),
                            })
                            return lines(
                                [
                                    seriesOf(
                                        'detection',
                                        COLORS.detection,
                                        i18n.t('kDetection')
                                    ),
                                    seriesOf(
                                        'notification',
                                        COLORS.notification,
                                        i18n.t('kNotification')
                                    ),
                                    seriesOf(
                                        'response',
                                        COLORS.response,
                                        i18n.t('kResponse')
                                    ),
                                    seriesOf(
                                        'full',
                                        COLORS.full,
                                        i18n.t('allTargets')
                                    ),
                                ],
                                { pct: true, labels: trendP }
                            )
                        }}
                    />
                ) : (
                    <p className="muted">—</p>
                )}
            </Section>

            <Section title={i18n.t('kpiTitle')}>
                <KpiIndicatorTable
                    rows={rows}
                    cas={cas}
                    gran={gran}
                    sigById={sigById}
                />
            </Section>

            <Section
                title={`${i18n.t('eventTable')} (${rows.length})`}
            >
                <div className="table-wrap">
                    <EventGrid rows={rows} />
                </div>
                <GridLegend />
                <div className="btn-row">
                    <button
                        type="button"
                        className="btn btn-ok"
                        onClick={() =>
                            exportEvents(
                                rows,
                                data?.recBySig || new Map()
                            )
                        }
                    >
                        ⬇ {i18n.t('exportEvents')}
                    </button>
                    <button
                        type="button"
                        className="btn btn-ok"
                        onClick={() =>
                            exportBe(sc, data || {}, 'BOTTLENECK')
                        }
                    >
                        ⬇ {i18n.t('exportBottlenecks')}
                    </button>
                    <button
                        type="button"
                        className="btn btn-ok"
                        onClick={() =>
                            exportBe(sc, data || {}, 'ENABLER')
                        }
                    >
                        ⬇ {i18n.t('exportEnablers')}
                    </button>
                    <button
                        type="button"
                        className="btn btn-ok"
                        onClick={() => exportCa(sc, data || {})}
                    >
                        ⬇ {i18n.t('exportCorrective')}
                    </button>
                </div>
            </Section>
        </>
    )
}
