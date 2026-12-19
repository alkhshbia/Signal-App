import i18n from '@dhis2/d2-i18n'
import {
    Button,
    DataTable,
    DataTableBody,
    DataTableCell,
    DataTableColumnHeader,
    DataTableHead,
    DataTableRow,
    NoticeBox,
    Tag,
} from '@dhis2/ui'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ExternalAiNotice } from '../../app/ExternalAiNotice.jsx'
import { aiAvailable } from '../../domain/ai.js'
import {
    enrichBlockedReason,
    runEnrichment,
    sharedFacts,
    sources,
} from '../../domain/enrich.js'
import { can } from '../../domain/store.js'
import { fmtDateTime } from '../../domain/time.js'
import { addEvents } from '../../domain/workflow.js'
import { Section } from './Kv.jsx'
import classes from './SignalPage.module.css'

function EnrichmentCard({ sig, e, latest, onRefresh, toast }) {
    let src = { results: [], status: {}, query: {} }
    let sum = null
    try {
        src = JSON.parse(e.v.enrSources || '{}')
    } catch {
        /* ignore */
    }
    try {
        sum = e.v.enrSummary ? JSON.parse(e.v.enrSummary) : null
    } catch {
        sum = { summary: e.v.enrSummary }
    }
    const rel = new Set((sum && sum.relevant_sources) || [])
    const res = (src.results || []).map((r) => ({
        ...r,
        url: /^https?:\/\//i.test(r.url || '') ? r.url : '#',
    }))

    const body = (
        <div>
            <div className={classes.sub}>
                {fmtDateTime(e.createdAt)} · {e.v.enrUser || ''} ·{' '}
                {e.v.enrModel || '—'} · {e.v.enrQuery || ''}
            </div>
            {e.v.enrStatus && e.v.enrStatus.startsWith('AI_ERROR') ? (
                <NoticeBox warning>{e.v.enrStatus}</NoticeBox>
            ) : null}
            {sum ? (
                <div className={classes.section} style={{ marginTop: 12 }}>
                    <div className={classes.sub}>
                        ✨ {i18n.t('AI-generated summary – verify before use')}
                    </div>
                    {sum.summary ? <p>{sum.summary}</p> : null}
                    {sum.context?.length ? (
                        <>
                            <h4>{i18n.t('Overview')}</h4>
                            <ul>
                                {sum.context.map((x, i) => (
                                    <li key={i}>{x}</li>
                                ))}
                            </ul>
                        </>
                    ) : null}
                    {sum.suggested_actions?.length ? (
                        <>
                            <h4>{i18n.t('Proposed actions')}</h4>
                            <ul>
                                {sum.suggested_actions.map((x, i) => (
                                    <li key={i}>{x}</li>
                                ))}
                            </ul>
                        </>
                    ) : null}
                    <div className={classes.sub}>
                        {i18n.t('Confidence')}: {sum.confidence || '—'}
                    </div>
                </div>
            ) : null}

            <h4>
                {i18n.t('Results')} ({res.length})
            </h4>
            {res.length ? (
                <div className={classes.tableWrap}>
                    <DataTable>
                        <DataTableHead>
                            <DataTableRow>
                                {[
                                    '#',
                                    i18n.t('Source'),
                                    i18n.t('Date'),
                                    i18n.t('Title'),
                                    i18n.t('Matched'),
                                    '',
                                ].map((h) => (
                                    <DataTableColumnHeader key={h || 'x'}>
                                        {h}
                                    </DataTableColumnHeader>
                                ))}
                            </DataTableRow>
                        </DataTableHead>
                        <DataTableBody>
                            {res.map((r, i) => (
                                <DataTableRow key={i}>
                                    <DataTableCell>
                                        {String(i + 1)}
                                    </DataTableCell>
                                    <DataTableCell>{r.source}</DataTableCell>
                                    <DataTableCell>{r.date}</DataTableCell>
                                    <DataTableCell>
                                        {r.url && /^https?:\/\//i.test(r.url) ? (
                                            <a
                                                href={r.url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className={classes.link}
                                            >
                                                {r.title || r.url}
                                            </a>
                                        ) : (
                                            <span>{r.title || ''}</span>
                                        )}
                                        {r.snippet ? (
                                            <div className={classes.sub}>
                                                {r.snippet}
                                            </div>
                                        ) : null}
                                    </DataTableCell>
                                    <DataTableCell>
                                        {(r.matched || []).join(', ')}
                                    </DataTableCell>
                                    <DataTableCell>
                                        {rel.has(i + 1) ? (
                                            <Tag positive>AI ✓</Tag>
                                        ) : null}
                                        {can('triage') ? (
                                            <Button
                                                small
                                                secondary
                                                onClick={async () => {
                                                    await addEvents(
                                                        sig,
                                                        [
                                                            {
                                                                stage: 'sourceReport',
                                                                values: {
                                                                    srcChannel:
                                                                        'MEDIA',
                                                                    srcText: `${r.source}: ${r.title}\n${r.url}\n${r.snippet || ''}`,
                                                                },
                                                            },
                                                        ],
                                                        {
                                                            sourceCount:
                                                                (Number(
                                                                    sig.a
                                                                        .sourceCount
                                                                ) || 1) + 1,
                                                        },
                                                        'SOURCE_ADDED',
                                                        r.source
                                                    )
                                                    toast(i18n.t('Saved.'), {
                                                        success: true,
                                                    })
                                                    onRefresh()
                                                }}
                                            >
                                                + {i18n.t('Add as source')}
                                            </Button>
                                        ) : null}
                                    </DataTableCell>
                                </DataTableRow>
                            ))}
                        </DataTableBody>
                    </DataTable>
                </div>
            ) : (
                <p className={classes.muted}>{i18n.t('Results')}</p>
            )}
        </div>
    )

    return latest ? (
        <Section title={i18n.t('Latest enrichment')}>{body}</Section>
    ) : (
        <details className={classes.section}>
            <summary>
                {fmtDateTime(e.createdAt)} · {res.length} {i18n.t('Results')}
            </summary>
            {body}
        </details>
    )
}

