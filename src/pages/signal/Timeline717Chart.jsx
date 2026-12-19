import i18n from '@dhis2/d2-i18n'
import { useMemo, useState } from 'react'
import { dayOf, daysBetween, eraLabel } from '../../domain/s717.js'
import { fmtDate, addDays, localDateInput } from '../../domain/time.js'
import { k717 } from './helpers.js'
import classes from './Timeline717Chart.module.css'

/** Target windows — rose / amber / lavender. `ink` is label COLOR only (never the label text). */
const WIN = {
    detection: {
        fill: 'rgba(244, 163, 176, 0.45)',
        ink: '#9f1239',
        lane: 0,
        title: () => i18n.t('Detection'),
        target: (n) => i18n.t('≤ {{n}} days', { n }),
    },
    notification: {
        fill: 'rgba(251, 191, 36, 0.4)',
        ink: '#b45309',
        lane: 1,
        title: () => i18n.t('Notification'),
        target: (n) => i18n.t('≤ {{n}} day', { n }),
    },
    response: {
        fill: 'rgba(196, 181, 253, 0.42)',
        ink: '#5b21b6',
        lane: 2,
        title: () => i18n.t('Response'),
        target: (n) => i18n.t('≤ {{n}} days', { n }),
    },
}

const DOT = {
    emergence: '#0f766e',
    detection: '#be123c',
    notification: '#c2410c',
    era: '#6d28d9',
}

const MONTHS = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
]

/** Calendar axis label — e.g. "6 Dec", "3 Jan". */
export function formatAxisDate(ymd) {
    if (!ymd || !/^\d{4}-\d{2}-\d{2}/.test(ymd)) {
        return ''
    }
    const [, mm, dd] = ymd.slice(0, 10).split('-')
    const day = Number(dd)
    const mon = MONTHS[Number(mm) - 1] || mm
    return `${day} ${mon}`
}

/** Same-day ERA numbers → "ERA 1–3" or "ERA 1, 2, 4". */
export function formatEraGroup(nums) {
    const sorted = [...new Set(nums)].sort((a, b) => a - b)
    if (!sorted.length) {
        return 'ERA'
    }
    let consecutive = sorted.length > 1
    for (let i = 1; i < sorted.length; i += 1) {
        if (sorted[i] !== sorted[i - 1] + 1) {
            consecutive = false
            break
        }
    }
    if (consecutive && sorted.length > 1) {
        return `ERA ${sorted[0]}–${sorted[sorted.length - 1]}`
    }
    return `ERA ${sorted.join(', ')}`
}

/**
 * Collision-safe marker labels.
 * - Up to 3 staggered rows below the spine
 * - When still too close (< tipOnlyGap px), show tip-only (dot + leader; label via tooltip)
 */
export function layoutMarkerLabels(
    placed,
    { minGap = 88, tipOnlyGap = 36, lanes = 3 } = {}
) {
    const sorted = [...placed].sort(
        (a, b) => a.cx - b.cx || a.id.localeCompare(b.id)
    )
    const last = Array.from({ length: lanes }, () => -Infinity)
    const placedXs = []
    const out = []
    for (const m of sorted) {
        const nearest = placedXs.length
            ? Math.min(...placedXs.map((x) => Math.abs(m.cx - x)))
            : Infinity
        // Very close cluster → tooltip-only (dot + short leader; no text)
        if (nearest < tipOnlyGap) {
            placedXs.push(m.cx)
            out.push({
                ...m,
                labelMode: 'tip',
                lane: 0,
                side: 'below',
                showSub: false,
            })
            continue
        }
        let bestLane = 0
        let bestDist = -Infinity
        for (let lane = 0; lane < lanes; lane += 1) {
            const dist = m.cx - last[lane]
            if (dist > bestDist) {
                bestDist = dist
                bestLane = lane
            }
        }
        last[bestLane] = m.cx
        placedXs.push(m.cx)
        const crowded = bestDist < minGap
        out.push({
            ...m,
            labelMode: crowded ? 'short' : 'full',
            lane: bestLane,
            side: 'below',
            showSub: !crowded,
        })
    }
    return out
}

/**
 * Adaptive calendar ticks from day 0 … maxDay.
 * Returns [{ day, ymd, label, dPlus }].
 */
