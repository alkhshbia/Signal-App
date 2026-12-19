import i18n from '@dhis2/d2-i18n'
import { InputField, SingleSelectField, TextAreaField } from '@dhis2/ui'
import { useState } from 'react'
import { selectOptions } from '../../../app/shared.jsx'
import { optLabel } from '../../../domain/options.js'
import { utcStamp } from '../../../domain/time.js'
import { allowed, transition } from '../../../domain/workflow.js'
import { optionItems } from '../helpers.js'
import classes from '../SignalPage.module.css'
import { FormModal } from './FormModal.jsx'

export function CloseForm({ sig, admin = false, onClose, onDone, toast }) {
    const [closeReason, setCloseReason] = useState(
        admin
            ? 'ADMIN'
            : sig.a.decision === 'CLOSE'
              ? 'NO_RISK'
              : 'CONTROLLED'
    )
    const [closeNotes, setCloseNotes] = useState('')
    const [finalClass, setFinalClass] = useState('')
    const [earWell, setEarWell] = useState('')
    const [earBottlenecks, setEarBottlenecks] = useState('')

    return (
        <FormModal
            destructive
            submitLabel={i18n.t('Close signal')}
            title={`${i18n.t('Close signal')} · ${sig.a.key}`}
            onClose={onClose}
            onSubmit={async (err) => {
                if (!closeReason || !closeNotes) {
                    err(i18n.t('Missing information'))
                    return false
                }
                if (!admin && !allowed(sig.a.stage, 'CLOSED')) {
                    err(
                        i18n.t(
                            'Close needs a Close decision or all mandatory actions completed.'
                        )
                    )
                    return false
                }
                const now = utcStamp()
                const v = {
                    closeReason,
                    closeNotes,
                    finalClass,
                    earWell,
                    earBottlenecks,
                }
                await transition(sig, {
                    to: 'CLOSED',
                    stageEvent: { stage: 'closure', values: v },
                    attrs: { closedAt: now },
                    action: admin ? 'ADMIN_CLOSE' : 'CLOSE',
                    reason: `${optLabel('closeReason', closeReason)} · ${closeNotes}`,
                })
                toast(
                    i18n.t('Saved. Signal moved to {{stage}}.', {
                        stage: optLabel('stage', 'CLOSED'),
                    }),
                    { success: true }
                )
                onDone()
                return true
            }}
        >
            <div className={classes.stack}>
                <SingleSelectField
                    label={i18n.t('Close')}
                    selected={closeReason}
                    onChange={({ selected }) => setCloseReason(selected)}
                    required
                >
                    {selectOptions(optionItems('closeReason'))}
                </SingleSelectField>
                <TextAreaField
                    label={i18n.t('Notes')}
                    value={closeNotes}
                    rows={3}
                    required
                    onChange={({ value }) => setCloseNotes(value)}
                />
                <InputField
                    label={i18n.t('Final classification')}
                    value={finalClass}
                    onChange={({ value }) => setFinalClass(value)}
                />
                <TextAreaField
                    label={i18n.t('Early action review: what went well')}
                    value={earWell}
                    rows={2}
                    onChange={({ value }) => setEarWell(value)}
                />
                <TextAreaField
                    label={i18n.t('Early action review: bottlenecks')}
                    value={earBottlenecks}
                    rows={2}
                    onChange={({ value }) => setEarBottlenecks(value)}
                />
            </div>
        </FormModal>
    )
}
