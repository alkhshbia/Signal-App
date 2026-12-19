import i18n from '@dhis2/d2-i18n'
import { Button, Checkbox, InputField, NoticeBox } from '@dhis2/ui'
import { useState } from 'react'
import classes from '../../App.module.css'
import { cfg, saveConfig } from '../../domain/config.js'
import { runScan } from '../../domain/ibs.js'
import { loadSignals } from '../../domain/store.js'

/**
 * IBS scan controls (preview + run). Shared by Configuration → IBS (admins)
 * and the IBS thresholds page (managers keep the scan, B-05).
 */
export function IbsScanControls({ disabled, me, toast, onDone }) {
    const [weeksBack, setWeeksBack] = useState('1')
    const [closeHist, setCloseHist] = useState(true)
    const [progress, setProgress] = useState('')
    const [preview, setPreview] = useState(null)
    const [busy, setBusy] = useState(false)

    const onProgress = (i, n) =>
        setProgress(i18n.t('Scanning {{i}}/{{n}}', { i, n }))

    const run = async (dryRun) => {
        setBusy(true)
        try {
            const res = await runScan({
                weeksBack: Number(weeksBack) || 1,
                dryRun,
                closeHistorical: closeHist,
                onProgress,
            })
            setProgress('')
            if (dryRun) {
                setPreview(res)
                return
            }
            const c = {
                ...cfg(),
                lastScan: {
                    at: new Date().toISOString(),
                    result: {
                        created: res.created,
                        historical: res.historical,
                        updated: res.updated,
                        skipped: res.skipped,
                    },
                },
            }
            await saveConfig(c, me.username)
            await onDone?.(c)
            await loadSignals()
            toast(
                i18n.t(
                    'Scan done: {{c}} created, {{u}} updated, {{s}} skipped',
                    { c: res.created, u: res.updated, s: res.skipped }
                ),
                { success: !res.errors.length, warning: !!res.errors.length }
            )
        } catch (e) {
            setProgress('')
            toast(e.message || String(e), { critical: true })
        } finally {
            setBusy(false)
        }
    }

    return (
        <>
            <div className={classes.row}>
                <InputField
                    type="number"
                    label={i18n.t('Weeks to scan')}
                    value={weeksBack}
                    onChange={({ value }) => setWeeksBack(value || '1')}
                    dense
                />
                <Checkbox
                    checked={closeHist}
                    label={i18n.t('Close historical')}
                    onChange={({ checked }) => setCloseHist(checked)}
                />
                <Button
                    secondary
                    disabled={disabled || busy}
                    onClick={() => run(true)}
                >
                    {i18n.t('Preview scan')}
                </Button>
                <Button
                    primary
                    disabled={disabled || busy}
                    loading={busy}
                    onClick={() => run(false)}
                >
                    {i18n.t('Run scan')}
                </Button>
            </div>
            {progress ? (
                <NoticeBox title={i18n.t('IBS scan')}>{progress}</NoticeBox>
            ) : null}
            {preview ? (
                <NoticeBox title={i18n.t('Scan preview')}>
                    {i18n.t(
                        '{{c}} would be created ({{h}} historical), {{s}} skipped',
                        {
                            c: preview.created,
                            h: preview.historical,
                            s: preview.skipped,
                        }
                    )}
                    {preview.errors?.length
                        ? ` · ${preview.errors.slice(0, 3).join('; ')}`
                        : ''}
                </NoticeBox>
            ) : null}
        </>
    )
}