export function buildAxisTicks(origin, maxDay) {
    if (!origin || maxDay == null || maxDay < 0) {
        return []
    }
    let step = 2
    if (maxDay > 120) {
        step = 14
    } else if (maxDay > 60) {
        step = 7
    } else if (maxDay > 28) {
        step = 5
    } else if (maxDay > 14) {
        step = 3
    }
    const days = new Set([0, maxDay])
    for (let d = 0; d <= maxDay; d += step) {
        days.add(d)
    }
    return [...days]
        .sort((a, b) => a - b)
        .map((day) => {
            const ymd = addDays(origin, day)
            return {
                day,
                ymd,
                label: formatAxisDate(ymd),
                dPlus: `D${day}`,
            }
        })
}

/**
 * Pure layout model — Option 1 clean 7-1-7 chart (calendar-scaled).
 */
export function build717ChartModel(sig, todayYmd = localDateInput(new Date())) {
    const k = k717(sig)
    const Tdet = k.detection_?.target ?? 7
    const Tnot = k.notification_?.target ?? 1
    const Tres = k.response_?.target ?? 7

    const emergence = dayOf(k.emergence) || dayOf(sig?.a?.onset)
    const detection = dayOf(k.detection) || dayOf(sig?.a?.detectedAt)
    const notification = dayOf(k.notification) || dayOf(sig?.a?.notifiedAt)

    const origin = emergence || detection || notification || todayYmd
    const eraDates = (k.eras || [])
        .filter((e) => e.status === 'DONE' && e.date)
        .map((e) => dayOf(e.date))
        .filter(Boolean)

    const candidates = [
        origin,
        detection,
        notification,
        todayYmd,
        ...eraDates,
        emergence ? addDays(emergence, Tdet) : null,
        detection ? addDays(detection, Tnot) : null,
        notification ? addDays(notification, Tres) : null,
    ].filter(Boolean)

    let span = 0
    for (const d of candidates) {
        const n = daysBetween(origin, d)
        if (n != null && n > span) {
            span = n
        }
    }
    // Pad a little past the last event / today so the end isn't flush.
    // Floor only when the real span is short (keep early windows readable).
    const targetSpan = Tdet + Tnot + Tres
    let maxDay = Math.max(span + 2, Math.min(span + 7, targetSpan + 2))
    if (span <= 10) {
        maxDay = Math.max(maxDay, Math.min(16, targetSpan + 2))
    }
    maxDay = Math.max(maxDay, span, 7)
    // Allow multi-month signals (do not clamp to 60).
    maxDay = Math.min(maxDay, 400)
    if (maxDay % 2 === 1 && maxDay < 30) {
        maxDay += 1
    }

    const xOf = (ymd) => {
        if (!ymd) {
            return null
        }
        const n = daysBetween(origin, ymd)
        if (n == null) {
            return null
        }
        if (n < 0) {
            return 0
        }
        return Math.min(n, maxDay)
    }

    const windows = []
    const detSpec = WIN.detection
    windows.push({
        id: 'detection',
        title: detSpec.title(),
        target: detSpec.target(Tdet),
        caption: `${detSpec.title()} · ${detSpec.target(Tdet)}`,
        start: 0,
        end: Math.min(Tdet, maxDay),
        fill: detSpec.fill,
        ink: detSpec.ink,
        lane: detSpec.lane,
    })
    if (detection != null && xOf(detection) != null) {
        const s = xOf(detection)
        const spec = WIN.notification
        windows.push({
            id: 'notification',
            title: spec.title(),
            target: spec.target(Math.max(Tnot, 1)),
            caption: `${spec.title()} · ${spec.target(Math.max(Tnot, 1))}`,
            start: s,
            end: Math.min(s + Math.max(Tnot, 1), maxDay),
            fill: spec.fill,
            ink: spec.ink,
            lane: spec.lane,
        })
    }
    if (notification != null && xOf(notification) != null) {
        const s = xOf(notification)
        const spec = WIN.response
        windows.push({
            id: 'response',
            title: spec.title(),
            target: spec.target(Tres),
            caption: `${spec.title()} · ${spec.target(Tres)}`,
            start: s,
            end: Math.min(s + Tres, maxDay),
            fill: spec.fill,
            ink: spec.ink,
            lane: spec.lane,
        })
    }

    const markers = []
    const push = (m) => {
        const x = xOf(m.date)
        if (x == null) {
            return
        }
        markers.push({ ...m, x })
    }

    if (emergence) {
        push({
            id: 'emergence',
            kind: 'emergence',
            label: i18n.t('Emergence'),
            short: i18n.t('Emergence'),
            sub: formatAxisDate(emergence),
            date: emergence,
            color: DOT.emergence,
            action: 'tab:s717',
            detail: `${i18n.t('Emergence (onset)')}: ${fmtDate(emergence)} (D0)`,
        })
    }
    if (detection) {
        const dx = xOf(detection)
        push({
            id: 'detection',
            kind: 'detection',
            label: i18n.t('Detected'),
            short: i18n.t('Detected'),
            sub: formatAxisDate(detection),
            date: detection,
            color: DOT.detection,
            action: 'tab:s717',
            detail: `${i18n.t('Detected')}: ${fmtDate(detection)}${
                k.detection_?.days != null
                    ? ` · ${k.detection_.days} d (≤ ${Tdet})`
                    : ''
            } · D${dx}`,
        })
    }
    if (notification) {
        const nx = xOf(notification)
        push({
            id: 'notification',
            kind: 'notification',
            label: i18n.t('Notified'),
            short: i18n.t('Notified'),
            sub: formatAxisDate(notification),
            date: notification,
            color: DOT.notification,
            action: 'tab:s717',
            detail: `${i18n.t('Notified')}: ${fmtDate(notification)}${
                k.notification_?.days != null
                    ? ` · ${k.notification_.days} d (≤ ${Tnot})`
                    : ''
            } · D${nx}`,
        })
    } else if (detection) {
        markers.push({
            id: 'notify-pending',
            kind: 'notification',
            label: i18n.t('Notified'),
            short: i18n.t('Notified'),
            date: null,
            x: null,
            color: DOT.notification,
            action: 'modal:notify',
            detail: i18n.t(
                'Notification missing — send notification or edit 7-1-7.'
            ),
            pending: true,
        })
    }

    const erasDone = (k.eras || []).filter((e) => e.status === 'DONE' && e.date)
    const byDate = new Map()
    for (const e of erasDone) {
        const d = dayOf(e.date)
        if (!d) {
            continue
        }
        const list = byDate.get(d) || []
        list.push(e)
        byDate.set(d, list)
    }
    for (const [date, list] of byDate) {
        list.sort((a, b) => a.n - b.n)
        const nums = list.map((e) => e.n)
        const label = formatEraGroup(nums)
        push({
            id: `era-${date}`,
            kind: 'era',
            label,
            short: label,
            sub: formatAxisDate(date),
            date,
            color: DOT.era,
            action: 'tab:actions',
            detail: list
                .map(
                    (e) =>
                        `ERA${e.n} ${eraLabel(e.n, true)}: ${fmtDate(dayOf(e.date))}${
                            e.days != null ? ` · ${e.days} d` : ''
                        }`
                )
                .join(' · '),
        })
    }

    const incomplete = k.incompleteEras || []
    if (incomplete.length) {
        markers.push({
            id: 'eras-missing',
            kind: 'era-missing',
            label: formatEraGroup(incomplete),
            short: formatEraGroup(incomplete),
            date: null,
            x: null,
            color: DOT.era,
            action: 'tab:actions',
            detail: `${i18n.t('Early response actions not yet done')}: ${incomplete
                .map((n) => `ERA${n} ${eraLabel(n, true)}`)
                .join('; ')}`,
            pending: true,
        })
    }

    const axis = buildAxisTicks(origin, maxDay)

    return {
        origin,
        maxDay,
        todayYmd,
        todayX: xOf(todayYmd),
        windows,
        markers: markers.filter((m) => m.x != null || m.pending),
        k,
        axis,
        Tdet,
        Tnot,
        Tres,
        DOT,
        spanDays: span,
    }
}

