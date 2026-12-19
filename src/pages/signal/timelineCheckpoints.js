/**
 * Checkpoint model for Timeline tab: WHO EWAR + 7-1-7 markers as dated events.
 * Pure helpers — no React.
 */
import {
    lifecycleStepAction,
    resolveLifecycle,
} from '../../domain/lifecycle.js'
import { dayOf, daysBetween, eraLabel } from '../../domain/s717.js'
import { addDays, localDateInput, weekStartOf } from '../../domain/time.js'
import { k717 } from './helpers.js'

/** Visual tones matching the reference (green / blue / orange). */
export const TONE = {
    green: { fill: '#2e7d32', soft: '#e8f5e9' },
    blue: { fill: '#1565c0', soft: '#e3f2fd' },
    orange: { fill: '#ef6c00', soft: '#fff3e0' },
}

const STEP_TONE = {
    detection: 'green',
    reporting: 'green',
    triage: 'blue',
    verification: 'green',
    riskAssessment: 'orange',
    monitoring: 'blue',
    alertIssued: 'orange',
    response: 'orange',
    complete: 'green',
    aar: 'orange',
}

const HISTORY_TAB = {
    triage: 'tab:triage',
    verification: 'tab:verification',
    riskAssessment: 'tab:risk',
    monitoring: 'tab:risk',
    alertIssued: 'tab:risk',
    response: 'tab:actions',
    complete: 'tab:actions',
    aar: 'tab:s717',
    detection: 'tab:overview',
    reporting: 'tab:overview',
}

