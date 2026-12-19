import i18n from '@dhis2/d2-i18n'
import { Button, NoticeBox } from '@dhis2/ui'
import { RiskTag } from '../../../app/shared.jsx'
import { optLabel } from '../../../domain/options.js'
import { isOpen } from '../../../domain/store.js'
import { fmtDate, fmtDateTime } from '../../../domain/time.js'
import { defLabel, eventAuthor, yn } from '../helpers.js'
import { Kv } from '../Kv.jsx'
import classes from '../SignalPage.module.css'

function triageRows(e) {
    return [
        [
            i18n.t('Triage outcome'),
            optLabel('triageOutcome', e.v.triageOutcome),
        ],
        [i18n.t('Signal definition'), defLabel(e.v.triageDefinition)],
        [i18n.t('Duplicate of'), e.v.triageDuplicateOf],
        [
            i18n.t('Discard reason'),
            optLabel('discardReason', e.v.triageDiscard),
        ],
        [i18n.t('Follow-up due date'), fmtDate(e.v.triageDue)],
        [i18n.t('Notes'), e.v.triageNotes],
    ]
}

function verificationRows(e) {
    return [
        [i18n.t('Q1. Is the signal true?'), yn(e.v.q1)],
        [
            i18n.t(
                'Q2. Has a credible source reported it (or two independent sources)?'
            ),
            yn(e.v.q2),
        ],
        [
            i18n.t('Q3. Does it meet at least one signal definition?'),
            yn(e.v.q3),
        ],
        [
            i18n.t('Verification outcome'),
            optLabel('verifOutcome', e.v.verifOutcome),
        ],
        [
            i18n.t('Verification method'),
            optLabel('verifMethod', e.v.verifMethod),
        ],
        [i18n.t('Signal definition'), defLabel(e.v.verifDefinition)],
        [i18n.t('Cases'), e.v.verifCases],
        [i18n.t('Deaths'), e.v.verifDeaths],
        [
            i18n.t('Discard reason'),
            optLabel('discardReason', e.v.verifDiscard),
        ],
        [i18n.t('Notes'), e.v.verifNotes],
    ]
}

function riskRows(e) {
    let ans = {}
    try {
        ans = JSON.parse(e.v.raAnswers || '{}')
    } catch {
        /* ignore */
    }
    return [
        [
            i18n.t('Risk tools'),
            optLabel('raTool', e.v.raTool) +
                (e.v.raPreVerification === 'true'
                    ? ' · ' + i18n.t('Pre-verification assessment')
                    : ''),
        ],
        [
            i18n.t('Computed risk'),
            <RiskTag key="c" risk={e.v.raComputed} />,
        ],
        [
            i18n.t('Decided risk'),
            <RiskTag key="d" risk={e.v.raDecided} />,
        ],
        [i18n.t('Override justification'), e.v.raOverride],
        [i18n.t('Confidence'), optLabel('confidence', e.v.raConfidence)],
        [i18n.t('Decision'), optLabel('decision', e.v.raDecision)],
        [i18n.t('Justification'), e.v.raJustification],
        [i18n.t('Next review date'), fmtDate(e.v.raNextReview)],
        [i18n.t('Consider IHR notification'), yn(e.v.raIhr)],
        [
            i18n.t('Participating sectors'),
            (e.v.raSectors || '')
                .split(',')
                .filter(Boolean)
                .map((s) => optLabel('sector', s))
                .join(', '),
        ],
        ans.drivers
            ? [
                  i18n.t('Driven by: {{d}}', { d: '' }),
                  (ans.drivers || []).join(', '),
              ]
            : null,
    ].filter(Boolean)
}

const ROW_FN = {
    triage: triageRows,
    verification: verificationRows,
    risk: riskRows,
}

const EMPTY = {
    triage: '—',
    verification: '—',
    risk: i18n.t('No risk assessment recorded for this signal.'),
}

const ACTION_LABEL = {
    triage: () => i18n.t('Triage signal'),
    verification: () => i18n.t('Verify signal'),
    risk: () => i18n.t('Assess risk'),
}

export function EventsHistoryTab({ sig, stage, onOpenForm }) {
    const rowsFn = ROW_FN[stage]
    const evs = (sig.events || [])
        .filter((e) => e.stage === stage)
        .slice()
        .reverse()

    const openBtn =
        onOpenForm && isOpen(sig) ? (
            <div style={{ marginBottom: 12 }}>
                <Button primary small onClick={onOpenForm}>
                    {ACTION_LABEL[stage] ? ACTION_LABEL[stage]() : i18n.t('Open')}
                </Button>
            </div>
        ) : null

    if (!evs.length) {
        return (
            <div>
                {openBtn}
                <NoticeBox title={EMPTY[stage] || '—'}>
                    {EMPTY[stage] || '—'}
                </NoticeBox>
            </div>
        )
    }

    return (
        <div>
            {openBtn}
            {evs.map((e) => (
                <div key={e.event} className={classes.eventCard}>
                    <div className={classes.eventHead}>
                        {fmtDateTime(e.createdAt || e.occurredAt)}
                        {eventAuthor(e) ? ` · ${eventAuthor(e)}` : ''}
                    </div>
                    <div className={classes.kvGrid}>
                        {rowsFn(e).map(([lab, val]) => (
                            <Kv key={lab} label={lab}>
                                {val}
                            </Kv>
                        ))}
                    </div>
                </div>
            ))}
        </div>
    )
}
