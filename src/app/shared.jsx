import i18n from '@dhis2/d2-i18n'
import {
    Button,
    ButtonStrip,
    InputField,
    SingleSelectOption,
    TextAreaField,
} from '@dhis2/ui'
import { PageHeader, useToast } from 'dhis2-app-kit'
import { useEffect, useRef } from 'react'
import classes from '../App.module.css'
import { OPTION_CODES } from '../domain/ids.js'
import { optLabel } from '../domain/options.js'
import { stageClock } from '../domain/store.js'
import { fmtDuration } from '../domain/time.js'
import { originOf } from './queuesLogic.js'

export { PageHeader, useToast }

/** Load page data and report failures without toasting after unmount. */
export function useLoad(reload, toast) {
    useEffect(() => {
        let active = true
        reload().catch((error) => {
            if (active) {
                toast(error.message || String(error), { critical: true })
            }
        })
        return () => {
            active = false
        }
    }, [reload, toast])
}

/** Mount a DOM/SVG node produced by domain chart helpers. */
export function ChartHost({ build, deps = [] }) {
    const ref = useRef(null)
    useEffect(() => {
        const el = ref.current
        if (!el) {
            return undefined
        }
        el.replaceChildren()
        try {
            const node = build?.()
            if (node) {
                el.appendChild(node)
            }
        } catch (e) {
            console.warn(e)
        }
        return undefined
    }, deps)
    return <div ref={ref} className={classes.chartHost} />
}

const STAGE_CLASS = {
    RAW: 's-raw',
    TRIAGE: 's-triage',
    VERIFICATION: 's-verif',
    RISK_ASSESSMENT: 's-risk',
    EARLY_ACTION: 's-action',
    MONITORING: 's-monitor',
    CLOSED: 's-closed',
    DISCARDED: 's-discarded',
    DUPLICATE: 's-dup',
}

const STAGE_ICON = {
    RAW: '●',
    TRIAGE: '◐',
    VERIFICATION: '✓',
    RISK_ASSESSMENT: '△',
    EARLY_ACTION: '➤',
    MONITORING: '◷',
    CLOSED: '■',
    DISCARDED: '✕',
    DUPLICATE: '⧉',
}

/** Coloured stage pill (not DHIS2 Tag). */
export function StageTag({ stage }) {
    if (!stage) {
        return null
    }
    const st = stage || 'RAW'
    return (
        <span className={`badge stage ${STAGE_CLASS[st] || 's-raw'}`}>
            <span aria-hidden="true">{STAGE_ICON[st] || '●'} </span>
            {optLabel('stage', st)}
        </span>
    )
}

/** Coloured risk pill (dash when unset). */
export function RiskTag({ risk }) {
    if (!risk) {
        return <span className="muted">—</span>
    }
    return (
        <span className={`badge risk r-${String(risk).toLowerCase()}`}>
            {optLabel('risk', risk)}
        </span>
    )
}

const ORIGIN_SHORT = {
    EIOS: 'EIOS',
    IBS: 'IBS',
    CONNECTOR: 'API',
    IMPORT: 'CSV',
    MANUAL: '',
}

/**
 * Origin chip (EIOS / IBS / API / CSV). Manual entry is hidden unless
 * showManual is set.
 */
export function OriginBadge({ sig, showManual = false }) {
    const code = originOf(sig)
    const txt = ORIGIN_SHORT[code]
    if (!txt && !showManual) {
        return null
    }
    return (
        <span
            className={`badge origin o-${String(code).toLowerCase()}`}
            title={optLabel('origin', code)}
        >
            {txt || optLabel('origin', code)}
        </span>
    )
}

function overdueWord() {
    // Prefer msgid `overdue` then title-case fallbacks
    const a = i18n.t('overdue')
    if (a && a !== 'overdue') {
        return a
    }
    const b = i18n.t('Overdue')
    return b && b !== 'Overdue' ? b : 'Overdue'
}

/** Build SLA badge text from a stageClock() result (e.g. “Overdue 4 days”). */
export function slaClockLabel(clock, { historical } = {}) {
    if (!clock || clock.status === 'none') {
        return historical ? i18n.t('Historical') : ''
    }
    if (clock.status === 'overdue') {
        const dur = fmtDuration(-clock.remainingH)
        return dur ? `${overdueWord()} ${dur}` : overdueWord()
    }
    // Never return the status token ("ok" / "warn") as visible text
    const dur = fmtDuration(clock.remainingH)
    return dur || ''
}

/**
 * SLA pill from a signal (preferred on Dashboard / queues).
 * Displays duration remaining, or red “Overdue …”.
 * Never renders the bare status string "ok".
 */
