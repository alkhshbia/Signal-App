import i18n from '@dhis2/d2-i18n'
import {
    Button,
    Checkbox,
    CircularLoader,
    InputField,
    SingleSelectField,
    SingleSelectOption,
} from '@dhis2/ui'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { optionItems, selectOptions } from '../../app/shared.jsx'
import classes from '../../App.module.css'
import { dsGet } from '../../domain/api.js'
import { DEFAULT_EIOS, nextDue } from '../../domain/eios-core.js'
import { fmtDateTime } from '../../domain/time.js'

export function EiosTab({ draft, mark, S, toast }) {
    const e = { ...DEFAULT_EIOS, ...(draft.eios || {}) }
    const [state, setState] = useState(null)
    const ous = [...S.ous.values()]
        .filter((o) => o.level <= 2)
        .sort(
            (a, b) =>
                a.level - b.level || a.displayName.localeCompare(b.displayName)
        )
    const refresh = async () => {
        try {
            setState((await dsGet('eios-state', {})) || {})
        } catch (err) {
            toast(err.message, { critical: true })
        }
    }
    useEffect(() => {
        refresh()
    }, [])
    const INTERVALS = [0, 5, 10, 15, 30, 60, 120, 360]
    const nd = state ? nextDue(e, state) : null
    return (
        <div className={classes.stack}>
            <div className={classes.section}>
                <div className={classes.row}>
                    <h2 className={classes.sectionTitle} style={{ flex: 1 }}>
                        {i18n.t('EIOS status')}
                    </h2>
                    <Button
                        primary
                        small
                        onClick={async () => {
                            const st = (await dsGet('eios-state', {})) || {}
                            const { dsSet } = await import('../../domain/api.js')
                            await dsSet('eios-state', {
                                ...st,
                                requestedAt: new Date().toISOString(),
                                requestedBy: S.me?.username,
                            })
                            toast(i18n.t('Sync requested'), { success: true })
                            await refresh()
                        }}
                    >
                        {i18n.t('Sync now')}
                    </Button>
                    <Button small secondary onClick={refresh}>
                        {i18n.t('Refresh')}
                    </Button>
                    <a href="connector/eios-connector.zip" download>
                        {i18n.t('Download connector')}
                    </a>
                </div>
                <p className={classes.muted}>
                    {i18n.t(
                        'See documentation docs/eios-connector.md for deploy steps.'
                    )}
                </p>
                {state ? (
                    <p className={classes.muted}>
                        {i18n.t('Last run')}:{' '}
                        {state.lastRunAt
                            ? fmtDateTime(state.lastRunAt)
                            : '—'}
                        {' · '}
                        {i18n.t('Next')}:{' '}
                        {!e.enabled
                            ? i18n.t('Disabled')
                            : e.paused
                              ? i18n.t('Paused')
                              : Number(e.intervalMin) === 0
                                ? i18n.t('Manual only')
                                : nd
                                  ? fmtDateTime(nd.toISOString())
                                  : '—'}
                        {' · '}
                        {i18n.t('Imported')}:{' '}
                        {(state.totals && state.totals.created) || 0}
                        {' · '}
                        <Link to="/incoming?origin=EIOS">
                            {i18n.t('View imported signals')}
                        </Link>
                    </p>
                ) : (
                    <CircularLoader small />
                )}
            </div>
            <div className={`${classes.section} ${classes.formGrid}`}>
                <Checkbox
                    checked={!!e.enabled}
                    label={i18n.t('Import pinned EIOS articles')}
                    onChange={({ checked }) => mark('eios.enabled', checked)}
                />
                <Checkbox
                    checked={!!e.paused}
                    label={i18n.t('Pause')}
                    onChange={({ checked }) => mark('eios.paused', checked)}
                />
                <SingleSelectField
                    label={i18n.t('Environment')}
                    selected={e.env || 'sandbox'}
                    onChange={({ selected }) => mark('eios.env', selected)}
                    dense
                >
                    <SingleSelectOption
                        value="sandbox"
                        label={i18n.t('Sandbox')}
                    />
                    <SingleSelectOption
                        value="production"
                        label={i18n.t('Production')}
                    />
                </SingleSelectField>
                <SingleSelectField
                    label={i18n.t('Interval')}
                    selected={String(e.intervalMin ?? 10)}
                    onChange={({ selected }) =>
                        mark('eios.intervalMin', Number(selected))
                    }
                    dense
                >
                    {INTERVALS.map((m) => (
                        <SingleSelectOption
                            key={m}
                            value={String(m)}
                            label={
                                m === 0
                                    ? i18n.t('Manual only')
                                    : m < 60
                                      ? `${m} min`
                                      : `${m / 60} h`
                            }
                        />
                    ))}
                </SingleSelectField>
                <InputField
                    label={i18n.t('Community')}
                    value={e.community || ''}
                    onChange={({ value }) => mark('eios.community', value)}
                    dense
                />
                <InputField
                    label={i18n.t('Board IDs')}
                    value={e.boardIds || ''}
                    onChange={({ value }) => mark('eios.boardIds', value)}
                    dense
                />
                <SingleSelectField
                    label={i18n.t('Org unit')}
                    selected={e.orgUnit || ''}
                    clearable
                    onChange={({ selected }) =>
                        mark('eios.orgUnit', selected || '')
                    }
                    dense
                >
                    {ous.map((o) => (
                        <SingleSelectOption
                            key={o.id}
                            value={o.id}
                            label={`${'— '.repeat(Math.max(0, o.level - 1))}${o.displayName}`}
                        />
                    ))}
                </SingleSelectField>
                <SingleSelectField
                    label={i18n.t('Default hazard')}
                    selected={e.defaultHazard || 'UNK_UNKNOWN'}
                    onChange={({ selected }) =>
                        mark('eios.defaultHazard', selected)
                    }
                    dense
                >
                    {selectOptions(optionItems('hazard'))}
                </SingleSelectField>
            </div>
        </div>
    )
}
