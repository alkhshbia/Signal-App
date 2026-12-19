import i18n from '@dhis2/d2-i18n'
import {
    Button,
    InputField,
    NoticeBox,
    SingleSelectField,
    SingleSelectOption,
    TextAreaField,
} from '@dhis2/ui'
import { PageHeader, useToast } from 'dhis2-app-kit'
import { useCallback, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../app/AppProvider.jsx'
import { useLoad } from '../app/shared.jsx'
import classes from '../App.module.css'
import { newUid } from '../domain/api.js'
import {
    loadFeedback,
    loadPartners,
    saveFeedback,
    savePartners,
} from '../domain/ewarStore.js'

export default function PartnersPage() {
    const { can } = useApp()
    const toast = useToast()
    const [partners, setPartners] = useState([])
    const [feedback, setFeedback] = useState([])
    const [form, setForm] = useState({
        name: '',
        organisation: '',
        email: '',
        phone: '',
        role: '',
    })
    const [fb, setFb] = useState({
        partnerId: '',
        signalKey: '',
        reporter: '',
        message: '',
    })

    const reload = useCallback(async () => {
        setPartners(await loadPartners())
        setFeedback(await loadFeedback())
    }, [])

    useLoad(reload, toast)

    const addPartner = async () => {
        if (!form.name.trim()) {
            return
        }
        const next = [
            { id: newUid(), ...form, name: form.name.trim() },
            ...partners,
        ]
        await savePartners(next)
        setPartners(next)
        setForm({ name: '', organisation: '', email: '', phone: '', role: '' })
        toast(i18n.t('Saved.'), { success: true })
    }

    const sendFeedback = async () => {
        if (!fb.message.trim()) {
            return
        }
        const next = [
            {
                id: newUid(),
                ...fb,
                createdAt: new Date().toISOString(),
            },
            ...feedback,
        ]
        await saveFeedback(next)
        setFeedback(next)
        setFb({ ...fb, message: '', signalKey: '' })
        toast(i18n.t('Feedback recorded.'), { success: true })
    }

    if (!can('configure') && !can('triage') && !can('alerts')) {
        return (
            <>
                <PageHeader title={i18n.t('Partners')} />
                <NoticeBox warning>{i18n.t('No access')}</NoticeBox>
            </>
        )
    }

    return (
        <>
            <PageHeader title={i18n.t('Partners')}>
                <Link className={classes.link} to="/comms">
                    {i18n.t('Newsletter and quarterly bulletin')} →
                </Link>
            </PageHeader>
            <NoticeBox title={i18n.t('Partner communication')}>
                {i18n.t(
                    'Keep the partner contact list and record ad-hoc feedback to the reporter. Weekly newsletter and quarterly bulletin are on Communications.'
                )}
            </NoticeBox>
            <div className={classes.formGrid} style={{ marginTop: 12 }}>
                <InputField
                    label={i18n.t('Name')}
                    value={form.name}
                    onChange={({ value }) => setForm({ ...form, name: value })}
                />
                <InputField
                    label={i18n.t('Organisation')}
                    value={form.organisation}
                    onChange={({ value }) =>
                        setForm({ ...form, organisation: value })
                    }
                />
                <InputField
                    label={i18n.t('Email')}
                    value={form.email}
                    onChange={({ value }) => setForm({ ...form, email: value })}
                />
                <InputField
                    label={i18n.t('Phone')}
                    value={form.phone}
                    onChange={({ value }) => setForm({ ...form, phone: value })}
                />
                <InputField
                    label={i18n.t('Role')}
                    value={form.role}
                    onChange={({ value }) => setForm({ ...form, role: value })}
                />
            </div>
            <Button primary onClick={addPartner}>
                {i18n.t('Add partner')}
            </Button>
            <div className={classes.tableWrap} style={{ marginTop: 16 }}>
                <table className={classes.dataTable}>
                    <thead>
                        <tr>
                            <th>{i18n.t('Name')}</th>
                            <th>{i18n.t('Organisation')}</th>
                            <th>{i18n.t('Email')}</th>
                            <th>{i18n.t('Phone')}</th>
                            <th>{i18n.t('Role')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {partners.map((p) => (
                            <tr key={p.id}>
                                <td>{p.name}</td>
                                <td>{p.organisation}</td>
                                <td>{p.email}</td>
                                <td>{p.phone}</td>
                                <td>{p.role}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            <h3>{i18n.t('Ad-hoc feedback to the reporter')}</h3>
            <SingleSelectField
                label={i18n.t('Partner')}
                selected={fb.partnerId || '—'}
                onChange={({ selected }) =>
                    setFb({
                        ...fb,
                        partnerId: selected === '—' ? '' : selected,
                    })
                }
            >
                <SingleSelectOption value="—" label="—" />
                {partners.map((p) => (
                    <SingleSelectOption
                        key={p.id}
                        value={p.id}
                        label={p.name}
                    />
                ))}
            </SingleSelectField>
            <InputField
                label={i18n.t('Signal key')}
                value={fb.signalKey}
                onChange={({ value }) => setFb({ ...fb, signalKey: value })}
            />
            <InputField
                label={i18n.t('Reporter')}
                value={fb.reporter}
                onChange={({ value }) => setFb({ ...fb, reporter: value })}
            />
            <TextAreaField
                label={i18n.t('Feedback')}
                value={fb.message}
                onChange={({ value }) => setFb({ ...fb, message: value })}
            />
            <Button onClick={sendFeedback}>{i18n.t('Record feedback')}</Button>
            <ul>
                {feedback.map((f) => (
                    <li key={f.id}>
                        {f.createdAt?.slice(0, 10)} · {f.signalKey || '—'} ·{' '}
                        {f.reporter || f.partnerId}: {f.message}
                    </li>
                ))}
            </ul>
        </>
    )
}