function assertHumanCaption(s) {
    if (typeof s === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(s.trim())) {
        return i18n.t('Target window')
    }
    return s
}

/**
 * Interactive 7-1-7 timeline — Option 1 clean craft (calendar axis, taller).
 */
export function Timeline717Chart({ sig, onMilestoneAction }) {
    const model = useMemo(() => build717ChartModel(sig), [sig])
    const [tip, setTip] = useState(null)

    const W = 920
    const padL = 118
    const padR = 48
    const winH = 28
    const winGap = 10
    const titleH = 40
    const winTop = titleH + 10
    const winBlock = 3 * (winH + winGap)
    const axisY = winTop + winBlock + 28
    const labelArea = 96
    const legendH = 36
    const H = axisY + labelArea + legendH
    const plotW = W - padL - padR
    // Minimum bar width (px) before we hide in-bar text (labels live in the left gutter).
    const MIN_INNER_LABEL = 110

    const px = (day) => padL + (day / Math.max(1, model.maxDay)) * plotW

    const laidOut = useMemo(() => {
        const toX = (day) =>
            padL + (day / Math.max(1, model.maxDay)) * plotW
        const placed = model.markers
            .filter((m) => m.x != null)
            .map((m) => ({ ...m, cx: toX(m.x) }))
        return layoutMarkerLabels(placed, {
            minGap: 92,
            tipOnlyGap: 40,
            lanes: 3,
        })
    }, [model, padL, plotW])

    const click = (m) => {
        if (!onMilestoneAction || !m.action) {
            return
        }
        onMilestoneAction({
            action: m.action,
            stepId: m.id,
            label: m.label,
            enabled: true,
            hint: m.detail,
        })
    }

    if (!model.origin) {
        return (
            <div className={classes.wrap}>
                <p className={classes.help}>
                    {i18n.t('No milestone dates yet.')}
                </p>
            </div>
        )
    }

    const winY = (lane) => winTop + lane * (winH + winGap)

    return (
        <div className={classes.wrap}>
            <svg
                className={classes.svg}
                viewBox={`0 0 ${W} ${H}`}
                role="img"
                aria-label={i18n.t('7-1-7 timeline')}
            >
                <text
                    x={W / 2}
                    y={18}
                    textAnchor="middle"
                    className={classes.chartTitle}
                >
                    {i18n.t('7-1-7 Public Health Timeline')}
                </text>
                <text
                    x={W / 2}
                    y={34}
                    textAnchor="middle"
                    className={classes.chartSub}
                >
                    {i18n.t('From emergence to Early Response Action (ERA)')}
                </text>

                {/* Left gutter: window names — never clipped inside short pills */}
                {WIN.detection &&
                    [WIN.detection, WIN.notification, WIN.response].map(
                        (spec) => (
                            <g key={`lg-${spec.lane}`}>
                                <text
                                    x={padL - 10}
                                    y={winY(spec.lane) + 12}
                                    textAnchor="end"
                                    className={classes.laneTitle}
                                    fill={spec.ink}
                                >
                                    {assertHumanCaption(spec.title())}
                                </text>
                                <text
                                    x={padL - 10}
                                    y={winY(spec.lane) + 24}
                                    textAnchor="end"
                                    className={classes.laneTarget}
                                    fill={spec.ink}
                                >
                                    {assertHumanCaption(
                                        spec.target(
                                            spec.lane === 1
                                                ? Math.max(model.Tnot, 1)
                                                : spec.lane === 0
                                                  ? model.Tdet
                                                  : model.Tres
                                        )
                                    )}
                                </text>
                            </g>
                        )
                    )}

                {model.windows.map((w) => {
                    const x = px(w.start)
                    const width = Math.max(6, px(w.end) - px(w.start))
                    const y = winY(w.lane)
                    const showInner = width >= MIN_INNER_LABEL
                    return (
                        <g key={w.id}>
                            <rect
                                x={x}
                                y={y}
                                width={width}
                                height={winH}
                                fill={w.fill}
                                rx={8}
                                ry={8}
                            />
                            {showInner ? (
                                <text
                                    x={x + width / 2}
                                    y={y + 18}
                                    textAnchor="middle"
                                    className={classes.winInner}
                                    fill={w.ink}
                                >
                                    {assertHumanCaption(w.target)}
                                </text>
                            ) : null}
                            <title>{assertHumanCaption(w.caption)}</title>
                        </g>
                    )
                })}

                {/* Spine + arrow */}
                <line
                    x1={padL}
                    y1={axisY}
                    x2={W - padR - 8}
                    y2={axisY}
                    stroke="#94a3b8"
                    strokeWidth="1.5"
                />
                <polygon
                    points={`${W - padR - 8},${axisY - 4} ${W - padR},${axisY} ${W - padR - 8},${axisY + 4}`}
                    fill="#94a3b8"
                />

                {model.axis.map((t) => (
                    <g key={`t-${t.day}`}>
                        <line
                            x1={px(t.day)}
                            y1={axisY}
                            x2={px(t.day)}
                            y2={axisY + 5}
                            stroke="#94a3b8"
                        />
                        <text
                            x={px(t.day)}
                            y={axisY + 18}
                            textAnchor="middle"
                            className={classes.tick}
                        >
                            {t.label}
                        </text>
                        <text
                            x={px(t.day)}
                            y={axisY + 30}
                            textAnchor="middle"
                            className={classes.tickD}
                        >
                            {t.dPlus}
                        </text>
                    </g>
                ))}

                {model.todayX != null ? (
                    <g>
                        <line
                            x1={px(model.todayX)}
                            y1={winTop - 2}
                            x2={px(model.todayX)}
                            y2={axisY}
                            stroke="#2563eb"
                            strokeDasharray="4 3"
                            strokeWidth="1.4"
                        />
                        <text
                            x={px(model.todayX) + 5}
                            y={winTop + 2}
                            textAnchor="start"
                            className={classes.today}
                        >
                            {i18n.t('Today')}
                        </text>
                    </g>
                ) : null}

                {laidOut.map((m) => {
                    const cx = m.cx
                    const cy = axisY
                    const labelY = axisY + 44 + m.lane * 20
                    const tipOnly = m.labelMode === 'tip'
                    return (
                        <g
                            key={m.id}
                            className={classes.dotGroup}
                            style={{ cursor: 'pointer' }}
                            onMouseEnter={() => setTip(m)}
                            onMouseLeave={() => setTip(null)}
                            onFocus={() => setTip(m)}
                            onBlur={() => setTip(null)}
                            onClick={() => click(m)}
                            onKeyDown={(ev) => {
                                if (ev.key === 'Enter' || ev.key === ' ') {
                                    ev.preventDefault()
                                    click(m)
                                }
                            }}
                            role="button"
                            tabIndex={0}
                            aria-label={m.detail}
                        >
                            {!tipOnly ? (
                                <line
                                    x1={cx}
                                    y1={cy + 7}
                                    x2={cx}
                                    y2={labelY - 10}
                                    stroke={m.color}
                                    strokeWidth="1"
                                    opacity="0.4"
                                />
                            ) : (
                                <line
                                    x1={cx}
                                    y1={cy + 7}
                                    x2={cx}
                                    y2={cy + 18}
                                    stroke={m.color}
                                    strokeWidth="1.5"
                                    opacity="0.55"
                                />
                            )}
                            {!tipOnly ? (
                                <text
                                    x={cx}
                                    y={labelY}
                                    textAnchor="middle"
                                    className={classes.dotLabel}
                                    fill={m.color}
                                >
                                    {assertHumanCaption(
                                        m.labelMode === 'short'
                                            ? m.short || m.label
                                            : m.short || m.label
                                    )}
                                </text>
                            ) : null}
                            {!tipOnly && m.showSub && m.sub ? (
                                <text
                                    x={cx}
                                    y={labelY + 12}
                                    textAnchor="middle"
                                    className={classes.dotSub}
                                >
                                    {assertHumanCaption(m.sub)}
                                </text>
                            ) : null}
                            <circle
                                cx={cx}
                                cy={cy}
                                r={tipOnly ? 6 : 7}
                                fill={m.color}
                                stroke="#fff"
                                strokeWidth="2"
                            />
                        </g>
                    )
                })}

                {/* Legend */}
                <g transform={`translate(${padL}, ${H - 16})`}>
                    <circle cx="5" cy="0" r="4" fill={DOT.detection} />
                    <text x="14" y="3" className={classes.legend}>
                        {i18n.t('Detection ≤ {{n}} days', { n: model.Tdet })}
                    </text>
                    <circle cx="170" cy="0" r="4" fill={DOT.notification} />
                    <text x="179" y="3" className={classes.legend}>
                        {i18n.t('Notification ≤ {{n}} day', {
                            n: Math.max(model.Tnot, 1),
                        })}
                    </text>
                    <circle cx="350" cy="0" r="4" fill={DOT.era} />
                    <text x="359" y="3" className={classes.legend}>
                        {i18n.t('Response ≤ {{n}} days', { n: model.Tres })}
                    </text>
                    <line
                        x1="520"
                        y1="-6"
                        x2="520"
                        y2="6"
                        stroke="#2563eb"
                        strokeDasharray="3 2"
                    />
                    <text x="528" y="3" className={classes.legend}>
                        {i18n.t('Today')}
                    </text>
                </g>
            </svg>

            {tip ? (
                <div className={classes.tooltip} role="status">
                    <strong>{tip.label}</strong>
                    {tip.date ? ` · ${fmtDate(tip.date)}` : ''}
                    {tip.x != null ? ` · D${tip.x}` : ''}
                    <div className={classes.tipBody}>{tip.detail}</div>
                    <span className={classes.tipHint}>
                        {i18n.t('Click to open')}
                    </span>
                </div>
            ) : (
                <p className={classes.help}>
                    {i18n.t(
                        'Calendar axis from emergence. Shaded bars are 7-1-7 targets (labels in the left column). Hover crowded dots for detail; click to open 7-1-7, Notify, or Early actions.'
                    )}
                </p>
            )}

            {model.markers.some((m) => m.pending) ? (
                <div className={classes.pendingRow}>
                    {model.markers
                        .filter((m) => m.pending)
                        .map((m) => (
                            <button
                                key={m.id}
                                type="button"
                                className={classes.pendingChip}
                                title={m.detail}
                                onClick={() => click(m)}
                            >
                                {m.label} · {i18n.t('Not done')}
                            </button>
                        ))}
                </div>
            ) : null}
        </div>
    )
}
