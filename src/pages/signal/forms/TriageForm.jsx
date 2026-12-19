import i18n from '@dhis2/d2-i18n'
import {
    InputField,
    NoticeBox,
    SingleSelectField,
    SingleSelectOption,
    TextAreaField,
} from '@dhis2/ui'
import { useEffect, useState } from 'react'
import { selectOptions, userOptions } from '../../../app/shared.jsx'
import { cfg } from '../../../domain/config.js'
import { OPTION_CODES } from '../../../domain/ids.js'
import { optLabel } from '../../../domain/options.js'
import { MASKED_REPORT, restrictedView } from '../../../domain/restricted.js'
import { S, findDuplicates, findDuplicatesAsync, loadSignal, lookupSignalByKey } from '../../../domain/store.js'
import { localDateInput, utcStamp } from '../../../domain/time.js'
import {
    logPart,
    newEventPart,
    relationship,
    transition,
} from '../../../domain/workflow.js'
import { defLabel, lang, lastOf, optionItems } from '../helpers.js'
import classes from '../SignalPage.module.css'
import { useSignalUsers } from '../users.js'
import { FormModal } from './FormModal.jsx'

export function TriageForm({ sig, onClose, onDone, toast }) {
    const isIbs = sig.a.method === 'IBS'
    const outcomes = OPTION_CODES.triageOutcome.filter(
        (o) => o !== 'DATA_ERROR' || isIbs
    )
    const users = useSignalUsers()
    const [outcome, setOutcome] = useState('')
    const [notes, setNotes] = useState('')
    const [owner, setOwner] = useState(sig.a.owner || S.me?.username || '')
    const [priority, setPriority] = useState(sig.a.priority || 'MEDIUM')
    const [definition, setDefinition] = useState('')
    const [dupOf, setDupOf] = useState('')
    const [dupKey, setDupKey] = useState('')
    const [discard, setDiscard] = useState('')
    const [due, setDue] = useState(localDateInput(new Date(Date.now() + 864e5)))

    // G-13: candidates come from the loaded signals at once, then from a server read when the full set is not loaded.
    const dupQuery = {
        id: sig.id,
        hazard: sig.a.hazard,
        orgUnit: sig.orgUnit,
        onset: sig.a.onset,
        detectedAt: sig.a.detectedAt,
        title: sig.a.title,
        method: sig.a.method,
        ibsKey: sig.a.ibsKey,
    }
    const [cands, setCands] = useState(() => findDuplicates(dupQuery))
    useEffect(() => {
        let off = false
        findDuplicatesAsync(dupQuery)
            .then((c) => {
                if (!off) {setCands(c)}
            })
            .catch((e) => console.warn('duplicate candidates', e))
        return () => {
            off = true
        }
    }, [sig.id])

    const defs = (cfg().definitions || []).map((d) => ({
        value: d.code,
        label: d[lang()] || d.en,
    }))

    return (
        <FormModal
            title={`${i18n.t('Triage signal')} · ${sig.a.key}`}
            onClose={onClose}
            onSubmit={async (err) => {
                if (!outcome) {
                    err(i18n.t('Triage outcome'))
                    return false
                }
                if (outcome === 'ADVANCE' && (!owner || !priority)) {
                    err(i18n.t('Missing information'))
                    return false
                }
                if (outcome === 'NOT_RELEVANT' && !discard) {
                    err(i18n.t('Discard reason'))
                    return false
                }
                if (outcome === 'MORE_INFO' && !due) {
                    err(i18n.t('Follow-up due date'))
                    return false
                }

                const now = utcStamp()
                const values = {
                    triageOutcome: outcome,
                    triageNotes: notes,
                    triageDefinition: definition,
                    triageDiscard: discard,
                    triageDue: due,
                }
                let to = 'TRIAGE'
                let attrs = {}
                let rels

                if (outcome === 'ADVANCE') {
                    // WHO: triage yields a Signal → verification. Do not set
                    // notifiedAt here (7-1-7 notify ≠ WHO Alert Issued).
                    to = 'VERIFICATION'
                    attrs = { owner, priority, triagedAt: now }
                }
                if (outcome === 'NOT_RELEVANT' || outcome === 'DATA_ERROR') {
                    to = 'DISCARDED'
                    attrs = { triagedAt: now, closedAt: now }
                    if (outcome === 'DATA_ERROR') {values.triageDiscard = 'DATA_ERROR'}
                }
                if (outcome === 'MORE_INFO') {to = 'TRIAGE'}

                if (outcome === 'DUPLICATE') {
                    const key = (dupKey || dupOf || '').trim()
                    const orig = await lookupSignalByKey(key)
                    if (!orig) {
                        err(`${i18n.t('Duplicate of')}: ${key || '?'}`)
                        return false
                    }
                    if (orig.id === sig.id) {
                        err('≠ ' + sig.a.key)
                        return false
                    }
                    values.triageDuplicateOf = key
                    values.triageDiscard = 'DUPLICATE'
                    to = 'DUPLICATE'
                    attrs = {
                        duplicateOf: key,
                        triagedAt: now,
                        closedAt: now,
                    }
                    rels = [relationship('duplicateOf', sig.id, orig.id)]
                    // R-07: closing the duplicate, the link, and merging its report into the original
                    // (source report, source count, log) go in one import.
                    const intake = lastOf(sig, 'intake') || { v: {} }
                    const dupRv = restrictedView(sig)
                    const dupWho = [dupRv.reporterName, dupRv.reporterPhone]
                        .filter(Boolean)
                        .join(' / ')
                    const origFull = await loadSignal(orig.id)
                    // One import for both signals: if the original can't be updated (e.g. no write access to it),
                    // nothing is saved and the user is told why, instead of closing the duplicate alone.
                    try {
                    await transition(sig, {
                        to,
                        stageEvent: { stage: 'triage', values },
                        attrs,
                        action: 'TRIAGE_' + outcome,
                        reason: notes,
                        relationships: rels,
                        others: [
                            {
                                sig: origFull,
                                attrs: {
                                    sourceCount:
                                        (Number(origFull.a.sourceCount) || 1) +
                                        (Number(sig.a.sourceCount) || 1),
                                },
                                events: [
                                    newEventPart(origFull, 'sourceReport', {
                                        srcChannel: sig.a.source,
                                        srcText: dupRv.restrictedSig
                                            ? MASKED_REPORT
                                            : `${sig.a.title}\n\n${intake.v.report || ''}`,
                                        srcFromSignal: sig.a.key,
                                    }),
                                    ...(dupWho || dupRv.title
                                        ? [
                                              newEventPart(origFull, 'restricted', {
                                                  rdKind: 'SOURCE',
                                                  srcReporter: dupWho,
                                                  ...(dupRv.title
                                                      ? {
                                                            rdTitle: dupRv.title,
                                                            rdReport: dupRv.report || '',
                                                        }
                                                      : {}),
                                              }),
                                          ]
                                        : []),
                                    logPart(origFull, 'DUPLICATE_MERGED', sig.a.key),
                                ],
                            },
                        ],
                    })
                    } catch (e) {
                        err(
                            i18n.t(
                                'Not saved: {{key}} could not be updated, so this report was not marked as its duplicate. Check that you can edit {{key}}. ({{error}})',
                                { key: orig.a.key, error: e.message || String(e) }
                            )
                        )
                        return false
                    }
                    toast(
                        i18n.t('Saved. Signal moved to {{stage}}.', {
                            stage: optLabel('stage', to),
                        }),
                        { success: true }
                    )
                    onDone()
                    return true
                }

                const fullT = await transition(sig, {
                    to,
                    stageEvent: { stage: 'triage', values },
                    attrs,
                    action: 'TRIAGE_' + outcome,
                    reason:
                        notes ||
                        optLabel('discardReason', values.triageDiscard),
                })
                if (outcome === 'ADVANCE' && (cfg().ai || {}).autoAtTriage) {
                    import('../../../domain/enrich.js')
                        .then((m) => m.runEnrichment(fullT, { useAi: true }))
                        .then(() =>
                            toast(i18n.t('Enrichment saved on the signal.'), {
                                success: true,
                            })
                        )
                        .catch((e) => console.warn('auto enrichment', e))
                }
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
            {isIbs ? (
                <NoticeBox title={i18n.t('IBS threshold rule')}>
                    {i18n.t('IBS threshold rule')}
                </NoticeBox>
            ) : null}
            <div className={classes.stack} style={{ marginTop: 12 }}>
                <SingleSelectField
                    label={i18n.t('Triage outcome')}
                    selected={outcome}
                    onChange={({ selected }) => setOutcome(selected)}
                    required
                >
                    <SingleSelectOption value="" label="—" />
                    {selectOptions(optionItems('triageOutcome', outcomes))}
                </SingleSelectField>

                {outcome === 'ADVANCE' ? (
                    <div className={classes.formGrid}>
                        <SingleSelectField
                            label={i18n.t('Owner')}
                            selected={owner}
                            onChange={({ selected }) => setOwner(selected)}
                            required
                        >
                            {userOptions(users)}
                        </SingleSelectField>
                        <SingleSelectField
                            label={i18n.t('Priority')}
                            selected={priority}
                            onChange={({ selected }) => setPriority(selected)}
                            required
                        >
                            {selectOptions(optionItems('priority'))}
                        </SingleSelectField>
                        <div className={classes.span2}>
                            <SingleSelectField
                                label={i18n.t('Signal definition')}
                                selected={definition}
                                onChange={({ selected }) =>
                                    setDefinition(selected)
                                }
                            >
                                <SingleSelectOption value="" label="—" />
                                {selectOptions(defs)}
                            </SingleSelectField>
                        </div>
                    </div>
                ) : null}

                {outcome === 'DUPLICATE' ? (
                    <div className={classes.stack}>
                        {cands.length ? (
                            <SingleSelectField
                                label={i18n.t('Duplicate of')}
                                selected={dupOf}
                                onChange={({ selected }) => setDupOf(selected)}
                            >
                                <SingleSelectOption value="" label="—" />
                                {cands.map(({ s }) => (
                                    <SingleSelectOption
                                        key={s.id}
                                        value={s.a.key}
                                        label={`${s.a.key} – ${s.a.title || optLabel('hazard', s.a.hazard)}`}
                                    />
                                ))}
                            </SingleSelectField>
                        ) : null}
                        <InputField
                            label={
                                i18n.t('Duplicate of') +
                                (cands.length ? ' (other)' : '')
                            }
                            value={dupKey}
                            placeholder="SIG-…"
                            onChange={({ value }) => setDupKey(value)}
                        />
                    </div>
                ) : null}

                {outcome === 'NOT_RELEVANT' ? (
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

                {outcome === 'MORE_INFO' ? (
                    <InputField
                        type="date"
                        label={i18n.t('Follow-up due date')}
                        value={due}
                        onChange={({ value }) => setDue(value)}
                        required
                    />
                ) : null}

                {outcome === 'DATA_ERROR' ? (
                    <p className={classes.muted}>{defLabel('')}</p>
                ) : null}

                <TextAreaField
                    label={i18n.t('Notes')}
                    value={notes}
                    rows={3}
                    onChange={({ value }) => setNotes(value)}
                />
            </div>
        </FormModal>
    )
}