function shortMonthDay(ymd) {
    if (!ymd) {
        return ''
    }
    const d = new Date(`${ymd}T12:00:00`)
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

/**
 * Resolve click action for a checkpoint (operable form or history tab).
 */
export function checkpointAction(sig, stepId, fallbackAction) {
    const gate = lifecycleStepAction(sig, stepId)
    if (gate?.enabled) {
        return { ...gate, enabled: true }
    }
    if (HISTORY_TAB[stepId]) {
        return {
            stepId,
            action: HISTORY_TAB[stepId],
            label: gate?.label || stepId,
            enabled: true,
            hint: 'Open history',
        }
    }
    if (fallbackAction) {
        return {
            stepId,
            action: fallbackAction,
            label: gate?.label || stepId,
            enabled: true,
        }
    }
    return {
        stepId,
        action: null,
        label: gate?.label || stepId,
        enabled: false,
        locked: true,
        hint: gate?.hint,
    }
}

/**
 * Build dated checkpoints for list + pill chart.
 */
export function buildCheckpointTimeline(sig, todayYmd = localDateInput(new Date())) {
    const life = resolveLifecycle(sig)
    const k = k717(sig)
    const items = []

    const push = (row) => {
        if (!row.date) {
            return
        }
        items.push({
            ...row,
            at: row.at || `${row.date}T12:00:00`,
            tone: row.tone || 'blue',
            color: TONE[row.tone || 'blue'].fill,
        })
    }

    // Emergence (epidemiological onset) — chart context
    const emergence = dayOf(k.emergence) || dayOf(sig?.a?.onset)
    if (emergence) {
        push({
            id: 'emergence',
            stepId: 'detection',
            label: 'Emergence',
            short: 'Emergence',
            date: emergence,
            tone: 'green',
            detail: `Onset / emergence · ${emergence}`,
            fallbackAction: 'tab:s717',
            kind: 'emergence',
        })
    }

    for (const phase of life.phases) {
        for (const step of phase.steps) {
            if (!step.date) {
                continue
            }
            // Avoid duplicating detection if same day as emergence label already shown
            push({
                id: step.id,
                stepId: step.id,
                label: step.label,
                short: step.label,
                date: step.date,
                tone: STEP_TONE[step.id] || 'blue',
                detail: `${phase.label}: ${step.label}`,
                kind: 'lifecycle',
                phaseId: phase.id,
                done: step.done,
                active: step.active,
            })
        }
    }

    // 7-1-7 notification (distinct from WHO Alert Issued)
    const notified = dayOf(k.notification) || dayOf(sig?.a?.notifiedAt)
    if (notified && !items.some((i) => i.id === 'alertIssued' && i.date === notified)) {
        push({
            id: 'notified',
            stepId: 'alertIssued',
            label: 'Notified',
            short: 'Notified',
            date: notified,
            tone: 'blue',
            detail: `7-1-7 notification · ${notified}`,
            fallbackAction: 'tab:s717',
            kind: 'notification',
        })
    }

    for (const e of k.eras || []) {
        if (e.status === 'DONE' && e.date) {
            push({
                id: `era${e.n}`,
                stepId: 'response',
                label: `ERA${e.n}`,
                short: `ERA${e.n}`,
                date: dayOf(e.date),
                tone: 'orange',
                detail: `ERA${e.n} ${eraLabel(e.n, true)}`,
                fallbackAction: 'tab:s717',
                kind: 'era',
            })
        }
    }

    // De-dupe same id+date
    const seen = new Set()
    const unique = []
    for (const it of items.sort((a, b) => String(a.at).localeCompare(String(b.at)))) {
        const key = `${it.id}|${it.date}`
        if (seen.has(key)) {
            continue
        }
        seen.add(key)
        unique.push(it)
    }

    const dates = unique.map((i) => i.date).filter(Boolean)
    let start = dates.length ? dates.reduce((a, b) => (a < b ? a : b)) : todayYmd
    let end = dates.length ? dates.reduce((a, b) => (a > b ? a : b)) : todayYmd
    if (todayYmd < start) {
        start = todayYmd
    }
    if (todayYmd > end) {
        end = todayYmd
    }
    // Pad a few days so first/last pills aren't flush with edges
    start = addDays(start, -3) || start
    end = addDays(end, 7) || end

    const span = Math.max(1, daysBetween(start, end) || 1)

    // Weekly ticks from Monday on/before start
    const ticks = []
    let cursor = weekStartOf(start)
    if (daysBetween(cursor, start) > 0) {
        // week start before range — keep it if close, else advance
        if (daysBetween(cursor, start) > 6) {
            cursor = addDays(cursor, 7)
        }
    }
    while (cursor && daysBetween(start, cursor) <= span) {
        const off = daysBetween(start, cursor)
        if (off != null && off >= 0) {
            ticks.push({
                date: cursor,
                label: shortMonthDay(cursor),
                dayOffset: off,
            })
        }
        cursor = addDays(cursor, 7)
        if (ticks.length > 24) {
            break
        }
    }
    if (!ticks.length) {
        ticks.push({ date: start, label: shortMonthDay(start), dayOffset: 0 })
    }

    // Stack lanes per day (chronological within day → bottom to top)
    const byDay = new Map()
    for (const it of unique) {
        const list = byDay.get(it.date) || []
        list.push(it)
        byDay.set(it.date, list)
    }
    let maxStack = 1
    const laid = []
    for (const [date, list] of byDay) {
        list.sort((a, b) => String(a.at).localeCompare(String(b.at)))
        maxStack = Math.max(maxStack, list.length)
        list.forEach((it, lane) => {
            const dayOffset = daysBetween(start, date) || 0
            laid.push({
                ...it,
                dayOffset,
                lane, // 0 = closest to axis
                stackSize: list.length,
            })
        })
    }
    laid.sort((a, b) => a.dayOffset - b.dayOffset || a.lane - b.lane)

    const todayOffset = daysBetween(start, todayYmd)
    const todayInRange =
        todayOffset != null && todayOffset >= 0 && todayOffset <= span

    return {
        items: unique,
        laid,
        start,
        end,
        span,
        ticks,
        todayYmd,
        todayOffset: todayInRange ? todayOffset : null,
        maxStack,
        currentStep: life.currentStep,
        currentPhase: life.currentPhase,
    }
}
