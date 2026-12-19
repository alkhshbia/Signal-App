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
import { useEffect, useState } from 'react'
import { cfg } from '../../../domain/config.js'
import { IDS } from '../../../domain/ids.js'
import {
    CLEARED_GROUPS,
    confidentialMessage,
    isConfidential,
    notify,
    placeholders,
    render,
} from '../../../domain/notify.js'
import { optLabel } from '../../../domain/options.js'
import { isHtml } from '../../../domain/richtext.js'
import { lang } from '../helpers.js'
import classes from '../SignalPage.module.css'
import { FormModal } from './FormModal.jsx'

const UG_LABELS = {
    reporters: 'SIG - Signal reporters',
    triage: 'SIG - Triage and verification',
    assessors: 'SIG - Risk assessors and response',
    managers: 'SIG - Signal managers',
    viewers: 'SIG - Signal viewers',
    admins: 'SIG - Configuration admins',
}

export function NotifyForm({
    sig,
    templateId,
    sector,
    onClose,
    onDone,
    toast,
}) {
    const c = cfg()
    const L = lang()
    const confidential = isConfidential(sig)
    const templates = c.templates || []
    const defaultTpl =
        templateId ||
        (templates.find((x) => x.lang === L) || templates[0] || {}).id ||
        ''

    const [tpl, setTpl] = useState(defaultTpl)
    const [subject, setSubject] = useState('')
    const [body, setBody] = useState('')
    const [userGroups, setUserGroups] = useState([])
    const [contacts, setContacts] = useState([])
    const [users, setUsers] = useState('')
    const [emails, setEmails] = useState('')
    const [includeOwner, setIncludeOwner] = useState(true)
    const [inbox, setInbox] = useState(true)

    useEffect(() => {
        const focal =
            sector && c.sectorFocal ? c.sectorFocal[sector] || [] : []
        const pre = (c.contacts || [])
            .filter((x) => sector && x.sector === sector)
            .map((x) => x.id)
            .concat(focal)
        setContacts(confidential ? [] : [...new Set(pre)])
    }, [sector, c.contacts, c.sectorFocal, confidential])

    useEffect(() => {
        if (confidential) {
            const m = confidentialMessage(sig)
            setSubject(m.subject)
            setBody(m.body)
            return
        }
        const tp = templates.find((x) => x.id === tpl)
        const vars = placeholders(sig, {}, tp && tp.lang)
        setSubject(tp ? render(tp.subject, vars) : '')
        setBody(
            tp
                ? render(tp.body, vars, { html: isHtml(tp.body) })
                : ''
        )
    }, [tpl, sig, templates, confidential])

    return (
        <FormModal
            large
            submitLabel={i18n.t('Send')}
            title={`${i18n.t('Send notification')} · ${sig.a.key}`}
            onClose={onClose}
            onSubmit={async (err) => {
                if (!subject.trim() || !String(body).trim()) {
                    err(i18n.t('Missing information'))
                    return false
                }
                const spec = {
                    userGroups,
                    contacts,
                    users: users.split(/[,\s]+/).filter(Boolean),
                    emails,
                    includeOwner,
                }
                const r = await notify(sig, {
                    templateId: tpl,
                    subject,
                    body,
                    spec,
                    inbox,
                })
                if (r.status === 'FAILED' || r.status === 'PARTIAL') {
                    const channels = r.failures.map((channel) =>
                        channel === 'EMAIL' ? i18n.t('Email') : i18n.t('DHIS2 inbox')
                    ).join(' / ')
                    toast(i18n.t('Delivery failed for {{channels}}', { channels }), {
                        critical: r.status === 'FAILED',
                        warning: r.status === 'PARTIAL',
                    })
                } else {
                    toast(i18n.t('Notification sent to {{n}} recipient(s).', { n: r.count }), { success: true })
                }
                if (r.missing?.length) {
                    toast(i18n.t('Recipients without email addresses: {{n}}', { n: r.missing.length }), {
                        warning: true,
                        duration: 8000,
                    })
                }
                const excluded = r.removed
                if (excluded) {
                    const n = excluded.groups + excluded.contacts + excluded.emails
                    if (n) {toast(i18n.t('Excluded by confidentiality rules: {{n}}', { n }), { warning: true })}
                }
                onDone('notifications')
                return true
            }}
        >
            <div className={classes.stack}>
                {confidential ? (
                    <NoticeBox warning title={i18n.t('Confidential signal')}>
                        {i18n.t(
                            'Only the signal key and a link are sent, and only to the triage, assessor and manager groups and to named DHIS2 users. Contacts and other email addresses are not used.'
                        )}
                    </NoticeBox>
                ) : null}
                <SingleSelectField
                    label={i18n.t('Template')}
                    disabled={confidential}
                    selected={tpl}
                    onChange={({ selected }) => setTpl(selected)}
                >
                    {templates.map((x) => (
                        <SingleSelectOption
                            key={x.id}
                            value={x.id}
                            label={`${x.name} (${x.lang})`}
                        />
                    ))}
                </SingleSelectField>
                <div className={classes.formGrid}>
                    <MultiSelectField
                        label={i18n.t('User groups')}
                        selected={userGroups}
                        onChange={({ selected }) => setUserGroups(selected)}
                    >
                        {Object.keys(IDS.userGroups)
                            .filter(
                                (k) => !confidential || CLEARED_GROUPS.includes(k)
                            )
                            .map((k) => (
                            <MultiSelectOption
                                key={k}
                                value={k}
                                label={UG_LABELS[k] || k}
                            />
                        ))}
                    </MultiSelectField>
                    <MultiSelectField
                        label={i18n.t('Contacts')}
                        disabled={confidential}
                        selected={contacts}
                        onChange={({ selected }) => setContacts(selected)}
                    >
                        {(c.contacts || []).map((x) => (
                            <MultiSelectOption
                                key={x.id}
                                value={x.id}
                                label={`${x.name} <${x.email}>${x.sector ? ' · ' + optLabel('sector', x.sector) : ''}`}
                            />
                        ))}
                    </MultiSelectField>
                </div>
                <InputField
                    label={`${i18n.t('Username')} (${i18n.t('usernames, comma separated')})`}
                    value={users}
                    onChange={({ value }) => setUsers(value)}
                />
                <InputField
                    label={i18n.t('Other email addresses (comma separated)')}
                    disabled={confidential}
                    value={emails}
                    placeholder="name@example.org, …"
                    onChange={({ value }) => setEmails(value)}
                />
                <div className={classes.row}>
                    <Checkbox
                        checked={includeOwner}
                        label={i18n.t('Include signal owner')}
                        onChange={({ checked }) => setIncludeOwner(checked)}
                    />
                    <Checkbox
                        checked={inbox}
                        label={i18n.t('Also send to DHIS2 inbox')}
                        onChange={({ checked }) => setInbox(checked)}
                    />
                </div>
                <InputField
                    label={i18n.t('Subject')}
                    disabled={confidential}
                    value={subject}
                    required
                    onChange={({ value }) => setSubject(value)}
                />
                <TextAreaField
                    label={i18n.t('Message')}
                    disabled={confidential}
                    value={body}
                    rows={8}
                    required
                    onChange={({ value }) => setBody(value)}
                />
            </div>
        </FormModal>
    )
}
