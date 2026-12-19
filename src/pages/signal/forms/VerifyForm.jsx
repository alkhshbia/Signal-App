import i18n from '@dhis2/d2-i18n'
import {
    Checkbox,
    InputField,
    NoticeBox,
    SingleSelectField,
    SingleSelectOption,
    TextAreaField,
} from '@dhis2/ui'
import { useEffect, useMemo, useState } from 'react'
import { selectOptions, CountField } from '../../../app/shared.jsx'
import { cfg } from '../../../domain/config.js'
import {
    VERIFY_CHECKS,
    loadVerifyChecklist,
    saveVerifyChecklist,
} from '../../../domain/ewarStore.js'
import { optLabel } from '../../../domain/options.js'
import { localDateInput, utcStamp } from '../../../domain/time.js'
import { transition } from '../../../domain/workflow.js'
import { lang, lastOf, optionItems } from '../helpers.js'
import classes from '../SignalPage.module.css'
import { FormModal } from './FormModal.jsx'

const YN = [
    { value: 'true', label: i18n.t('Yes') },
    { value: 'false', label: i18n.t('No') },
]

export function VerifyForm({ sig, onClose, onDone, toast, onNotifySector }) {
    const isIbs = sig.a.method === 'IBS'
    const [q1, setQ1] = useState('')
    const [q2, setQ2] = useState('')
    const [q3, setQ3] = useState('')
    const [outcome, setOutcome] = useState('')
    const [method, setMethod] = useState(isIbs ? 'DATA_CHECK' : '')
    const [cases, setCases] = useState(sig.a.cases || '')
    const [deaths, setDeaths] = useState(sig.a.deaths || '')
    const [definition, setDefinition] = useState(
        (lastOf(sig, 'triage') || { v: {} }).v.triageDefinition ||
            (lastOf(sig, 'intake') || { v: {} }).v.signalDefinition ||
            ''
    )
    const [discard, setDiscard] = useState('')
    const [due, setDue] = useState(localDateInput(new Date(Date.now() + 864e5)))
    const [notes, setNotes] = useState('')
    const [reqSector, setReqSector] = useState('')
    const [verifStart, setVerifStart] = useState(localDateInput())
    const [verifEnd, setVerifEnd] = useState(localDateInput())
    const [casesMale, setCasesMale] = useState('')
    const [casesFemale, setCasesFemale] = useState('')
    const [casesUnder5, setCasesUnder5] = useState('')
    const [deathsMale, setDeathsMale] = useState('')
    const [deathsFemale, setDeathsFemale] = useState('')
    const [deathsUnder5, setDeathsUnder5] = useState('')
    const [exposureNotes, setExposureNotes] = useState('')
    const [checks, setChecks] = useState({})
    useEffect(() => {
        loadVerifyChecklist(sig.id)
            .then(setChecks)
            .catch(() => setChecks({}))
    }, [sig.id])
    const [reVerifyAt, setReVerifyAt] = useState(
        localDateInput(new Date(Date.now() + 3 * 864e5))
    )

    const outcomeList = useMemo(() => {
        const all =
            q1 === 'true' && q2 === 'true' && (q3 === 'true' || isIbs)
        if (all) {
            return ['TRUE', 'INSUFFICIENT']
        }
        if (q1 === 'false') {
            return ['FALSE', 'INSUFFICIENT']
        }
        return ['INSUFFICIENT', 'FALSE']
    }, [q1, q2, q3, isIbs])

    const outcomeLabel = (o) => {
        return optLabel('verifOutcome', o)
    }

    const defs = (cfg().definitions || []).map((d) => ({
        value: d.code,
        label: d[lang()] || d.en,
    }))

    return (
        <FormModal
            large
            title={`${i18n.t('Verify signal')} · ${sig.a.key}`}
            onClose={onClose}
            onSubmit={async (err) => {
                if (!q1 || !q2 || (!isIbs && !q3) || !outcome || !method || !notes) {
                    err(i18n.t('Missing information'))
                    return false
                }
                if (
                    outcome === 'TRUE' &&
                    VERIFY_CHECKS.some((c) => !checks[c.id])
                ) {
                    err(i18n.t('Complete the verification checklist'))
                    return false
                }
                if (outcome === 'FALSE' && !discard) {
                    err(i18n.t('Discard reason'))
                    return false
                }
                if (
                    outcome === 'INSUFFICIENT' &&
                    !due &&
                    !reVerifyAt
                ) {
                    err(i18n.t('Follow-up due date'))
                    return false
                }
                const now = utcStamp()
                const values = {
                    q1,
                    q2,
                    q3: isIbs ? '' : q3,
                    verifOutcome: outcome,
                    verifMethod: method,
                    verifDefinition: definition,
                    verifNotes: notes,
                    verifDiscard: discard,
                    verifDue: due || reVerifyAt,
                    verifReVerifyAt: reVerifyAt || due,
                    verifCases: cases,
                    verifDeaths: deaths,
                    verifStartedAt: verifStart,
                    verifEndedAt: verifEnd,
                    verifCasesMale: casesMale,
                    verifCasesFemale: casesFemale,
                    verifCasesUnder5: casesUnder5,
                    verifDeathsMale: deathsMale,
                    verifDeathsFemale: deathsFemale,
                    verifDeathsUnder5: deathsUnder5,
                    verifExposure: exposureNotes,
                }
                let to = 'VERIFICATION'
                const attrs = { cases, deaths }
                if (outcome === 'TRUE') {
                    to = 'RISK_ASSESSMENT'
                    attrs.verifiedAt = now
                }
                if (outcome === 'FALSE') {
                    to = 'DISCARDED'
                    attrs.closedAt = now
                }
                // B-02: insufficient information keeps the signal in VERIFICATION with a due date;
                // only a verified signal becomes an Event (WHO chain).
                await saveVerifyChecklist(sig.id, checks)
                await transition(sig, {
                    to,
                    stageEvent: { stage: 'verification', values },
                    attrs,
                    action: 'VERIFY_' + outcome,
                    reason: notes,
                })
                toast(
                    i18n.t('Saved. Signal moved to {{stage}}.', {
                        stage: optLabel('stage', to),
                    }),
                    { success: true }
                )
                onDone()
                if (reqSector && onNotifySector) {
                    onNotifySector({ templateId: 'tpl_sector', sector: reqSector })
                }
                return true
            }}
        >
            <NoticeBox title={i18n.t('WHO verification gate')}>
                {i18n.t(
                    'Verified → Event. Unsure → monitor and seek more information. Not verified → discard with reason.'
                )}
            </NoticeBox>
            <div style={{ marginTop: 12 }}>
                <strong>{i18n.t('Verification checklist')}</strong>
                {VERIFY_CHECKS.map((c) => (
                    <Checkbox
                        key={c.id}
                        label={i18n.t(c.label)}
                        checked={!!checks[c.id]}
                        onChange={({ checked }) =>
                            setChecks((prev) => ({ ...prev, [c.id]: checked }))
                        }
                    />
                ))}
            </div>
            <div className={classes.formGrid} style={{ marginTop: 12 }}>
                <InputField
                    type="date"
                    label={i18n.t('Verification started')}
                    value={verifStart}
                    onChange={({ value }) => setVerifStart(value)}
                />
                <InputField
                    type="date"
                    label={i18n.t('Verification ended')}
                    value={verifEnd}
                    onChange={({ value }) => setVerifEnd(value)}
                />
                <SingleSelectField
                    label={i18n.t('Q1. Is the signal true?')}
                    selected={q1}
                    onChange={({ selected }) => {
                        setQ1(selected)
                        setOutcome('')
                    }}
                    required
                >
                    <SingleSelectOption value="" label="—" />
                    {selectOptions(YN)}
                </SingleSelectField>
                <SingleSelectField
                    label={i18n.t(
                        'Q2. Has a credible source reported it (or two independent sources)?'
                    )}
                    selected={q2}
                    onChange={({ selected }) => {
                        setQ2(selected)
                        setOutcome('')
                    }}
                    required
                >
                    <SingleSelectOption value="" label="—" />
                    {selectOptions(YN)}
                </SingleSelectField>
                {!isIbs ? (
                    <SingleSelectField
                        label={i18n.t(
                            'Q3. Does it meet at least one signal definition?'
                        )}
                        selected={q3}
                        onChange={({ selected }) => {
                            setQ3(selected)
                            setOutcome('')
                        }}
                        required
                    >
                        <SingleSelectOption value="" label="—" />
                        {selectOptions(YN)}
                    </SingleSelectField>
                ) : null}
                <SingleSelectField
                    label={i18n.t('Verification outcome')}
                    selected={outcome}
                    onChange={({ selected }) => setOutcome(selected)}
                    required
                >
                    <SingleSelectOption value="" label="—" />
                    {outcomeList.map((o) => (
                        <SingleSelectOption
                            key={o}
                            value={o}
                            label={outcomeLabel(o)}
                        />
                    ))}
                </SingleSelectField>
                <SingleSelectField
                    label={i18n.t('Verification method')}
                    selected={method}
                    onChange={({ selected }) => setMethod(selected)}
                    required
                >
                    <SingleSelectOption value="" label="—" />
                    {selectOptions(optionItems('verifMethod'))}
                </SingleSelectField>
                <CountField
                    label={i18n.t('Cases')}
                    value={cases}
                    onChange={setCases}
                />
                <CountField
                    label={i18n.t('Deaths')}
                    value={deaths}
                    onChange={setDeaths}
                />
                <CountField
                    label={i18n.t('Cases (male)')}
                    value={casesMale}
                    onChange={setCasesMale}
                />
                <CountField
                    label={i18n.t('Cases (female)')}
                    value={casesFemale}
                    onChange={setCasesFemale}
                />
                <CountField
                    label={i18n.t('Cases under 5 years')}
                    value={casesUnder5}
                    onChange={setCasesUnder5}
                />
                <CountField
                    label={i18n.t('Deaths (male)')}
                    value={deathsMale}
                    onChange={setDeathsMale}
                />
                <CountField
                    label={i18n.t('Deaths (female)')}
                    value={deathsFemale}
                    onChange={setDeathsFemale}
                />
                <CountField
                    label={i18n.t('Deaths under 5 years')}
                    value={deathsUnder5}
                    onChange={setDeathsUnder5}
                />
            </div>

            {outcome === 'TRUE' ? (
                <SingleSelectField
                    label={i18n.t('Signal definition')}
                    selected={definition}
                    onChange={({ selected }) => setDefinition(selected)}
                    required={q3 === 'true'}
                >
                    <SingleSelectOption value="" label="—" />
                    {selectOptions(defs)}
                </SingleSelectField>
            ) : null}
            {outcome === 'FALSE' ? (
                <SingleSelectField
                    label={i18n.t('Discard reason')}
                    selected={discard}
                    onChange={({ selected }) => setDiscard(selected)}
                    required
                >
                    <SingleSelectOption value="" label="—" />
                    {selectOptions(optionItems('discardReason'))}
                </SingleSelectField>
            ) : null}
            {outcome === 'INSUFFICIENT' ? (
                <>
                    <InputField
                        type="date"
                        label={i18n.t('Follow-up due date')}
                        value={due}
                        onChange={({ value }) => setDue(value)}
                        required
                    />
                    <InputField
                        type="date"
                        label={i18n.t('Anticipated re-verification date')}
                        value={reVerifyAt}
                        onChange={({ value }) => setReVerifyAt(value)}
                    />
                </>
            ) : null}

            <TextAreaField
                label={i18n.t('Verification rationale / notes')}
                value={notes}
                rows={3}
                required
                onChange={({ value }) => setNotes(value)}
            />
            <TextAreaField
                label={i18n.t('Exposures / context (WHO signal log)')}
                value={exposureNotes}
                rows={2}
                onChange={({ value }) => setExposureNotes(value)}
            />
            <SingleSelectField
                label={i18n.t(
                    'Request confirmation from another sector (notify)'
                )}
                selected={reqSector}
                onChange={({ selected }) => setReqSector(selected)}
            >
                <SingleSelectOption value="" label="—" />
                {selectOptions(optionItems('sector'))}
            </SingleSelectField>
        </FormModal>
    )
}
