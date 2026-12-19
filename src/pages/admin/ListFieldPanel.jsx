import i18n from '@dhis2/d2-i18n'
import { Button, NoticeBox } from '@dhis2/ui'
import { useToast } from 'dhis2-app-kit'
import { useState } from 'react'
import { useApp } from '../../app/AppProvider.jsx'
import classes from '../../App.module.css'
import { get } from '../../domain/api.js'
import { cfg, saveConfig } from '../../domain/config.js'
import { IDS } from '../../domain/ids.js'
import { isPartialData, serverListsReady } from '../../domain/store.js'
import { fmtDateTime } from '../../domain/time.js'
import { fillListField, listFieldChanges } from '../../domain/workflow.js'

/**
 * G-13: lists page on the server once every signal carries the derived list field. After the metadata update an
 * administrator fills it once here; new saves keep it current.
 */
export function ListFieldPanel() {
    const { S, me, reloadConfig, refreshSignals } = useApp()
    const toast = useToast()
    const [busy, setBusy] = useState(false)
    const [progress, setProgress] = useState('')
    const info = (cfg() || {}).listField
    const pending = listFieldChanges(S.signals || []).length

    const run = async () => {
        setBusy(true)
        setProgress('')
        try {
            if (isPartialData()) {
                throw new Error(
                    i18n.t('Not every signal is loaded. Reload the page and try again.')
                )
            }
            const p = await get(
                `/programs/${IDS.program}?fields=programTrackedEntityAttributes[trackedEntityAttribute[id]]`
            )
            const has = (p.programTrackedEntityAttributes || []).some(
                (x) => x.trackedEntityAttribute?.id === IDS.attributes.list
            )
            if (!has) {
                throw new Error(
                    i18n.t(
                        'The list field is not installed on this server yet. Import the updated metadata package first.'
                    )
                )
            }
            const res = await fillListField(S.signals, {
                onProgress: (d, n) =>
                    setProgress(i18n.t('{{d}} of {{n}} signals updated', { d, n })),
            })
            const c = {
                ...cfg(),
                listField: {
                    filledAt: new Date().toISOString(),
                    by: me.username,
                    signals: res.total,
                    written: res.written,
                },
            }
            await saveConfig(c, me.username)
            await reloadConfig?.()
            await refreshSignals?.()
            toast(
                i18n.t('List field filled: {{n}} signals updated. Lists now page on the server.', {
                    n: res.written,
                }),
                { success: true }
            )
        } catch (e) {
            toast(e.message || String(e), { critical: true })
        } finally {
            setBusy(false)
        }
    }

    return (
        <div className={classes.span2}>
            <NoticeBox
                title={i18n.t('Server-side list paging')}
                warning={!serverListsReady() || pending > 0}
            >
                {serverListsReady() && pending > 0
                    ? i18n.t(
                          'Paused: {{n}} signals have an out-of-date list field, for example after an edit outside this app. Lists use the loaded signals until you fill the list field again.',
                          { n: pending }
                      )
                    : serverListsReady()
                    ? i18n.t('On since {{at}}.', { at: fmtDateTime(info.filledAt) })
                    : i18n.t(
                          'Off. After importing the updated metadata package, fill the list field once so lists load one page at a time. This writes to every signal that needs it ({{n}} now).',
                          { n: pending }
                      )}
                {progress ? <div>{progress}</div> : null}
                <div style={{ marginTop: 8 }}>
                    <Button small loading={busy} disabled={busy} onClick={run}>
                        {i18n.t('Fill list field')}
                    </Button>
                </div>
            </NoticeBox>
        </div>
    )
}
