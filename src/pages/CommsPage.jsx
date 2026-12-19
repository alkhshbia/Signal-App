import i18n from '@dhis2/d2-i18n'
import { Button, InputField, NoticeBox, TextAreaField } from '@dhis2/ui'
import { PageHeader, useToast } from 'dhis2-app-kit'
import { useCallback, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLoad } from '../app/shared.jsx'
import classes from '../App.module.css'
import { newUid } from '../domain/api.js'
import {
    loadNewsletters,
    loadQuarterly,
    saveNewsletters,
    saveQuarterly,
} from '../domain/ewarStore.js'
import { weekStartOf } from '../domain/reportingSites.js'

export default function CommsPage() {
    const toast = useToast()
    const [news, setNews] = useState([])
    const [quarters, setQuarters] = useState([])
    const [week, setWeek] = useState(() => weekStartOf())
    const [newsBody, setNewsBody] = useState('')
    const [quarter, setQuarter] = useState('2026-Q4')
    const [qBody, setQBody] = useState('')

    const reload = useCallback(async () => {
        setNews(await loadNewsletters())
        setQuarters(await loadQuarterly())
    }, [])

    useLoad(reload, toast)

    const saveNews = async () => {
        if (!newsBody.trim()) {
            return
        }
        const next = [
            {
                id: newUid(),
                weekStart: week,
                body: newsBody.trim(),
                createdAt: new Date().toISOString(),
            },
            ...news,
        ]
        await saveNewsletters(next)
        setNews(next)
        setNewsBody('')
        toast(i18n.t('Saved.'), { success: true })
    }

    const saveQ = async () => {
        if (!qBody.trim()) {
            return
        }
        const next = [
            {
                id: newUid(),
                quarter,
                body: qBody.trim(),
                createdAt: new Date().toISOString(),
            },
            ...quarters,
        ]
        await saveQuarterly(next)
        setQuarters(next)
        setQBody('')
        toast(i18n.t('Saved.'), { success: true })
    }

    return (
        <>
            <PageHeader title={i18n.t('Communications')}>
                <Link className={classes.link} to="/partners">
                    {i18n.t('Partner contacts')} →
                </Link>
            </PageHeader>
            <NoticeBox>
                {i18n.t(
                    'Weekly newsletter and quarterly bulletin for partners. The automatic EWAR weekly pack is under Reports → bulletin.'
                )}
            </NoticeBox>
            <h3>{i18n.t('Weekly newsletter')}</h3>
            <InputField
                type="date"
                label={i18n.t('Week start (Monday)')}
                value={week}
                onChange={({ value }) => setWeek(value)}
            />
            <TextAreaField
                label={i18n.t('Newsletter text')}
                value={newsBody}
                rows={6}
                onChange={({ value }) => setNewsBody(value)}
            />
            <Button primary onClick={saveNews}>
                {i18n.t('Publish weekly newsletter')}
            </Button>
            <ul>
                {news.map((n) => (
                    <li key={n.id}>
                        <strong>{n.weekStart}</strong> — {n.body}
                    </li>
                ))}
            </ul>
            <h3>{i18n.t('Quarterly bulletin')}</h3>
            <InputField
                label={i18n.t('Quarter')}
                value={quarter}
                onChange={({ value }) => setQuarter(value)}
            />
            <TextAreaField
                label={i18n.t('Quarterly bulletin text')}
                value={qBody}
                rows={6}
                onChange={({ value }) => setQBody(value)}
            />
            <Button onClick={saveQ}>{i18n.t('Publish quarterly bulletin')}</Button>
            <ul>
                {quarters.map((n) => (
                    <li key={n.id}>
                        <strong>{n.quarter}</strong> — {n.body}
                    </li>
                ))}
            </ul>
        </>
    )
}
