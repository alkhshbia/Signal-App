import i18n from '@dhis2/d2-i18n'
import {
    Checkbox,
    InputField,
    SingleSelectField,
    SingleSelectOption,
    MultiSelectField,
    MultiSelectOption,
} from '@dhis2/ui'
import { SUPPORTED_LANGS as LANGS } from 'dhis2-i18n-kit'
import { useMemo } from 'react'
import { selectOptions } from '../../app/shared.jsx'
import classes from '../../App.module.css'
import { OPTION_CODES } from '../../domain/ids.js'
import { optLabel } from '../../domain/options.js'
import { ListFieldPanel } from './ListFieldPanel.jsx'

export function GeneralTab({ draft, mark, S }) {
    const levels = useMemo(
        () => [...new Set([...S.ous.values()].map((o) => o.level))].sort(),
        [S.ous]
    )
    return (
        <div className={`${classes.section} ${classes.formGrid}`}>
            <ListFieldPanel />
            <InputField
                label={i18n.t('Country code')}
                value={draft.countryCode || ''}
                onChange={({ value }) => mark('countryCode', value)}
                dense
            />
            <InputField
                label={i18n.t('Display time zone')}
                value={draft.timeZone || ''}
                onChange={({ value }) => mark('timeZone', value)}
                dense
                helpText={i18n.t(
                    'An IANA time zone such as UTC or Europe/Geneva (empty: the browser time zone)'
                )}
            />
            <InputField
                label={i18n.t('Neighbouring countries')}
                value={(draft.enrichNeighbours || []).join(', ')}
                onChange={({ value }) =>
                    mark(
                        'enrichNeighbours',
                        value.split(',').map((x) => x.replace(/^\s+/, ''))
                    )
                }
                dense
                helpText={i18n.t(
                    'Comma-separated names used by enrichment searches for cross-border context. Empty: no neighbour search.'
                )}
            />
            <InputField
                label={i18n.t('Map tile server URL')}
                value={(draft.mapTiles || {}).url ?? ''}
                onChange={({ value }) => mark('mapTiles.url', value)}
                dense
                helpText={i18n.t(
                    'The only internet host the app loads from. Leave empty for maps without background tiles.'
                )}
            />
            <InputField
                label={i18n.t('Map tile attribution')}
                value={(draft.mapTiles || {}).attribution || ''}
                onChange={({ value }) => mark('mapTiles.attribution', value)}
                dense
            />
            <SingleSelectField
                label={i18n.t('Default language')}
                selected={draft.defaultLang || 'en'}
                onChange={({ selected }) => mark('defaultLang', selected)}
                dense
            >
                {selectOptions(LANGS)}
            </SingleSelectField>
            <MultiSelectField
                label={i18n.t('Official channels')}
                selected={draft.officialChannels || []}
                onChange={({ selected }) => mark('officialChannels', selected)}
                dense
            >
                {OPTION_CODES.source.map((c) => (
                    <MultiSelectOption
                        key={c}
                        value={c}
                        label={optLabel('source', c)}
                    />
                ))}
            </MultiSelectField>
            <InputField
                type="number"
                label={i18n.t('Historical weeks')}
                value={String(draft.historicalWeeks ?? 4)}
                onChange={({ value }) =>
                    mark('historicalWeeks', Number(value) || 1)
                }
                dense
            />
            <InputField
                type="number"
                label={i18n.t('Duplicate window (days)')}
                value={String(draft.dup?.days ?? 7)}
                onChange={({ value }) => mark('dup.days', Number(value) || 1)}
                dense
            />
            <SingleSelectField
                label={i18n.t('Duplicate area level')}
                selected={String(draft.dup?.level ?? 2)}
                onChange={({ selected }) =>
                    mark('dup.level', Number(selected) || 2)
                }
                dense
            >
                {levels.map((l) => (
                    <SingleSelectOption
                        key={l}
                        value={String(l)}
                        label={`L${l}`}
                    />
                ))}
            </SingleSelectField>
            <Checkbox
                checked={!!draft.dup?.text}
                label={i18n.t('Match duplicate by title text')}
                onChange={({ checked }) => mark('dup.text', checked)}
            />
            <Checkbox
                checked={!!draft.autoNotify}
                label={i18n.t('Auto-notify on rules')}
                onChange={({ checked }) => mark('autoNotify', checked)}
            />
            <div className={classes.span2}>
                <h3>{i18n.t('Climate integration')}</h3>
                <p className={classes.muted}>
                    {i18n.t('Climate is disabled by default. Configure only deployment-managed routes here; credentials never belong in this configuration.')}
                </p>
            </div>
            <Checkbox
                checked={!!draft.climate?.enabled}
                label={i18n.t('Enable Climate integration')}
                onChange={({ checked }) => mark('climate.enabled', checked)}
            />
            <InputField
                label={i18n.t('Approved provider route ID')}
                value={draft.climate?.approvedRouteId || ''}
                onChange={({ value }) => mark('climate.approvedRouteId', value.trim())}
                dense
                helpText={i18n.t('Optional DHIS2 route identifier configured by deployment administrators.')}
            />
            <InputField
                label={i18n.t('Earth Engine project reference')}
                value={draft.climate?.earthEngineProjectRef || ''}
                onChange={({ value }) => mark('climate.earthEngineProjectRef', value.trim())}
                dense
                helpText={i18n.t('Reference only; credentials are deployment-managed and are not stored here.')}
            />
            <SingleSelectField
                label={i18n.t('Climate source policy')}
                selected={draft.climate?.sourcePolicy || 'approved-route-only'}
                onChange={({ selected }) => mark('climate.sourcePolicy', selected)}
                dense
            >
                <SingleSelectOption value="approved-route-only" label={i18n.t('Approved route only')} />
                <SingleSelectOption value="deployment-managed" label={i18n.t('Deployment-managed connector')} />
            </SingleSelectField>
            <SingleSelectField
                label={i18n.t('Default temporal resolution')}
                selected={draft.climate?.defaultTemporalResolution || 'weekly'}
                onChange={({ selected }) => mark('climate.defaultTemporalResolution', selected)}
                dense
            >
                {['daily', 'weekly', 'monthly', 'seasonal'].map((value) => <SingleSelectOption key={value} value={value} label={value} />)}
            </SingleSelectField>
            <SingleSelectField
                label={i18n.t('Default spatial resolution')}
                selected={draft.climate?.defaultSpatialResolution || 'organisationUnit'}
                onChange={({ selected }) => mark('climate.defaultSpatialResolution', selected)}
                dense
            >
                <SingleSelectOption value="organisationUnit" label={i18n.t('Organisation unit')} />
                <SingleSelectOption value="point" label={i18n.t('Point')} />
                <SingleSelectOption value="polygon" label={i18n.t('Polygon')} />
            </SingleSelectField>
            <Checkbox
                checked={!!draft.climate?.signalCreationDefault}
                label={i18n.t('Allow configured Climate rules to create Signals')}
                onChange={({ checked }) => mark('climate.signalCreationDefault', checked)}
            />
            <SingleSelectField
                label={i18n.t('Alert eligibility policy')}
                selected={draft.climate?.alertEligibilityPolicy || 'workflow-only'}
                onChange={({ selected }) => mark('climate.alertEligibilityPolicy', selected)}
                dense
                helpText={i18n.t('Climate never creates an Alert directly; existing risk and early-action workflow remains authoritative.')}
            >
                <SingleSelectOption value="workflow-only" label={i18n.t('Eligible through existing workflow')} />
                <SingleSelectOption value="never" label={i18n.t('Never eligible')} />
            </SingleSelectField>
            <InputField type="number" label={i18n.t('Climate stale threshold (hours)')} value={String(draft.climate?.staleAfterHours ?? 72)} onChange={({ value }) => mark('climate.staleAfterHours', Number(value) || 1)} dense />
            <InputField type="number" label={i18n.t('Climate retention (days)')} value={String(draft.climate?.retentionDays ?? 730)} onChange={({ value }) => mark('climate.retentionDays', Number(value) || 1)} dense />
            <InputField
                label={i18n.t('Permitted organisation-unit IDs')}
                value={(draft.climate?.permittedOrganisationUnits || []).join(', ')}
                onChange={({ value }) => mark('climate.permittedOrganisationUnits', value.split(',').map((id) => id.trim()).filter(Boolean))}
                dense
                helpText={i18n.t('Comma-separated DHIS2 IDs; leave empty to use the configured mapping scope.')}
            />
            <div className={classes.span2}>
                <h3>{i18n.t('Report settings')}</h3>
            </div>
            <InputField
                label={i18n.t('Report organisation')}
                value={draft.reportOrg || ''}
                onChange={({ value }) => mark('reportOrg', value)}
                dense
            />
            <InputField
                label={i18n.t('Email footer')}
                value={draft.emailFooter || ''}
                onChange={({ value }) => mark('emailFooter', value)}
                dense
            />
        </div>
    )
}
