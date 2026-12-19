import i18n from '@dhis2/d2-i18n'
import { cfg } from '../../domain/config.js'
import { currentLanguage } from '../../domain/language.js'
import { compute717 } from '../../domain/s717.js'
import { fmtDuration, localDateInput } from '../../domain/time.js'
import {
    logPart,
    newEventPart,
    updateEventPart,
} from '../../domain/workflow.js'

export { currentLanguage as lang }

export function lastOf(sig, stage) {
    return (sig.events || []).filter((e) => e.stage === stage).slice(-1)[0]
}

export function yn(v) {
    if (v === 'true') {return i18n.t('Yes')}
    if (v === 'false') {return i18n.t('No')}
    return ''
}

export function defLabel(code) {
    const d = (cfg().definitions || []).find((x) => x.code === code)
    if (!d) {return code || ''}
    return d[currentLanguage()] || d.en || code
}

export function originOf(sig) {
    if (sig?.a?.origin) {return sig.a.origin}
    if (sig?.a?.ibsKey || sig?.a?.method === 'IBS') {return 'IBS'}
    return 'MANUAL'
}

export { optionItems } from '../../app/shared.jsx'

export function eventAuthor(e) {
    if (!e?.createdBy) {return e?.v?.logUser || ''}
    const name = [e.createdBy.firstName, e.createdBy.surname]
        .filter(Boolean)
        .join(' ')
    return name || e.createdBy.username || ''
}

export function rec717(sig) {
    return (
        (sig.events || []).filter((e) => e.stage === 's717').slice(-1)[0] || {
            v: {},
        }
    ).v
}

export function k717(sig) {
    return compute717(sig, rec717(sig))
}

export function mark717Label(st) {
    if (st === 'met') {return '✓ ' + i18n.t('Met')}
    if (st === 'missed') {return '✕ ' + i18n.t('Missed')}
    if (st === 'pending') {return '… ' + i18n.t('Not reached')}
    if (st === 'historical') {return i18n.t('Historical')}
    if (st === 'invalid') {return '⚠'}
    return '—'
}

export function responseAttrs(sig, recValues) {
    const k = compute717(sig, recValues)
    const at = (d) => (d ? d + 'T12:00:00.000' : '')
    return {
        responseStartAt: at(k.initiation),
        responseDoneAt: at(k.completion),
    }
}

/**
 * Plan ERA changes for one change set (R-07): returns { events, attrs } to add to the same import, or null.
 * changes: [{ n, done: true, date, why }] sets an ERA when still NOT_DONE; [{ n, done: false, why }] takes it back.
 */
export function eraPlan(sig, changes) {
    const rec = rec717(sig)
    const values = {}
    const logs = []
    for (const c of changes || []) {
        if (!c || !c.n) {continue}
        const k = 'era' + c.n
        if (c.done) {
            const st = values[k + 'Status'] || rec[k + 'Status']
            if (st === 'DONE' || st === 'NA') {continue}
            values[k + 'Status'] = 'DONE'
            values[k + 'Date'] = c.date || localDateInput()
            logs.push(['ERA_AUTO', `ERA${c.n} = ${values[k + 'Date']} (${c.why})`])
        } else {
            values[k + 'Status'] = 'NOT_DONE'
            values[k + 'Date'] = ''
            logs.push(['ERA_REVERT', `ERA${c.n} (${c.why})`])
        }
    }
    if (!Object.keys(values).length) {return null}
    const merged = { ...rec, ...values }
    const ev = (sig.events || []).filter((e) => e.stage === 's717').slice(-1)[0]
    return {
        events: [
            ev ? updateEventPart(sig, ev, merged) : newEventPart(sig, 's717', merged),
            ...logs.map(([a, r]) => logPart(sig, a, r)),
        ],
        attrs: responseAttrs(sig, merged),
    }
}

/**
 * R-12: an operational action that is no longer completed takes back the ERA it set, unless another
 * completed action still supports it or someone recorded the ERA by hand with a different date.
 */
export function eraToRevert(sig, prevEv, nextValues, actionToEra) {
    if (!prevEv || prevEv.v.actStatus !== 'COMPLETED' || nextValues.actStatus === 'COMPLETED') {
        return null
    }
    const n = actionToEra[prevEv.v.actType]
    if (!n) {return null}
    const rec = rec717(sig)
    if (rec['era' + n + 'Status'] !== 'DONE') {return null}
    if (rec['era' + n + 'Date'] && prevEv.v.actCompleted && rec['era' + n + 'Date'] !== prevEv.v.actCompleted) {return null}
    const others = (sig.events || []).filter(
        (e) => e.stage === 'action' && e.event !== prevEv.event && e.v.actStatus === 'COMPLETED' && actionToEra[e.v.actType] === n
    )
    return others.length ? null : n
}

export function formatSla(sig, clock) {
    if (!clock || clock.status === 'none') {
        return sig?.a?.historical === 'true' ? i18n.t('Historical') : ''
    }
    return clock.status === 'overdue'
        ? `${i18n.t('Overdue')} ${fmtDuration(-clock.remainingH)}`
        : fmtDuration(clock.remainingH)
}
