import i18n from '@dhis2/d2-i18n'
import {
    Button,
    ButtonStrip,
    CircularLoader,
    InputField,
    NoticeBox,
    SingleSelectField,
    SingleSelectOption,
} from '@dhis2/ui'
import { PageHeader, useToast } from 'dhis2-app-kit'
import { textDirection } from 'dhis2-i18n-kit'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useApp } from '../app/AppProvider.jsx'
import { ExternalAiNotice } from '../app/ExternalAiNotice.jsx'
import { selectOptions } from '../app/shared.jsx'
import classes from '../App.module.css'
import { aiAvailable, aiCfg, aiChat } from '../domain/ai.js'
import { downloadBlob } from '../domain/exportGuard.js'
import { OPTION_CODES } from '../domain/ids.js'
import { currentLanguage } from '../domain/language.js'
import { optLabel } from '../domain/options.js'
import { loadPerfData } from '../domain/perf.js'
import { ReportPreview } from '../domain/report/ReportPreview.jsx'
import {
    BUILD,
    TEMPLATES,
    buildReport,
    exportReportPdf,
    exportReportWord,
} from '../domain/report/templates.js'
import { reportAiFacts } from '../domain/reportAi.js'
import { ouName } from '../domain/store.js'

const NEEDS_SIG = new Set(['ear', 'signal', 'qira'])

/**
 * Full report suite: template picker, filters, preview,
 * Print / PDF / Word / booklet, optional AI draft notes.
 */
