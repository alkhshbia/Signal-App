import i18n from '@dhis2/d2-i18n'
import {
    Checkbox,
    InputField,
    MultiSelectField,
    MultiSelectOption,
    NoticeBox,
    SingleSelectField,
    SingleSelectOption,
    TextAreaField,
} from '@dhis2/ui'
import { useEffect, useMemo, useState } from 'react'
import { RiskTag, selectOptions } from '../../../app/shared.jsx'
import { cfg, effectiveQira, qiraProblems } from '../../../domain/config.js'
import { optLabel } from '../../../domain/options.js'
import {
    characterizeRisk,
    pillarsComplete,
    PILLAR_LEVELS,
} from '../../../domain/pillars.js'
import {
    BASIC,
    computeBasic,
    computeQira,
    qiraSkipped,
} from '../../../domain/risk.js'
import { localDateInput, utcStamp } from '../../../domain/time.js'
import {
    allowed,
    commitChanges,
    logPart,
    newEventPart,
    reviewDate,
    transition,
} from '../../../domain/workflow.js'
import { eraPlan, lang, lastOf, optionItems } from '../helpers.js'
import classes from '../SignalPage.module.css'
import { FormModal } from './FormModal.jsx'

const YNU = [
    { value: 'YES', label: i18n.t('Yes') },
    { value: 'NO', label: i18n.t('No') },
    { value: 'UNKNOWN', label: i18n.t('Unknown') },
]

function parsePrev(prev) {
    let answers = {}
    let rationale = {}
    try {
        const pj = prev ? JSON.parse(prev.v.raAnswers || '{}') : {}
        answers = pj.answers || {}
        rationale = pj.rationale || {}
    } catch {
        /* ignore */
    }
    return { answers, rationale }
}

