import i18n from '@dhis2/d2-i18n'
import {
    Button,
    CircularLoader,
    NoticeBox,
} from '@dhis2/ui'
import { useEffect, useState } from 'react'
import classes from '../../App.module.css'
import { dsGet } from '../../domain/api.js'
import { cfg, mergePrivate, splitPrivate } from '../../domain/config.js'
import { fmtDateTime } from '../../domain/time.js'

export function HistoryTab({ setDraft, setDirty, navigate, toast }) {
    const [hist, setHist] = useState(null)
    useEffect(() => {
        dsGet('config-history', []).then((h) => setHist(h || []))
    }, [])
    if (!hist) {
        return (
            <div className={classes.loading}>
                <CircularLoader />
            </div>
        )
    }
    if (!hist.length) {
        return <NoticeBox>{i18n.t('No history yet')}</NoticeBox>
    }
    return (
        <div className={classes.section}>
            <table className={classes.dataTable}>
                <tbody>
                    {hist.map((c, i) => (
                        <tr key={i}>
                            <td>{fmtDateTime(c.updatedAt)}</td>
                            <td>{c.updatedBy || ''}</td>
                            <td>
                                <Button
                                    small
                                    secondary
                                    onClick={() => {
                                        // History holds no contacts or typed addresses: keep the current ones.
                                        const cur = cfg()
                                        setDraft({
                                            ...mergePrivate(
                                                JSON.parse(JSON.stringify(c)),
                                                splitPrivate(cur).priv
                                            ),
                                            _privateReadable: cur._privateReadable,
                                        })
                                        setDirty(true)
                                        navigate('/admin/general')
                                        toast(
                                            i18n.t(
                                                'Revision loaded – press Save to restore'
                                            ),
                                            { success: true }
                                        )
                                    }}
                                >
                                    {i18n.t('Restore')}
                                </Button>
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    )
}
