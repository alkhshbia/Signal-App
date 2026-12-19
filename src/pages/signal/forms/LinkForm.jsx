import i18n from '@dhis2/d2-i18n'
import {
    InputField,
    SingleSelectField,
    SingleSelectOption,
} from '@dhis2/ui'
import { useState } from 'react'
import { lookupSignalByKey } from '../../../domain/store.js'
import { linkSignals } from '../../../domain/workflow.js'
import classes from '../SignalPage.module.css'
import { FormModal } from './FormModal.jsx'

export function LinkForm({ sig, onClose, onDone, toast }) {
    const [key, setKey] = useState('')
    const [type, setType] = useState('relatedTo')

    return (
        <FormModal
            title={`${i18n.t('Link related signal')} · ${sig.a.key}`}
            onClose={onClose}
            onSubmit={async (err) => {
                const other = await lookupSignalByKey(key)
                if (!other || other.id === sig.id) {
                    err(`${i18n.t('Signal key to link')}: ?`)
                    return false
                }
                await linkSignals(sig, other, type)
                toast(i18n.t('Saved.'), { success: true })
                onDone('related')
                return true
            }}
        >
            <div className={classes.stack}>
                <InputField
                    label={i18n.t('Signal key to link')}
                    value={key}
                    placeholder="SIG-…"
                    required
                    onChange={({ value }) => setKey(value)}
                />
                <SingleSelectField
                    label={i18n.t('Link type')}
                    selected={type}
                    onChange={({ selected }) => setType(selected)}
                >
                    <SingleSelectOption
                        value="relatedTo"
                        label={i18n.t('Related to')}
                    />
                    <SingleSelectOption
                        value="duplicateOf"
                        label={i18n.t('Duplicate of')}
                    />
                </SingleSelectField>
            </div>
        </FormModal>
    )
}