export function SlaBadge({ sig }) {
    if (!sig) {
        return null
    }
    const c = stageClock(sig)
    if (c.status === 'none') {
        return sig.a?.historical === 'true' ? (
            <span className="badge b-muted">{i18n.t('Historical')}</span>
        ) : (
            <span className="muted">—</span>
        )
    }
    const txt = slaClockLabel(c, {
        historical: sig.a?.historical === 'true',
    })
    if (!txt) {
        return <span className="muted">—</span>
    }
    // Quiet MoH-style: icon only for overdue; otherwise duration text.
    const icon = c.status === 'overdue' ? '⚠ ' : ''
    const title =
        c.status === 'ok'
            ? i18n.t('On track')
            : c.status === 'warn'
              ? i18n.t('At risk')
              : i18n.t('Overdue')
    return (
        <span className={`badge sla sla-${c.status}`} title={title}>
            {icon}
            {txt}
        </span>
    )
}

/**
 * SLA pill from status + label (signal detail header, etc.).
 * Never falls back to rendering the raw status token ("ok").
 */
export function SlaTag({ status, label, remainingH, title: titleProp }) {
    if (!status || status === 'none') {
        return null
    }
    let txt = label
    if (
        (txt === undefined || txt === null || txt === '') &&
        remainingH != null &&
        !isNaN(remainingH)
    ) {
        txt =
            status === 'overdue'
                ? `${i18n.t('Overdue')} ${fmtDuration(-remainingH)}`
                : fmtDuration(remainingH)
    }
    // Refuse to show bare status tokens
    if (!txt || txt === status || txt === 'ok' || txt === 'warn') {
        if (remainingH != null && !isNaN(remainingH)) {
            txt =
                status === 'overdue'
                    ? `${i18n.t('Overdue')} ${fmtDuration(-remainingH)}`
                    : fmtDuration(remainingH)
        }
    }
    if (!txt || txt === status || txt === 'ok' || txt === 'warn') {
        return null
    }
    const icon = status === 'overdue' ? '⚠ ' : status === 'warn' ? '◔ ' : '◷ '
    const title =
        titleProp ||
        (status === 'ok'
            ? i18n.t('On track')
            : status === 'warn'
              ? i18n.t('At risk')
              : i18n.t('Overdue'))
    return (
        <span className={`badge sla sla-${status}`} title={title}>
            {icon}
            {txt}
        </span>
    )
}

/** Map an option-set key to Select-friendly `{ value, label }` items. */
export function optionItems(set, codes) {
    return (codes || OPTION_CODES[set] || []).map((value) => ({
        value,
        label: optLabel(set, value),
    }))
}

/** Render `{ value, label }` items as SingleSelect options. */
export const selectOptions = (items) =>
    items.map((o) => (
        <SingleSelectOption key={o.value} value={o.value} label={o.label} />
    ))

/** Render DHIS2 users as SingleSelect options keyed by username. */
export const userOptions = (users) =>
    users.map((u) => (
        <SingleSelectOption
            key={u.username}
            value={u.username}
            label={`${u.displayName} (${u.username})`}
        />
    ))

/** Row count with previous/next paging for client-side paged tables. */
export function Pager({ shown, total, page, pages, setPage }) {
    return (
        <div className={classes.pager}>
            <span className={classes.sub}>
                {i18n.t('Showing {{n}} of {{total}}', { n: shown, total })}
            </span>
            {pages > 1 ? (
                <ButtonStrip>
                    <Button
                        small
                        secondary
                        disabled={page <= 1}
                        onClick={() => setPage((p) => p - 1)}
                    >
                        ‹
                    </Button>
                    <span className={classes.sub}>
                        {page}/{pages}
                    </span>
                    <Button
                        small
                        secondary
                        disabled={page >= pages}
                        onClick={() => setPage((p) => p + 1)}
                    >
                        ›
                    </Button>
                </ButtonStrip>
            ) : null}
        </div>
    )
}

const RESOURCE_FIELDS = [
    ['staff', () => i18n.t('Trained staff')],
    ['coordination', null],
    ['budget', () => i18n.t('Budget')],
    ['dataSystem', () => i18n.t('Data system')],
]

/** Shared resource inputs (staff, coordination, budget, data system, notes). */
export function ResourceFields({ doc, setDoc, coordinationLabel, notesLabel }) {
    const set =
        (key) =>
        ({ value }) =>
            setDoc({ ...doc, [key]: value })
    return (
        <>
            {RESOURCE_FIELDS.map(([key, label]) => (
                <InputField
                    key={key}
                    label={label ? label() : coordinationLabel}
                    value={doc[key] || ''}
                    onChange={set(key)}
                />
            ))}
            <TextAreaField
                label={notesLabel}
                value={doc.notes || ''}
                onChange={set('notes')}
            />
        </>
    )
}

/** Non-negative numeric input; `onChange` receives the raw string value. */
export function CountField({ label, value, onChange }) {
    return (
        <InputField
            type="number"
            min="0"
            label={label}
            value={String(value)}
            onChange={({ value: next }) => onChange(next)}
        />
    )
}
