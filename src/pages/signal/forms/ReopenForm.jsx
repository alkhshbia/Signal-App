import i18n from '@dhis2/d2-i18n'
import { TextAreaField } from '@dhis2/ui'
import { useState } from 'react'
import { optLabel } from '../../../domain/options.js'
import { transition } from '../../../domain/workflow.js'
import classes from '../SignalPage.module.css'
import { FormModal } from './FormModal.jsx'

export function ReopenForm({ sig, onClose, onDone, toast }) {
    const lastClose = (sig.events || [])
        .filter(
            (e) =>
                e.stage === 'log' &&
                ['CLOSED', 'DISCARDED', 'DUPLICATE'].includes(e.v.logTo)
        )
        .slice(-1)[0]
    const back = (lastClose && lastClose.v.logFrom) || 'TRIAGE'
    const [reason, setReason] = useState('')

    return (
        <FormModal
            title={`${i18n.t('Reopen')} · ${sig.a.key}`}
            onClose={onClose}
            onSubmit={async (err) => {
                if (!reason.trim()) {
                    err(i18n.t('Why reopen?'))
                    return false
                }
                await transition(sig, {
                    to: back,
                    stageEvent: {
                        stage: 'closure',
                        values: { reopenReason: reason },
                    },
                    attrs: { closedAt: '', duplicateOf: '' },
                    action: 'REOPEN',
                    reason,
                })
                toast(
                    i18n.t('Saved. Signal moved to {{stage}}.', {
                        stage: optLabel('stage', back),
                    }),
                    { success: true }
                )
                onDone()
                return true
            }}
        >
            <p className={classes.sub}>
                {optLabel('stage', sig.a.stage)} → {optLabel('stage', back)}
            </p>
            <TextAreaField
                label={i18n.t('Why reopen?')}
                value={reason}
                rows={3}
                required
                onChange={({ value }) => setReason(value)}
            />
        </FormModal>
    )
}
