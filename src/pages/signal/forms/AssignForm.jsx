import i18n from '@dhis2/d2-i18n'
import { SingleSelectField, SingleSelectOption, TextAreaField } from '@dhis2/ui'
import { useState } from 'react'
import { selectOptions, userOptions } from '../../../app/shared.jsx'
import { notify } from '../../../domain/notify.js'
import { loadSignal } from '../../../domain/store.js'
import { setAttrs } from '../../../domain/workflow.js'
import { optionItems } from '../helpers.js'
import classes from '../SignalPage.module.css'
import { useSignalUsers } from '../users.js'
import { FormModal } from './FormModal.jsx'

export function AssignForm({ sig, onClose, onDone, toast }) {
    const users = useSignalUsers()
    const [owner, setOwner] = useState(sig.a.owner || '')
    const [priority, setPriority] = useState(sig.a.priority || '')
    const [reason, setReason] = useState('')

    return (
        <FormModal
            title={`${i18n.t('Reassign')} · ${sig.a.key}`}
            onClose={onClose}
            onSubmit={async (err) => {
                if (!owner || !reason) {
                    err(i18n.t('Missing information'))
                    return false
                }
                await setAttrs(
                    sig,
                    { owner, priority },
                    'REASSIGNED',
                    `${sig.a.owner || '∅'} → ${owner} · ${reason}`
                )
                const full = await loadSignal(sig.id)
                notify(full, {
                    templateId: 'tpl_stage',
                    spec: { users: [owner] },
                    ctx: { reason },
                    inbox: true,
                })
                    .then((r) => {
                        if (r.status === 'FAILED') {
                            toast(
                                i18n.t('The new owner was not notified: {{e}}', {
                                    e: r.error,
                                }),
                                { warning: true }
                            )
                        }
                    })
                    .catch((e) =>
                        toast(
                            i18n.t('The new owner was not notified: {{e}}', {
                                e: e.message || String(e),
                            }),
                            { warning: true }
                        )
                    )
                toast(i18n.t('Saved.'), { success: true })
                onDone()
                return true
            }}
        >
            <div className={classes.stack}>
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
                >
                    <SingleSelectOption value="" label="—" />
                    {selectOptions(optionItems('priority'))}
                </SingleSelectField>
                <TextAreaField
                    label={i18n.t('Reason')}
                    value={reason}
                    rows={2}
                    required
                    onChange={({ value }) => setReason(value)}
                />
            </div>
        </FormModal>
    )
}
