import i18n from '@dhis2/d2-i18n'
import {
    Button,
    Checkbox,
} from '@dhis2/ui'
import { useState } from 'react'
import classes from '../../App.module.css'
import { sources as allSources, sourceRouteStatus } from '../../domain/enrich.js'

export function SourcesTab({ draft, update, toast }) {
    const saved = draft.enrichSources || []
    const list = allSources().map((s) => ({
        ...s,
        ...(saved.find((x) => x.id === s.id) || {}),
    }))
    const [log, setLog] = useState('')
    const upd = (src, patch) => {
        update((d) => {
            d.enrichSources = d.enrichSources || []
            const i = d.enrichSources.findIndex((x) => x.id === src.id)
            if (i > -1) {Object.assign(d.enrichSources[i], patch)}
            else {d.enrichSources.push({ id: src.id, ...patch })}
        })
    }
    return (
        <div className={classes.stack}>
            <div className={classes.section}>
                <p>
                    {i18n.t(
                        'External enrichment sources (RSS, APIs). Every source runs through a DHIS2 route, which keeps credentials server-side.'
                    )}
                </p>
                <p className={classes.muted}>
                    {i18n.t(
                        'A DHIS2 administrator creates one route per source in the Route Manager app, with the code and URL below and any credentials. This app only checks and runs them.'
                    )}
                </p>
                <Button
                    secondary
                    onClick={async () => {
                        setLog(i18n.t('Loading…'))
                        try {
                            const r = await sourceRouteStatus()
                            setLog(
                                r
                                    .map(
                                        (x) =>
                                            `${x.exists && !x.disabled ? '✓' : '✕'} ${x.code} → ${x.url || '?'}${x.credentials ? ' (credentials)' : ''}${x.error ? ' – ' + x.error : ''}`
                                    )
                                    .join('\n')
                            )
                        } catch (e) {
                            setLog(e.message)
                            toast(e.message, { critical: true })
                        }
                    }}
                >
                    {i18n.t('Check connections')}
                </Button>
                {log ? <pre className={classes.preLog}>{log}</pre> : null}
            </div>
            <div className={classes.section}>
                <table className={classes.dataTable}>
                    <thead>
                        <tr>
                            <th>{i18n.t('Enabled')}</th>
                            <th>{i18n.t('Source')}</th>
                            <th>{i18n.t('Type')}</th>
                            <th>{i18n.t('URL')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {list.map((src) => (
                            <tr key={src.id}>
                                <td>
                                    <Checkbox
                                        checked={!!src.enabled}
                                        onChange={({ checked }) =>
                                            upd(src, { enabled: checked })
                                        }
                                    />
                                </td>
                                <td>
                                    {src.name}
                                    <div className={classes.muted}>
                                        {i18n.t('Via route')} sig-src-{src.id}
                                    </div>
                                </td>
                                <td>{src.type}</td>
                                <td className={classes.muted}>
                                    {src.url || i18n.t('Built-in')}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    )
}
