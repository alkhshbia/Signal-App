import i18n from '@dhis2/d2-i18n'
import {
    Checkbox,
    InputField,
    SingleSelectField,
    SingleSelectOption,
    TextAreaField,
} from '@dhis2/ui'
import { useState } from 'react'
import { selectOptions } from '../../../app/shared.jsx'
import { optLabel } from '../../../domain/options.js'
import { ACTION_TO_ERA, eraLabel } from '../../../domain/s717.js'
import { localDateInput , utcStamp } from '../../../domain/time.js'
import {
    commitChanges,
    logPart,
    newEventPart,
    responseMilestones,
    updateEventPart,
} from '../../../domain/workflow.js'
import { eraPlan, eraToRevert, optionItems } from '../helpers.js'
import classes from '../SignalPage.module.css'
import { FormModal } from './FormModal.jsx'

export function ActionForm({ sig, ev, onClose, onDone, toast }) {
    const v0 = ev
        ? ev.v
        : {
              actStatus: 'PLANNED',
              actMandatory: 'true',
              actSector: sig.a.leadSector,
          }
    const [actType, setActType] = useState(v0.actType || '')
    const [actStatus, setActStatus] = useState(v0.actStatus || 'PLANNED')
    const [actDescription, setActDescription] = useState(
        v0.actDescription || ''
    )
    const [actResponsible, setActResponsible] = useState(
        v0.actResponsible || ''
    )
    const [actSector, setActSector] = useState(v0.actSector || '')
    const [actDue, setActDue] = useState(v0.actDue || '')
    const [actCompleted, setActCompleted] = useState(v0.actCompleted || '')
    const [actMandatory, setActMandatory] = useState(
        v0.actMandatory === 'true'
    )

    return (
        <FormModal
            title={`${ev ? i18n.t('Edit') : i18n.t('Add early action')} · ${sig.a.key}`}
            onClose={onClose}
            onSubmit={async (err) => {
                if (!actType || !actStatus || !actDescription) {
                    err(i18n.t('Missing information'))
                    return false
                }
                const v = {
                    actType,
                    actStatus,
                    actDescription,
                    actResponsible,
                    actSector,
                    actDue,
                    actCompleted,
                    actMandatory: actMandatory ? 'true' : 'false',
                }
                if (v.actStatus === 'COMPLETED' && !v.actCompleted) {
                    v.actCompleted = localDateInput()
                }
                // R-07: the action, its log, the response milestone and any ERA change go in one import.
                const events = [
                    ev
                        ? updateEventPart(sig, ev, v, false)
                        : newEventPart(sig, 'action', v),
                    logPart(
                        sig,
                        'ACTION_' + (ev ? 'UPDATED' : 'ADDED'),
                        `${optLabel('actionType', v.actType)}: ${optLabel('actionStatus', v.actStatus)}`
                    ),
                ]
                const attrs = {}
                if (
                    ['IN_PROGRESS', 'COMPLETED'].includes(v.actStatus) &&
                    !sig.a.responseStartAt
                ) {
                    attrs.responseStartAt = utcStamp()
                    events.push(logPart(sig, 'RESPONSE_MILESTONE', v.actStatus))
                }
                // R-12: responseDoneAt comes only from the 7-1-7 rule (set with the ERA record).
                const era = ACTION_TO_ERA[v.actType]
                const undo = eraToRevert(sig, ev, v, ACTION_TO_ERA)
                const plan = eraPlan(sig, [
                    undo
                        ? {
                              n: undo,
                              done: false,
                              why: `${optLabel('actionType', ev.v.actType)}: ${optLabel('actionStatus', v.actStatus)}`,
                          }
                        : null,
                    v.actStatus === 'COMPLETED' && era
                        ? {
                              n: era,
                              done: true,
                              date: v.actCompleted,
                              why: optLabel('actionType', v.actType),
                          }
                        : null,
                ])
                if (plan) {
                    events.push(...plan.events)
                    Object.assign(attrs, plan.attrs)
                }
                const full = await commitChanges(sig, { attrs, events })
                const eraNote =
                    v.actStatus === 'COMPLETED' && era
                        ? ` · ERA${era} ${eraLabel(era, true)}`
                        : ''
                const done = responseMilestones(full).allDone
                toast(
                    (done
                        ? i18n.t(
                              'Early response complete: all seven actions are done or not applicable. Reassess the risk, or record the review and close.'
                          )
                        : i18n.t('Saved.')) + eraNote,
                    { success: true }
                )
                onDone()
                return true
            }}
        >
            <div className={classes.formGrid}>
                <SingleSelectField
                    label={i18n.t('Action type')}
                    selected={actType}
                    onChange={({ selected }) => setActType(selected)}
                    required
                >
                    <SingleSelectOption value="" label="—" />
                    {selectOptions(optionItems('actionType'))}
                </SingleSelectField>
                <SingleSelectField
                    label={i18n.t('Status')}
                    selected={actStatus}
                    onChange={({ selected }) => {
                        setActStatus(selected)
                        if (selected === 'COMPLETED' && !actCompleted) {
                            setActCompleted(localDateInput())
                        }
                    }}
                    required
                >
                    {selectOptions(optionItems('actionStatus'))}
                </SingleSelectField>
                <div className={classes.span2}>
                    <TextAreaField
                        label={i18n.t('Description')}
                        value={actDescription}
                        rows={2}
                        required
                        onChange={({ value }) => setActDescription(value)}
                    />
                </div>
                <InputField
                    label={i18n.t('Responsible team / person')}
                    value={actResponsible}
                    onChange={({ value }) => setActResponsible(value)}
                />
                <SingleSelectField
                    label={i18n.t('Sector')}
                    selected={actSector}
                    onChange={({ selected }) => setActSector(selected)}
                >
                    <SingleSelectOption value="" label="—" />
                    {selectOptions(optionItems('sector'))}
                </SingleSelectField>
                <InputField
                    type="date"
                    label={i18n.t('Due')}
                    value={actDue}
                    onChange={({ value }) => setActDue(value)}
                />
                <InputField
                    type="date"
                    label={i18n.t('Completed')}
                    value={actCompleted}
                    onChange={({ value }) => setActCompleted(value)}
                />
                <div className={classes.span2}>
                    <Checkbox
                        checked={actMandatory}
                        label={i18n.t('Mandatory for early response')}
                        onChange={({ checked }) => setActMandatory(checked)}
                    />
                </div>
            </div>
        </FormModal>
    )
}