export default function ReportsPage() {
    const { S, version } = useApp()
    const sourceComplete = S.signalsPagination?.complete === true
    const toast = useToast()
    const [params, setParams] = useSearchParams()
    const [data, setData] = useState(null)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState(null)
    const [busy, setBusy] = useState(false)
    const [model, setModel] = useState(null)
    const [aiNotes, setAiNotes] = useState({})

    const tpl = TEMPLATES.includes(params.get('tpl'))
        ? params.get('tpl')
        : 'executive'
    const [region, setRegion] = useState('')
    const [hazardGroup, setHazardGroup] = useState('')
    const [verification, setVerification] = useState('all')
    const [status, setStatus] = useState('all')
    const [from, setFrom] = useState('')
    const [to, setTo] = useState('')
    const [sig, setSig] = useState(params.get('sig') || '')
    const [ev, setEv] = useState(params.get('ev') || '')
    const [selected, setSelected] = useState(null)

    useEffect(() => {
        const nextSig = params.get('sig') || ''
        const nextEv = params.get('ev') || ''
        setSig((prev) => (nextSig && nextSig !== prev ? nextSig : prev))
        setEv((prev) => (nextEv !== prev ? nextEv : prev))
    }, [params])

    useEffect(() => {
        let cancelled = false
        ;(async () => {
            setData(null)
            setModel(null)
            if (!sourceComplete) {
                setError(i18n.t('The Tracker read is incomplete.'))
                setLoading(false)
                return
            }
            setLoading(true)
            setError(null)
            try {
                const d = await loadPerfData()
                if (!cancelled) {
                    setData(d)
                }
            } catch (e) {
                if (!cancelled) {
                    setError(e?.message || String(e))
                }
            } finally {
                if (!cancelled) {
                    setLoading(false)
                }
            }
        })()
        return () => {
            cancelled = true
        }
    }, [version, sourceComplete])

    const state = useMemo(
        () => ({
            tpl,
            region,
            hazardGroup,
            hazard: '',
            verification,
            status,
            from,
            to,
            sig,
            ev,
            selected,
            aiNotes,
        }),
        [
            tpl,
            region,
            hazardGroup,
            verification,
            status,
            from,
            to,
            sig,
            ev,
            selected,
            aiNotes,
        ]
    )

    const draw = useCallback(async () => {
        if (!data || !sourceComplete) {
            return
        }
        setBusy(true)
        try {
            const m = await buildReport(tpl, data, state)
            setModel(m)
        } catch (e) {
            console.error(e)
            setModel({
                title: i18n.t('Reports'),
                blocks: [{ type: 'p', text: e.message || String(e) }],
            })
            toast(e.message || String(e), { critical: true })
        } finally {
            setBusy(false)
        }
    }, [data, tpl, state, toast, sourceComplete])

    useEffect(() => {
        draw()
    }, [draw])

    const regions = useMemo(
        () =>
            [...S.ous.values()]
                .filter((o) => o.level === 2)
                .sort((a, b) =>
                    a.displayName.localeCompare(b.displayName)
                ),
        [version, S.ous]
    )

    const sigOpts = useMemo(
        () =>
            (S.signals || [])
                .slice()
                .sort((a, b) =>
                    String(b.enrolledAt).localeCompare(String(a.enrolledAt))
                )
                .map((s) => ({
                    value: s.id,
                    label: `${s.a.key} – ${s.a.title || optLabel('hazard', s.a.hazard)}`,
                })),
        [S.signals, version]
    )

    const setTpl = (value) => {
        const next = new URLSearchParams(params)
        next.set('tpl', value)
        if (sig) {
            next.set('sig', sig)
        }
        setParams(next, { replace: true })
        setSelected(null)
    }

    const fname = (ext) =>
        `${i18n.t(`tpl_${tpl}`).replace(/[^\p{L}\p{N}]+/gu, '-')}-${new Date().toISOString().slice(0, 10)}.${ext}`

    const onPrint = () => {
        if (!sourceComplete) {return}
        document.body.classList.add('print-report')
        window.print()
        window.setTimeout(
            () => document.body.classList.remove('print-report'),
            500
        )
    }

    const onPdf = async () => {
        if (!sourceComplete) {return}
        const root = document.querySelector('#report-preview-root .report-doc')
        if (!root || !model) {
            return
        }
        setBusy(true)
        try {
            await exportReportPdf(
                [...root.children],
                fname('pdf'),
                model.title
            )
            toast(i18n.t('PDF exported'), { success: true })
        } catch (e) {
            toast(e.message || String(e), { critical: true })
        } finally {
            setBusy(false)
        }
    }

    const onWord = async () => {
        if (!sourceComplete) {return}
        if (!model) {
            return
        }
        setBusy(true)
        try {
            const blob = await exportReportWord(model)
            downloadBlob(fname('docx'), blob)
            toast(i18n.t('Word exported'), { success: true })
        } catch (e) {
            toast(e.message || String(e), { critical: true })
        } finally {
            setBusy(false)
        }
    }

    const onBooklet = async () => {
        if (!sourceComplete) {return}
        if (!data) {
            return
        }
        setBusy(true)
        try {
            const parts = []
            for (const k of [
                'executive',
                'operational',
                'synthesis',
                'performance',
            ]) {
                const m = await BUILD[k](data, state)
                if (parts.length) {
                    parts.push({ type: 'pagebreak' })
                }
                parts.push(...(m.blocks || []))
            }
            const book = {
                title: `${ouName([...S.ous.values()].find((o) => o.level === 1)?.id) || ''} — ${i18n.t('booklet')}`,
                blocks: parts,
            }
            setModel(book)
            toast(i18n.t('bookletReady'), { success: true })
        } catch (e) {
            toast(e.message || String(e), { critical: true })
        } finally {
            setBusy(false)
        }
    }

    const onAi = async () => {
        if (!sourceComplete) {return}
        setBusy(true)
        try {
            if (!(await aiAvailable())) {
                toast(i18n.t('AI is not configured yet; searches still work.'), {
                    warning: true,
                })
                return
            }
            // Same privacy settings as enrichment (Configuration › AI).
            const { text: facts } = reportAiFacts(
                model?.blocks || [],
                S.signals || [],
                aiCfg()
            )
            const lang = currentLanguage()
            const out = await aiChat(
                [
                    {
                        role: 'system',
                        content: i18n.t('aiReportSystem'),
                    },
                    {
                        role: 'user',
                        content: `${i18n.t('aiReportAsk', {
                            kind: i18n.t(`tpl_${tpl}`),
                            lang: ({ en: 'English', fr: 'French', ar: 'Arabic' })[
                                lang
                            ],
                        })}\n\n${facts}`,
                    },
                ],
                { maxTokens: 700 }
            )
            setAiNotes((n) => ({ ...n, [tpl]: out.text.trim() }))
        } catch (e) {
            toast(e.message || String(e), { critical: true })
        } finally {
            setBusy(false)
        }
    }

    const lang = currentLanguage()

    return (
        <>
            <PageHeader title={i18n.t('Reports')}>
                <ButtonStrip>
                    <Button onClick={onPrint} disabled={!model || busy || !sourceComplete}>
                        {i18n.t('Print')}
                    </Button>
                    <Button onClick={onPdf} disabled={!model || busy || !sourceComplete}>
                        PDF
                    </Button>
                    <Button primary onClick={onWord} disabled={!model || busy || !sourceComplete}>
                        Word
                    </Button>
                    <Button onClick={onBooklet} disabled={!data || busy || !sourceComplete}>
                        {i18n.t('booklet')}
                    </Button>
                    {tpl === 'executive' || tpl === 'synthesis' ? (
                        <Button onClick={onAi} disabled={!model || busy || !sourceComplete}>
                            {i18n.t('aiDraft')}
                        </Button>
                    ) : null}
                </ButtonStrip>
            </PageHeader>

            {tpl === 'executive' || tpl === 'synthesis' ? (
                <ExternalAiNotice />
            ) : null}
            {error ? (
                <NoticeBox error title={i18n.t('Reports')}>
                    {error}
                </NoticeBox>
            ) : null}
            {!sourceComplete ? (
                <NoticeBox warning title={i18n.t('Reports unavailable')}>
                    {i18n.t('The Tracker read is incomplete. Refresh after scope and pagination errors are resolved before viewing or exporting official reports.')}
                </NoticeBox>
            ) : null}

            <div className={`filters card filter-grid ${classes.filtersCard}`}>
                <SingleSelectField
                    label={i18n.t('template')}
                    selected={tpl}
                    dense
                    onChange={({ selected: v }) => setTpl(v)}
                >
                    {TEMPLATES.map((k) => (
                        <SingleSelectOption
                            key={k}
                            value={k}
                            label={i18n.t(`tpl_${k}`)}
                        />
                    ))}
                </SingleSelectField>

                {NEEDS_SIG.has(tpl) ? (
                    <SingleSelectField
                        label={i18n.t('Signal')}
                        selected={sig}
                        dense
                        clearable
                        filterable
                        onChange={({ selected: v }) => {
                            setSig(v || '')
                            const next = new URLSearchParams(params)
                            next.set('tpl', tpl)
                            if (v) {
                                next.set('sig', v)
                            } else {
                                next.delete('sig')
                            }
                            setParams(next, { replace: true })
                        }}
                    >
                        {selectOptions(sigOpts)}
                    </SingleSelectField>
                ) : (
                    <>
                        <SingleSelectField
                            label={i18n.t('region')}
                            selected={region || '—'}
                            dense
                            onChange={({ selected: v }) =>
                                setRegion(!v || v === '—' ? '' : v)
                            }
                        >
                            <SingleSelectOption value="—" label="—" />
                            {regions.map((o) => (
                                <SingleSelectOption
                                    key={o.id}
                                    value={o.id}
                                    label={o.displayName}
                                />
                            ))}
                        </SingleSelectField>
                        <SingleSelectField
                            label={i18n.t('hazardGroup')}
                            selected={hazardGroup || '—'}
                            dense
                            onChange={({ selected: v }) =>
                                setHazardGroup(!v || v === '—' ? '' : v)
                            }
                        >
                            <SingleSelectOption value="—" label="—" />
                            {OPTION_CODES.hazardGroup.map((c) => (
                                <SingleSelectOption
                                    key={c}
                                    value={c}
                                    label={optLabel('hazardGroup', c)}
                                />
                            ))}
                        </SingleSelectField>
                        <SingleSelectField
                            label={i18n.t('verificationF')}
                            selected={verification}
                            dense
                            onChange={({ selected: v }) =>
                                setVerification(v || 'all')
                            }
                        >
                            <SingleSelectOption
                                value="all"
                                label={i18n.t('all')}
                            />
                            <SingleSelectOption
                                value="verified"
                                label={i18n.t('verifiedOnly')}
                            />
                            <SingleSelectOption
                                value="unverified"
                                label={i18n.t('unverifiedOnly')}
                            />
                        </SingleSelectField>
                        <SingleSelectField
                            label={i18n.t('statusF')}
                            selected={status}
                            dense
                            onChange={({ selected: v }) =>
                                setStatus(v || 'all')
                            }
                        >
                            <SingleSelectOption
                                value="all"
                                label={i18n.t('all')}
                            />
                            <SingleSelectOption
                                value="open"
                                label={i18n.t('openOnly')}
                            />
                            <SingleSelectOption
                                value="closed"
                                label={i18n.t('closedOnly')}
                            />
                        </SingleSelectField>
                        <InputField
                            type="date"
                            label={i18n.t('detectedFrom')}
                            value={from}
                            dense
                            onChange={({ value }) => setFrom(value || '')}
                        />
                        <InputField
                            type="date"
                            label={i18n.t('detectedTo')}
                            value={to}
                            dense
                            onChange={({ value }) => setTo(value || '')}
                        />
                    </>
                )}
            </div>

            {loading ? (
                <div className={classes.loading} role="status">
                    <CircularLoader />
                    <span>{i18n.t('Loading…')}</span>
                </div>
            ) : (
                <div
                    className="report-preview"
                    id="report-preview-root"
                    aria-busy={busy}
                >
                    {busy && !model ? (
                        <div className={classes.loading}>
                            <CircularLoader small />
                        </div>
                    ) : null}
                    <ReportPreview
                        model={model}
                        dir={textDirection(lang)}
                    />
                </div>
            )}
        </>
    )
}
