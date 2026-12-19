import i18n from '@dhis2/d2-i18n'
import { SingleSelectField, SingleSelectOption, TextAreaField } from '@dhis2/ui'
import { useState } from 'react'
import { selectOptions, userOptions } from '../app/shared.jsx'
import { bulkReassign } from '../domain/bulkAssign.js'
import { FormModal } from './signal/forms/FormModal.jsx'
import { optionItems } from './signal/helpers.js'
import classes from './signal/SignalPage.module.css'
import { useSignalUsers } from './signal/users.js'

/** B-01a: reassign the selected signals in one step. `signals` are open signals the user may assign. */
export function BulkAssignForm({ signals, skipped = 0, onClose, onDone, onWritten, toast }) {
    const users = useSignalUsers()
    const [owner, setOwner] = useState('')
    const [priority, setPriority] = useState('')
    const [reason, setReason] = useState('')

    return (
        <FormModal
            title={i18n.t('Reassign {{n}} signals', { n: signals.length })}
            onClose={onClose}
            submitLabel={i18n.t('Reassign')}
            onSubmit={async (err) => {
                if (!owner || !reason.trim()) {
                    err(i18n.t('Missing information'))
                    return false
                }
                const r = await bulkReassign(signals, { owner, priority, reason: reason.trim() })
                // What was written leaves the selection, so a retry only sends what is left.
                if (r.done.length) {
                    onWritten(r.done)
                    toast(i18n.t('{{n}} signals reassigned.', { n: r.done.length }), { success: true })
                }
                if (r.skipped.length) {
                    toast(
                        i18n.t('{{n}} signals were skipped: closed, already assigned to this owner, or changed since you selected them.', { n: r.skipped.length }),
                        { warning: true }
                    )
                }
                if (r.notFailed) {
                    toast(i18n.t('The new owner was not notified for {{n}} signals.', { n: r.notFailed }), { warning: true })
                }
                if (r.error) {
                    err(
                        i18n.t('Stopped after {{done}} of {{total}} signals: {{e}}. Those already written stay reassigned; try again to send the rest.', {
                            done: r.done.length,
                            total: signals.length,
                            e: r.error,
                        })
                    )
                    return false
                }
                onDone()
                return true
            }}
        >
            <div className={classes.stack}>
                {skipped ? (
                    <p className={classes.sub}>
                        {i18n.t(
                            '{{n}} selected signals are skipped: they are closed or you may not reassign them.',
                            { n: skipped }
                        )}
                    </p>
                ) : null}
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
                    helpText={i18n.t('Leave empty to keep each signal’s priority.')}
                >
                    <SingleSelectOption value="" label="—" />
                    {selectOptions(optionItems('priority'))}
                </SingleSelectField>
                <TextAreaField
                    label={i18n.t('Reason')}
                    value={reason}
                    rows={2}
                    onChange={({ value }) => setReason(value)}
                    required
                />
            </div>
        </FormModal>
    )
}