export function SignalEnrichTab({ sig, onRefresh, toast }) {
    const [aiOk, setAiOk] = useState(null)
    const [busy, setBusy] = useState(false)
    const [progress, setProgress] = useState({})
    const evs = (sig.events || [])
        .filter((e) => e.stage === 'enrichment')
        .slice()
        .reverse()
    const srcs = sources().filter((s) => s.enabled)
    const blocked = enrichBlockedReason(sig)
    const facts = sharedFacts(sig)
    const canRun = can('triage') || can('assess')

    useEffect(() => {
        aiAvailable().then(setAiOk)
    }, [])

    const run = async (useAi) => {
        setBusy(true)
        setProgress({})
        try {
            await runEnrichment(sig, {
                useAi,
                onProgress: (id, st) =>
                    setProgress((p) => ({ ...p, [id]: st })),
            })
            toast(i18n.t('Enrichment saved on the signal.'), { success: true })
            onRefresh()
        } catch (e) {
            const msg = e.message || String(e)
            toast(i18n.t(msg) !== msg ? i18n.t(msg) : msg, { critical: true })
        } finally {
            setBusy(false)
        }
    }

    return (
        <div>
            <Section title={i18n.t('Enrichment')}>
                <p className={classes.sub}>
                    {i18n.t('What is shared with external sources and the AI model')}
                </p>
                {blocked ? (
                    <NoticeBox warning>
                        {i18n.t(
                            'This signal is restricted or confidential: enrichment is disabled (can be allowed in Configuration › AI).'
                        )}
                    </NoticeBox>
                ) : null}
                {aiOk ? <ExternalAiNotice /> : null}
                {aiOk === false ? (
                    <NoticeBox>
                        {i18n.t(
                            'AI is not configured yet; searches still work.'
                        )}{' '}
                        {can('configure') ? (
                            <Link to="/admin/ai" className={classes.link}>
                                {i18n.t('Configuration')} →
                            </Link>
                        ) : null}
                    </NoticeBox>
                ) : null}
                <details>
                    <summary>
                        🔒{' '}
                        {i18n.t(
                            'What is shared with external sources and the AI model'
                        )}
                    </summary>
                    <pre className={classes.preJson}>
                        {JSON.stringify(facts, null, 2)}
                    </pre>
                    <p className={classes.sub}>
                        {i18n.t(
                            'Never shared: reporter name, phone, organisation, the original report text and anything marked confidential.'
                        )}
                    </p>
                </details>
                <div className={classes.sub} style={{ marginTop: 8 }}>
                    {srcs.map((s) => (
                        <Tag key={s.id} neutral>
                            {s.name}
                        </Tag>
                    ))}
                </div>
                <div className={classes.row} style={{ marginTop: 12 }}>
                    <Button
                        primary
                        disabled={!!blocked || !canRun || busy || aiOk === false}
                        onClick={() => run(true)}
                    >
                        ✨ {i18n.t('Search sources and summarise with AI')}
                    </Button>
                    <Button
                        secondary
                        disabled={!!blocked || busy}
                        onClick={() => run(false)}
                    >
                        🔎 {i18n.t('Search sources only')}
                    </Button>
                </div>
                {Object.keys(progress).length ? (
                    <div className={classes.progress}>
                        {Object.entries(progress).map(([id, st]) => (
                            <span
                                key={id}
                                className={`${classes.chip} ${
                                    st.status === 'ok'
                                        ? classes.chipOk
                                        : st.status === 'error'
                                          ? classes.chipError
                                          : classes.chipRunning
                                }`}
                                title={st.error || ''}
                            >
                                {(st.status === 'ok'
                                    ? '✓ '
                                    : st.status === 'error'
                                      ? '✕ '
                                      : '⟳ ') +
                                    (id === 'ai'
                                        ? 'AI'
                                        : (srcs.find((s) => s.id === id) || {})
                                              .name || id) +
                                      (st.n !== undefined ? ` (${st.n})` : '')}
                            </span>
                        ))}
                    </div>
                ) : null}
            </Section>

            {!evs.length ? (
                <NoticeBox title={i18n.t('No enrichment yet.')}>
                    {i18n.t('No enrichment yet.')}
                </NoticeBox>
            ) : null}
            {evs.map((e, i) => (
                <EnrichmentCard
                    key={e.event}
                    sig={sig}
                    e={e}
                    latest={i === 0}
                    onRefresh={onRefresh}
                    toast={toast}
                />
            ))}
        </div>
    )
}