export function RiskForm({ sig, pre = false, onClose, onDone, toast }) {
    const c = cfg()
    const qira = effectiveQira(c)
    const L = lang()
    const prev = lastOf(sig, 'risk')
    const prevParsed = useMemo(() => parsePrev(prev), [prev])

    const [tool, setTool] = useState(c.risk.defaultTool || 'QIRA')
    const [answers, setAnswers] = useState({})
    const [rationale, setRationale] = useState({})
    const [decided, setDecided] = useState('')
    const [touched, setTouched] = useState(false)
    const [confidence, setConfidence] = useState('')
    const [override, setOverride] = useState('')
    const [decision, setDecision] = useState('')
    const [justification, setJustification] = useState('')
    const [nextReview, setNextReview] = useState('')
    const [closeReason, setCloseReason] = useState('NO_RISK')
    const [ihr, setIhr] = useState(false)
    const [sectors, setSectors] = useState(
        (sig.a.sectors || sig.a.leadSector || '')
            .split(',')
            .filter(Boolean)
    )
    const [actChecks, setActChecks] = useState({})
    const [interventionAck, setInterventionAck] = useState(false)
    const [pillars, setPillars] = useState({
        hazard: '',
        exposure: '',
        context: '',
    })

    useEffect(() => {
        if (prev && prev.v.raTool === tool) {
            setAnswers({ ...prevParsed.answers })
            setRationale({ ...prevParsed.rationale })
            try {
                const pj = JSON.parse(prev.v.raAnswers || '{}')
                if (pj.pillars) {
                    setPillars({
                        hazard: pj.pillars.hazard || '',
                        exposure: pj.pillars.exposure || '',
                        context: pj.pillars.context || '',
                    })
                }
            } catch {
                /* ignore */
            }
        } else {
            setAnswers({})
            setRationale({})
            setPillars({ hazard: '', exposure: '', context: '' })
        }
        setTouched(false)
        setDecided('')
        setActChecks({})
    }, [tool, prev, prevParsed])

    useEffect(() => {
        if (!pillarsComplete(pillars)) {
            return
        }
        const overall = characterizeRisk(pillars)
        if (overall && !touched) {
            setDecided(overall)
        }
    }, [pillars, touched])

    const computed = useMemo(() => {
        const ans = { ...answers }
        if (tool === 'QIRA') {
            for (const d of qira.domains) {
                if (qiraSkipped(d, ans)) {
                    for (const q of d.questions) {ans[q.code] = 'SKIPPED'}
                }
            }
            const answered = Object.values(ans).some(
                (v) => v && v !== 'SKIPPED'
            )
            if (!answered) {return null}
            try {
                return computeQira(ans)
            } catch (e) {
                console.warn('QIRA scoring failed', e)
                return null
            }
        }
        if (tool === 'BASIC') {
            return ans.severity && ans.spread && ans.countermeasures
                ? computeBasic(ans)
                : null
        }
        const l = Number(ans.likelihood)
        const cq = Number(ans.consequence)
        if (l && cq) {
            const s = l * cq
            return {
                risk:
                    s >= 15
                        ? 'VERY_HIGH'
                        : s >= 9
                          ? 'HIGH'
                          : s >= 4
                            ? 'MODERATE'
                            : 'LOW',
                drivers: [`L${l} × C${cq} = ${s}`],
                actions: [],
                guidance: [],
            }
        }
        return null
    }, [answers, tool, qira])

    useEffect(() => {
        if (computed && !touched) {setDecided(computed.risk)}
        if (computed?.actions) {
            setActChecks((prevActs) => {
                const next = { ...prevActs }
                for (const code of computed.actions) {
                    if (next[code] === undefined) {next[code] = true}
                }
                return next
            })
        }
    }, [computed, touched])

    useEffect(() => {
        if (decision === 'MONITOR' && !nextReview) {
            setNextReview(reviewDate(decided || 'LOW'))
        }
    }, [decision, decided, nextReview])

    const showOverride =
        computed && decided && decided !== computed.risk

    const setAns = (code, value) =>
        setAnswers((a) => ({ ...a, [code]: value }))

    return (
        <FormModal
            large
            title={`${pre ? i18n.t('Quick QIRA (pre-verification)') : i18n.t('Assess risk')} · ${sig.a.key}`}
            onClose={onClose}
            onSubmit={async (err) => {
                if (!decided || !confidence || !justification) {
                    err(i18n.t('Missing information'))
                    return false
                }
                if (!pre && !decision) {
                    err(i18n.t('Decision'))
                    return false
                }
                if (showOverride && !override) {
                    err(i18n.t('Override justification'))
                    return false
                }
                if (decision === 'MONITOR' && !nextReview) {
                    err(i18n.t('Next review date'))
                    return false
                }
                if (decision === 'CLOSE' && !closeReason) {
                    err(i18n.t('Close'))
                    return false
                }
                if (!pillarsComplete(pillars)) {
                    err(
                        i18n.t(
                            'Complete Hazard, Exposure and Context pillar assessments.'
                        )
                    )
                    return false
                }
                if (decision === 'EARLY_ACTION') {
                    if (!interventionAck) {
                        err(
                            i18n.t(
                                'Confirm that an intervention is required before issuing a WHO Alert.'
                            )
                        )
                        return false
                    }
                    const anyAct = Object.values(actChecks).some(Boolean)
                    if (!anyAct) {
                        err(
                            i18n.t(
                                'Select at least one response action for the alert.'
                            )
                        )
                        return false
                    }
                }

                const now = utcStamp()
                const ansForSave = { ...answers }
                if (tool === 'QIRA') {
                    for (const d of qira.domains) {
                        if (qiraSkipped(d, ansForSave)) {
                            for (const q of d.questions)
                                {ansForSave[q.code] = 'SKIPPED'}
                        }
                    }
                }
                const pillarOverall = characterizeRisk(pillars)
                const values = {
                    raTool: tool,
                    raAnswers: JSON.stringify({
                        answers: ansForSave,
                        rationale,
                        pillars,
                        drivers: computed ? computed.drivers : [],
                    }),
                    raPillarHazard: pillars.hazard,
                    raPillarExposure: pillars.exposure,
                    raPillarContext: pillars.context,
                    raComputed: computed ? computed.risk : pillarOverall || '',
                    raDecided: decided || pillarOverall || '',
                    raOverride: override,
                    raConfidence: confidence,
                    raDecision: pre ? '' : decision,
                    raJustification: justification,
                    raNextReview: nextReview,
                    raIhr: ihr ? 'true' : '',
                    raSectors: sectors.join(','),
                    raPreVerification: pre ? 'true' : '',
                }

                // R-07: the risk record and ERA2 (risk assessment done) go in one import.
                const era2 = eraPlan(sig, [
                    {
                        n: 2,
                        done: true,
                        date: localDateInput(),
                        why: i18n.t('Risk assessment'),
                    },
                ])

                if (pre) {
                    await commitChanges(sig, {
                        attrs: { risk: decided, ...(era2 ? era2.attrs : {}) },
                        events: [
                            newEventPart(sig, 'risk', values),
                            logPart(sig, 'QIRA_PRE_VERIFICATION', justification),
                            ...(era2 ? era2.events : []),
                        ],
                    })
                    toast(i18n.t('Saved.'), { success: true })
                    onDone()
                    return true
                }

                const map = {
                    EARLY_ACTION: 'EARLY_ACTION',
                    MONITOR: 'MONITORING',
                    CLOSE: 'CLOSED',
                }
                const to = map[decision]
                const attrs = {
                    risk: decided,
                    decision,
                    assessedAt: now,
                    nextReview: decision === 'MONITOR' ? nextReview : '',
                }
                const extra = []
                if (decision === 'EARLY_ACTION') {
                    // WHO Alert Issued — stage EARLY_ACTION + decision.
                    // Set notifiedAt for 7-1-7 notification milestone at alert time.
                    attrs.notifiedAt = sig.a.notifiedAt || now
                    for (const [code, on] of Object.entries(actChecks)) {
                        if (on) {
                            extra.push({
                                stage: 'action',
                                values: {
                                    actType: code,
                                    actStatus: 'PLANNED',
                                    actMandatory: 'true',
                                    actSector: sig.a.leadSector,
                                    actDescription: optLabel('actionType', code),
                                },
                            })
                        }
                    }
                }
                if (decision === 'CLOSE') {
                    attrs.closedAt = now
                    extra.push({
                        stage: 'closure',
                        values: {
                            closeReason,
                            closeNotes: justification,
                        },
                    })
                }
                if (!allowed(sig.a.stage, to) && sig.a.stage !== to) {
                    err(
                        `${optLabel('stage', sig.a.stage)} → ${optLabel('stage', to)}`
                    )
                    return false
                }
                await transition(sig, {
                    to,
                    stageEvent: { stage: 'risk', values },
                    extraEvents: extra,
                    rawEvents: era2 ? era2.events : [],
                    attrs,
                    moreAttrs: era2 ? era2.attrs : {},
                    action: 'RISK_' + decision,
                    reason: `${optLabel('risk', decided)} · ${justification}`,
                    decision,
                })
                toast(
                    i18n.t('Saved. Signal moved to {{stage}}.', {
                        stage: optLabel('stage', to),
                    }),
                    { success: true }
                )
                onDone()
                return true
            }}
        >
            <SingleSelectField
                label={i18n.t('Risk tools')}
                selected={tool}
                onChange={({ selected }) => setTool(selected)}
            >
                {selectOptions(optionItems('raTool'))}
            </SingleSelectField>

            <NoticeBox title={i18n.t('WHO risk pillars')}>
                {i18n.t(
                    'Assess Hazard, Exposure and Context. Overall characterization uses the highest pillar. Alert still requires an intervention decision.'
                )}
            </NoticeBox>
            <div
                style={{
                    marginTop: 8,
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                    gap: 12,
                }}
            >
                {[
                    ['hazard', i18n.t('Hazard')],
                    ['exposure', i18n.t('Exposure')],
                    ['context', i18n.t('Context')],
                ].map(([key, label]) => (
                    <SingleSelectField
                        key={key}
                        label={label}
                        selected={pillars[key] || ''}
                        onChange={({ selected }) =>
                            setPillars((p) => ({ ...p, [key]: selected }))
                        }
                        required
                    >
                        <SingleSelectOption value="" label="—" />
                        {PILLAR_LEVELS.map((lvl) => (
                            <SingleSelectOption
                                key={lvl}
                                value={lvl}
                                label={optLabel('risk', lvl)}
                            />
                        ))}
                    </SingleSelectField>
                ))}
            </div>
            {pillarsComplete(pillars) ? (
                <p className={classes.muted} style={{ marginTop: 4 }}>
                    {i18n.t('Overall characterization')}:{' '}
                    <RiskTag risk={characterizeRisk(pillars)} />
                </p>
            ) : null}

            {tool === 'QIRA' ? (
                <div style={{ marginTop: 12 }}>
                    {qiraProblems().length ? (
                        <NoticeBox warning title={i18n.t('QIRA rules replaced')}>
                            {i18n.t(
                                'Some saved QIRA scoring rules are not valid, so scoring uses the default QIRA rules. Ask an administrator to review Configuration → Risk.'
                            )}
                        </NoticeBox>
                    ) : null}
                    {qira.draft ? (
                        <NoticeBox warning title={i18n.t('QIRA')}>
                            {i18n.t('QIRA')}
                        </NoticeBox>
                    ) : null}
                    {qira.domains.map((d, di) => {
                        const skip = qiraSkipped(d, answers)
                        return (
                            <fieldset
                                key={d.code}
                                className={`${classes.domain} ${skip ? classes.domainSkipped : ''}`}
                            >
                                <legend>
                                    {di + 1}. {d[L] || d.en}
                                </legend>
                                {d.questions.map((q) => (
                                    <div key={q.code} style={{ marginBottom: 12 }}>
                                        <SingleSelectField
                                            label={q[L] || q.en}
                                            selected={
                                                answers[q.code] === 'SKIPPED'
                                                    ? ''
                                                    : answers[q.code] || ''
                                            }
                                            disabled={skip}
                                            onChange={({ selected }) =>
                                                setAns(q.code, selected)
                                            }
                                        >
                                            <SingleSelectOption
                                                value=""
                                                label="—"
                                            />
                                            {selectOptions(YNU)}
                                        </SingleSelectField>
                                        <TextAreaField
                                            label={i18n.t('Rationale')}
                                            value={rationale[q.code] || ''}
                                            rows={2}
                                            disabled={skip}
                                            onChange={({ value }) =>
                                                setRationale((r) => ({
                                                    ...r,
                                                    [q.code]: value,
                                                }))
                                            }
                                        />
                                        {q.guide || q.path ? (
                                            <div className={classes.qiraHelp}>
                                                {q.guide ? (
                                                    <>
                                                        <strong>
                                                            {i18n.t(
                                                                'Guiding questions'
                                                            )}
                                                        </strong>
                                                        <ul>
                                                            {(
                                                                q.guide[L] ||
                                                                q.guide.en ||
                                                                []
                                                            ).map((g) => (
                                                                <li key={g}>{g}</li>
                                                            ))}
                                                        </ul>
                                                    </>
                                                ) : null}
                                                {q.path ? (
                                                    <>
                                                        <strong>
                                                            {i18n.t(
                                                                'Algorithm path'
                                                            )}
                                                        </strong>
                                                        <p>
                                                            {q.path[L] ||
                                                                q.path.en}
                                                        </p>
                                                    </>
                                                ) : null}
                                            </div>
                                        ) : null}
                                    </div>
                                ))}
                            </fieldset>
                        )
                    })}
                    {computed?.guidance?.length ? (
                        <div className={classes.section}>
                            <h4>
                                {i18n.t('Proposed actions')} ·{' '}
                                {optLabel('risk', computed.risk)}
                            </h4>
                            <ul>
                                {computed.guidance.map((g, i) => (
                                    <li key={i}>
                                        {typeof g === 'string'
                                            ? g
                                            : g[L] || g.en}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    ) : null}
                </div>
            ) : null}

            {tool === 'BASIC' ? (
                <div className={classes.stack} style={{ marginTop: 12 }}>
                    {BASIC.map((q) => (
                        <SingleSelectField
                            key={q.code}
                            label={q[L] || q.en}
                            selected={answers[q.code] || ''}
                            onChange={({ selected }) =>
                                setAns(q.code, selected)
                            }
                        >
                            <SingleSelectOption value="" label="—" />
                            {q.options.map((o) => (
                                <SingleSelectOption
                                    key={o}
                                    value={o}
                                    label={
                                        o === 'YES'
                                            ? i18n.t('Yes')
                                            : o === 'NO'
                                              ? i18n.t('No')
                                              : optLabel('risk', o)
                                    }
                                />
                            ))}
                        </SingleSelectField>
                    ))}
                </div>
            ) : null}

            {tool !== 'QIRA' && tool !== 'BASIC' ? (
                <div className={classes.formGrid} style={{ marginTop: 12 }}>
                    {[1, 2, 3, 4, 5].length && (
                        <>
                            <SingleSelectField
                                label="Likelihood (1–5)"
                                selected={answers.likelihood || ''}
                                onChange={({ selected }) =>
                                    setAns('likelihood', selected)
                                }
                            >
                                <SingleSelectOption value="" label="—" />
                                {[1, 2, 3, 4, 5].map((n) => (
                                    <SingleSelectOption
                                        key={n}
                                        value={String(n)}
                                        label={String(n)}
                                    />
                                ))}
                            </SingleSelectField>
                            <SingleSelectField
                                label="Consequence (1–5)"
                                selected={answers.consequence || ''}
                                onChange={({ selected }) =>
                                    setAns('consequence', selected)
                                }
                            >
                                <SingleSelectOption value="" label="—" />
                                {[1, 2, 3, 4, 5].map((n) => (
                                    <SingleSelectOption
                                        key={n}
                                        value={String(n)}
                                        label={String(n)}
                                    />
                                ))}
                            </SingleSelectField>
                        </>
                    )}
                </div>
            ) : null}

            {computed ? (
                <div className={classes.riskResult}>
                    <span>{i18n.t('Computed risk')}: </span>
                    <RiskTag risk={computed.risk} />{' '}
                    <span className={classes.sub}>
                        {i18n.t('Driven by: {{d}}', {
                            d: (computed.drivers || []).join(', ') || '—',
                        })}
                    </span>
                </div>
            ) : null}

            <div className={classes.formGrid}>
                <SingleSelectField
                    label={i18n.t('Decided risk')}
                    selected={decided}
                    onChange={({ selected }) => {
                        setTouched(true)
                        setDecided(selected)
                    }}
                    required
                >
                    <SingleSelectOption value="" label="—" />
                    {selectOptions(optionItems('risk'))}
                </SingleSelectField>
                <SingleSelectField
                    label={i18n.t('Confidence')}
                    selected={confidence}
                    onChange={({ selected }) => setConfidence(selected)}
                    required
                >
                    <SingleSelectOption value="" label="—" />
                    {selectOptions(optionItems('confidence'))}
                </SingleSelectField>
            </div>

            {showOverride ? (
                <TextAreaField
                    label={i18n.t('Override justification')}
                    value={override}
                    rows={2}
                    required
                    onChange={({ value }) => setOverride(value)}
                />
            ) : null}

            {!pre ? (
                <>
                    <NoticeBox title={i18n.t('WHO Alert gate')}>
                        {i18n.t(
                            'After risk assessment: Issue an Alert only if an intervention is required. Otherwise choose Monitor / re-evaluate, or Discard / close.'
                        )}
                    </NoticeBox>
                    <SingleSelectField
                        label={i18n.t('Decision')}
                        selected={decision}
                        onChange={({ selected }) => {
                            setDecision(selected)
                            setInterventionAck(false)
                        }}
                        required
                    >
                        <SingleSelectOption value="" label="—" />
                        {optionItems('decision').map((o) => (
                            <SingleSelectOption
                                key={o.value}
                                value={o.value}
                                label={optLabel('decision', o.value)}
                            />
                        ))}
                    </SingleSelectField>
                    {decision === 'MONITOR' ? (
                        <InputField
                            type="date"
                            label={i18n.t('Next review date')}
                            value={nextReview}
                            onChange={({ value }) => setNextReview(value)}
                            required
                        />
                    ) : null}
                    {decision === 'EARLY_ACTION' ? (
                        <div className={classes.checks}>
                            <Checkbox
                                checked={interventionAck}
                                dense
                                label={i18n.t(
                                    'Intervention is required (investigation, control measures, and/or risk communication) — issue WHO Alert'
                                )}
                                onChange={({ checked }) =>
                                    setInterventionAck(!!checked)
                                }
                            />
                            <div className={classes.k}>
                                {i18n.t('Proposed actions')}
                            </div>
                            {(computed?.actions || []).map((code) => (
                                <Checkbox
                                    key={code}
                                    checked={!!actChecks[code]}
                                    label={optLabel('actionType', code)}
                                    onChange={({ checked }) =>
                                        setActChecks((a) => ({
                                            ...a,
                                            [code]: checked,
                                        }))
                                    }
                                />
                            ))}
                        </div>
                    ) : null}
                    {decision === 'CLOSE' ? (
                        <SingleSelectField
                            label={i18n.t('Close')}
                            selected={closeReason}
                            onChange={({ selected }) =>
                                setCloseReason(selected)
                            }
                            required
                        >
                            {selectOptions(optionItems('closeReason'))}
                        </SingleSelectField>
                    ) : null}
                </>
            ) : null}

            <TextAreaField
                label={i18n.t('Justification')}
                value={justification}
                rows={3}
                required
                onChange={({ value }) => setJustification(value)}
            />

            <div className={classes.formGrid}>
                <MultiSelectField
                    label={i18n.t('Participating sectors')}
                    selected={sectors}
                    onChange={({ selected }) => setSectors(selected)}
                >
                    {optionItems('sector').map((o) => (
                        <MultiSelectOption
                            key={o.value}
                            value={o.value}
                            label={o.label}
                        />
                    ))}
                </MultiSelectField>
                <Checkbox
                    checked={ihr}
                    label={i18n.t('Consider IHR notification')}
                    onChange={({ checked }) => setIhr(checked)}
                />
            </div>
        </FormModal>
    )
}
