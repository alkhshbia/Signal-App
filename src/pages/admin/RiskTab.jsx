import i18n from '@dhis2/d2-i18n'
import { NoticeBox, SingleSelectField, TextAreaField } from '@dhis2/ui'
import { useEffect, useState } from 'react'
import { optionItems, selectOptions } from '../../app/shared.jsx'
import classes from '../../App.module.css'
import { qiraProblems } from '../../domain/config.js'

export function RiskTab({ draft, mark, update }) {
    const [jsonText, setJsonText] = useState(() =>
        JSON.stringify(draft.risk?.qira || {}, null, 2)
    )
    const [jsonErr, setJsonErr] = useState('')
    useEffect(() => {
        setJsonText(JSON.stringify(draft.risk?.qira || {}, null, 2))
    }, [draft.risk?.qira])
    return (
        <div className={classes.section}>
            {qiraProblems().length ? (
                <NoticeBox error title={i18n.t('QIRA rules replaced')}>
                    {i18n.t(
                        'Some saved QIRA scoring rules are not valid. They stay as saved, but scoring uses the default QIRA rules until they are fixed here.'
                    )}{' '}
                    {qiraProblems()
                        .map((p) => `${p.index + 1}: ${p.error}`)
                        .join('; ')}
                </NoticeBox>
            ) : null}
            <NoticeBox warning title={i18n.t('QIRA draft')}>
                {i18n.t(
                    'QIRA scoring is draft. Align scoring rules and actions with the WHO QIRA user manual before operational use.'
                )}
            </NoticeBox>
            <div style={{ marginTop: 12 }}>
                <SingleSelectField
                    label={i18n.t('Default risk tool')}
                    selected={draft.risk?.defaultTool || 'QIRA'}
                    onChange={({ selected }) =>
                        mark('risk.defaultTool', selected)
                    }
                    dense
                >
                    {selectOptions(optionItems('raTool'))}
                </SingleSelectField>
            </div>
            <h3>QIRA – {i18n.t('Edit JSON')}</h3>
            <TextAreaField
                className={classes.mono}
                value={jsonText}
                rows={20}
                onChange={({ value }) => {
                    setJsonText(value)
                    try {
                        const parsed = JSON.parse(value)
                        update((d) => {
                            d.risk.qira = parsed
                        })
                        setJsonErr('')
                    } catch (e) {
                        setJsonErr(e.message)
                    }
                }}
            />
            {jsonErr ? (
                <p className={classes.checkBad}>
                    {i18n.t('Invalid JSON')}: {jsonErr}
                </p>
            ) : null}
        </div>
    )
}
