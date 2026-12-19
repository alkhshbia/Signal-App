import i18n from '@dhis2/d2-i18n'
import {
    Button,
    NoticeBox,
    SingleSelectField,
    SingleSelectOption,
    TextAreaField,
} from '@dhis2/ui'
import { PageHeader, useToast } from 'dhis2-app-kit'
import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../app/AppProvider.jsx'
import { useLoad } from '../app/shared.jsx'
import classes from '../App.module.css'
import { newUid } from '../domain/api.js'
import { loadProducts, saveProducts } from '../domain/ewarStore.js'
import { optLabel } from '../domain/options.js'
import { ouName } from '../domain/store.js'

const KINDS = [
    {
        id: 'NFP',
        label: 'National focal point note (Event Information Site)',
    },
    { id: 'PUBLIC', label: 'Public outbreak note (Disease Outbreak News)' },
    { id: 'SITREP', label: 'Situation report' },
]

export default function ProductsPage() {
    const { S } = useApp()
    const toast = useToast()
    const [products, setProducts] = useState([])
    const [signalId, setSignalId] = useState('')
    const [kind, setKind] = useState('NFP')
    const [body, setBody] = useState('')

    const reload = useCallback(async () => {
        setProducts(await loadProducts())
    }, [])

    useLoad(reload, toast)

    const verified = useMemo(
        () =>
            (S.signals || []).filter(
                (s) => s.a?.verifiedAt && s.a?.stage !== 'DISCARDED'
            ),
        [S.signals]
    )
    const awaitingRa = verified.filter((s) => !s.a?.assessedAt)
    const assessed = verified.filter((s) => s.a?.assessedAt)

    const draft = () => {
        const s = assessed.find((x) => x.id === signalId)
        if (!s) {
            return
        }
        const head = `${s.a.key} · ${optLabel('hazard', s.a.hazard)} · ${ouName(s.orgUnit)} · risk ${optLabel('risk', s.a.risk) || '—'}`
        if (kind === 'NFP') {
            setBody(
                `National focal point note\n${head}\nCases ${s.a.cases || 0}, deaths ${s.a.deaths || 0}.\nAssessment completed. For the Event Information Site.`
            )
        } else if (kind === 'PUBLIC') {
            setBody(
                `Public outbreak note\n${optLabel('hazard', s.a.hazard)} in ${ouName(s.orgUnit)}.\nWhat is known, what is being done, and advice for the public. Review before release.`
            )
        } else {
            setBody(
                `Situation report\n${head}\nEpidemiology, response, and needs. Data as of ${new Date().toISOString().slice(0, 10)}.`
            )
        }
    }

    const save = async () => {
        if (!signalId || !body.trim()) {
            return
        }
        const next = [
            {
                id: newUid(),
                signalId,
                kind,
                body: body.trim(),
                createdAt: new Date().toISOString(),
            },
            ...products,
        ]
        await saveProducts(next)
        setProducts(next)
        toast(i18n.t('Saved.'), { success: true })
    }

    return (
        <>
            <PageHeader title={i18n.t('Products')} />
            <NoticeBox title={i18n.t('After risk assessment')}>
                {i18n.t(
                    'Every verified event needs an initial risk assessment. After assessment, publish three products: a national focal point note, a public outbreak note, and a situation report.'
                )}
            </NoticeBox>
            {awaitingRa.length ? (
                <NoticeBox warning title={i18n.t('Initial risk assessment due')}>
                    {awaitingRa.slice(0, 12).map((s) => (
                        <div key={s.id}>
                            <Link to={`/signal/${s.id}`}>
                                {s.a.key} · {optLabel('hazard', s.a.hazard)}
                            </Link>
                        </div>
                    ))}
                </NoticeBox>
            ) : (
                <p className="muted">
                    {i18n.t('No verified event is waiting for risk assessment.')}
                </p>
            )}
            <SingleSelectField
                label={i18n.t('Assessed event')}
                selected={signalId || '—'}
                onChange={({ selected }) =>
                    setSignalId(selected === '—' ? '' : selected)
                }
            >
                <SingleSelectOption value="—" label="—" />
                {assessed.map((s) => (
                    <SingleSelectOption
                        key={s.id}
                        value={s.id}
                        label={`${s.a.key} · ${optLabel('hazard', s.a.hazard)}`}
                    />
                ))}
            </SingleSelectField>
            <SingleSelectField
                label={i18n.t('Product')}
                selected={kind}
                onChange={({ selected }) => setKind(selected)}
            >
                {KINDS.map((k) => (
                    <SingleSelectOption
                        key={k.id}
                        value={k.id}
                        label={i18n.t(k.label)}
                    />
                ))}
            </SingleSelectField>
            <Button onClick={draft}>{i18n.t('Draft from event')}</Button>
            <TextAreaField
                label={i18n.t('Text')}
                value={body}
                rows={8}
                onChange={({ value }) => setBody(value)}
            />
            <Button primary onClick={save}>
                {i18n.t('Save product')}
            </Button>
            <div className={classes.tableWrap} style={{ marginTop: 16 }}>
                <table className={classes.dataTable}>
                    <thead>
                        <tr>
                            <th>{i18n.t('Product')}</th>
                            <th>{i18n.t('When')}</th>
                            <th>{i18n.t('Text')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {products.map((p) => (
                            <tr key={p.id}>
                                <td>{p.kind}</td>
                                <td>{p.createdAt?.slice(0, 16)}</td>
                                <td>{p.body.slice(0, 180)}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </>
    )
}
