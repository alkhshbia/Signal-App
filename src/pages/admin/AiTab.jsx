import i18n from '@dhis2/d2-i18n'
import {
    Button,
    Checkbox,
    InputField,
    SingleSelectField,
    SingleSelectOption,
} from '@dhis2/ui'
import { useEffect, useState } from 'react'
import { ExternalAiNotice } from '../../app/ExternalAiNotice.jsx'
import classes from '../../App.module.css'
import {
    AI_ROUTE_CODE,
    PROVIDERS,
    aiCfg,
    aiChat,
    aiRouteSpec,
    clearRouteCache,
    findRoute,
} from '../../domain/ai.js'
import { cfg } from '../../domain/config.js'

export function AiTab({ draft, mark, update }) {
    const a = { ...aiCfg(), ...(draft.ai || {}) }
    const [status, setStatus] = useState(i18n.t('Loading…'))
    const [out, setOut] = useState('')

    const spec = aiRouteSpec(a.provider, a.endpoint)
    const check = () => {
        clearRouteCache()
        return findRoute(a.routeCode || AI_ROUTE_CODE)
            .then((r) =>
                setStatus(
                    r
                        ? `✓ ${i18n.t('Route OK')}: ${r.name} → ${r.url}`
                        : `✕ ${i18n.t('Route missing')}`
                )
            )
            .catch((e) => setStatus(e.message))
    }
    useEffect(() => {
        check()
    }, [a.routeCode])

    return (
        <div className={`${classes.section} ${classes.formGrid}`}>
            <div className={classes.span2}>
                <p>
                    {i18n.t(
                        'AI calls go through a DHIS2 route so the API key stays server-side. A DHIS2 administrator creates the route in the Route Manager app; this app never asks for or stores the key.'
                    )}
                </p>
                <pre className={classes.preLog}>
                    {[
                        `code: ${spec.code}`,
                        `url: ${spec.url}`,
                        spec.authHeader ? `auth (api-headers): ${spec.authHeader}` : '',
                        spec.extraHeaders ? `headers: ${spec.extraHeaders}` : '',
                        `responseTimeoutSeconds: ${spec.timeoutSeconds}`,
                    ]
                        .filter(Boolean)
                        .join('\n')}
                </pre>
            </div>
            <div className={classes.span2}>
                <ExternalAiNotice ai={a} />
            </div>
            <Checkbox
                checked={!!a.enabled}
                disabled={!a.provider}
                label={
                    a.provider
                        ? i18n.t('Enable AI')
                        : `${i18n.t('Enable AI')} (${i18n.t('Choose a provider first.')})`
                }
                onChange={({ checked }) => {
                    update((d) => {
                        d.ai = { ...aiCfg(), ...(d.ai || {}), enabled: checked }
                    })
                }}
            />
            <SingleSelectField
                label={i18n.t('Provider')}
                selected={a.provider || undefined}
                placeholder={i18n.t('No provider selected')}
                helpText={i18n.t(
                    'Local servers keep data on your network. Hosted providers receive the shared facts outside DHIS2.'
                )}
                onChange={({ selected }) => {
                    const p = PROVIDERS[selected]
                    update((d) => {
                        d.ai = {
                            ...aiCfg(),
                            ...(d.ai || {}),
                            provider: selected,
                            endpoint: p.endpoint,
                            model: p.model,
                        }
                    })
                }}
                dense
            >
                {Object.entries(PROVIDERS).map(([k, p]) => (
                    <SingleSelectOption
                        key={k}
                        value={k}
                        label={p.label}
                    />
                ))}
            </SingleSelectField>
            <InputField
                label={i18n.t('Model')}
                value={a.model || ''}
                onChange={({ value }) => mark('ai.model', value)}
                dense
            />
            <div className={classes.span2}>
                <InputField
                    label={i18n.t('Endpoint')}
                    value={a.endpoint || PROVIDERS[a.provider]?.endpoint || ''}
                    onChange={({ value }) => mark('ai.endpoint', value)}
                    dense
                />
            </div>
            <div className={`${classes.span2} ${classes.row}`}>
                <Button secondary onClick={check}>
                    {i18n.t('Check route')}
                </Button>
                <Button
                    secondary
                    onClick={async () => {
                        setOut(i18n.t('Loading…'))
                        try {
                            const prev = cfg().ai
                            cfg().ai = { ...a }
                            const r = await aiChat(
                                [
                                    {
                                        role: 'user',
                                        content: 'Reply with the single word OK.',
                                    },
                                ],
                                { maxTokens: 10 }
                            )
                            cfg().ai = prev
                            setOut(
                                `✓ ${r.provider}/${r.model} · ${r.ms} ms · "${r.text.trim().slice(0, 60)}"`
                            )
                        } catch (e) {
                            setOut(`✕ ${e.message}`)
                        }
                    }}
                >
                    {i18n.t('Test AI')}
                </Button>
            </div>
            <div className={classes.span2}>
                <p className={classes.muted}>{status}</p>
                {out ? <pre className={classes.preLog}>{out}</pre> : null}
            </div>
            <Checkbox
                checked={!!a.shareTitle}
                label={i18n.t('Share signal title with AI')}
                onChange={({ checked }) => mark('ai.shareTitle', checked)}
            />
            <Checkbox
                checked={!!a.allowConfidential}
                label={i18n.t('Allow confidential signals')}
                onChange={({ checked }) =>
                    mark('ai.allowConfidential', checked)
                }
            />
            <Checkbox
                checked={!!a.autoAtTriage}
                label={i18n.t('Auto-enrich at triage')}
                onChange={({ checked }) => mark('ai.autoAtTriage', checked)}
            />
        </div>
    )
}
