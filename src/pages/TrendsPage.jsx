import i18n from '@dhis2/d2-i18n'
import {
    Button,
    ButtonStrip,
    Checkbox,
    InputField,
    NoticeBox,
    SingleSelectField,
} from '@dhis2/ui'
import { PageHeader } from 'dhis2-app-kit'
import { useEffect, useMemo, useState } from 'react'
import { useApp } from '../app/AppProvider.jsx'
import { ChartHost, optionItems, selectOptions } from '../app/shared.jsx'
import classes from '../App.module.css'
import { loadCases } from '../domain/casesRegistry.js'
import {
    epiCurve,
    geoHasPolygons,
    hbars,
    lines,
    loadGeo,
    mapSvg,
    PALETTE,
} from '../domain/charts.js'
import { cfg } from '../domain/config.js'
import { downloadCsv } from '../domain/exportGuard.js'
import { loadOuPopulation, placeTableRows } from '../domain/maps.js'
import { optLabel } from '../domain/options.js'
import {
    computeSiteKpis,
    loadReportingSites,
    weekStartOf,
} from '../domain/reportingSites.js'
import { ouAncestor, ouName, S as storeS } from '../domain/store.js'
import { fmtDateTime } from '../domain/time.js'
import {
    loadTrendsPrefs,
    saveTrendsPrefs,
    signalsByHazardGroup,
    signalsOverTime,
} from '../domain/trends.js'
import {
    absoluteThreshold,
    activeWeeks,
    alertOutcome,
    caseMatches,
    casesByPlaceFrom,
    casesInPeriod,
    crossedWeeks,
    deathsByPlaceFrom,
    defaultTrendRange,
    hazardBreakdown,
    headerFigures,
    leadingPlace,
    MISSING_PLACE,
    methodSplit,
    partitionTestCases,
    partitionTestSignals,
    pctChange,
    personBreakdown,
    placeRates,
    previousPeriod,
    reconcileSurveillanceCounts,
    samePeriodLastYear,
    selectedPeriod,
    signalMatches,
    signalsInPeriod,
    surveillanceLines,
    thresholdForHazard,
    weeklyEpiSeries,
    weeklyTotal,
} from '../domain/trendsEpi.js'

function localToday() {
    const now = new Date()
    const month = String(now.getMonth() + 1).padStart(2, '0')
    const day = String(now.getDate()).padStart(2, '0')
    return `${now.getFullYear()}-${month}-${day}`
}

function placeLabel(id) {
    if (id === MISSING_PLACE) {
        return i18n.t('Place field missing')
    }
    return ouName(id) || id
}

function hazardName(code) {
    if (!code || code === '__missing_hazard__') {
        return i18n.t('Hazard field missing')
    }
    return optLabel('hazard', code) || code
}

function methodName(code) {
    if (code === '__missing_method__') {
        return i18n.t('Method field missing')
    }
    if (code === '__missing_link__') {
        return i18n.t('Linked signal missing')
    }
    return optLabel('method', code) || code
}

function BreakdownTable({ rows, nameOf }) {
    return (
        <div className={classes.tableWrap}>
            <table className={classes.dataTable}>
                <thead>
                    <tr>
                        <th>{i18n.t('Group')}</th>
                        <th>{i18n.t('Signals')}</th>
                        <th>{i18n.t('Cases')}</th>
                        <th>{i18n.t('Deaths')}</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.length ? (
                        rows.map((row) => (
                            <tr key={row.key}>
                                <td>{nameOf(row.key)}</td>
                                <td>{row.signals}</td>
                                <td>{row.cases}</td>
                                <td>{row.deaths}</td>
                            </tr>
                        ))
                    ) : (
                        <tr>
                            <td colSpan={4}>{i18n.t('No records in this selection.')}</td>
                        </tr>
                    )}
                </tbody>
            </table>
        </div>
    )
}

function changeLabel(value) {
    if (value == null) {
        return i18n.t('From 0')
    }
    if (value === 0) {
        return i18n.t('Unchanged')
    }
    return `${value > 0 ? '+' : ''}${value}%`
}

export default function TrendsPage() {
    const { S, version } = useApp()
    const [hazard, setHazard] = useState('')
    const [hazardGroup, setHazardGroup] = useState('')
    const [region, setRegion] = useState('')
    const [source, setSource] = useState('')
    const openingRange = defaultTrendRange(localToday())
    const [from, setFrom] = useState(openingRange.from)
    const [to, setTo] = useState(openingRange.to)
    const [includeTest, setIncludeTest] = useState(false)
    const [showEmptyWeeks, setShowEmptyWeeks] = useState(false)
    const [geo, setGeo] = useState(null)
    const [popByOu, setPopByOu] = useState(() => new Map())
    const [caseRows, setCaseRows] = useState([])
    const [casesLoaded, setCasesLoaded] = useState(false)
    const [siteState, setSiteState] = useState(null)
    const [updatedAt] = useState(() => new Date())
    const [prefsReady, setPrefsReady] = useState(false)

    useEffect(() => {
        loadTrendsPrefs()
            .then((p) => {
                if (p.hazard) {
                    setHazard(p.hazard)
                }
                if (p.hazardGroup) {
                    setHazardGroup(p.hazardGroup)
                }
                if (p.region) {
                    setRegion(p.region)
                }
                if (p.source) {
                    setSource(p.source)
                }
                if (p.from && p.to && p.from < p.to) {
                    const start = Date.parse(`${p.from}T00:00:00Z`)
                    const end = Date.parse(`${p.to}T00:00:00Z`)
                    const days = (end - start) / 86400000
                    if (days >= 6) {
                        setFrom(p.from)
                        setTo(p.to)
                    }
                }
            })
            .then(() => setPrefsReady(true))
            .catch(() => {
                // Keep autosave disabled when reading private preferences fails.
                // Saving defaults here could overwrite a user's existing settings.
            })
        loadGeo()
            .then(setGeo)
            .catch(() => setGeo(new Map()))
        loadOuPopulation()
            .then(setPopByOu)
            .catch(() => setPopByOu(new Map()))
        loadCases()
            .then((rows) => {
                setCaseRows(rows || [])
                setCasesLoaded(true)
            })
            .catch(() => {
                setCaseRows([])
                setCasesLoaded(true)
            })
        loadReportingSites()
            .then(setSiteState)
            .catch(() => setSiteState({ sites: [], weeks: [] }))
    }, [])

    useEffect(() => {
        if (!prefsReady) {
            return
        }
        saveTrendsPrefs({ hazard, hazardGroup, region, source, from, to }).catch(
            () => {}
        )
    }, [prefsReady, hazard, hazardGroup, region, source, from, to])

    const regions = useMemo(() => {
        const set = new Map()
        for (const s of S.signals || []) {
            const id = ouAncestor(s.orgUnit, 2) || s.orgUnit
            if (id) {
                set.set(id, ouName(id) || id)
            }
        }
        return [...set.entries()]
            .map(([value, label]) => ({ value, label }))
            .sort((a, b) => a.label.localeCompare(b.label))
    }, [S.signals, version])

    const filters = useMemo(
        () => ({ hazard, hazardGroup, region, source }),
        [hazard, hazardGroup, region, source]
    )
    const signalsById = useMemo(() => {
        const map = new Map()
        for (const s of S.signals || []) {
            map.set(s.id, s)
        }
        return map
    }, [S.signals, version])

    const matchedSignals = useMemo(
        () => (S.signals || []).filter((s) => signalMatches(s, filters)),
        [S.signals, filters, version]
    )
    const testSignals = useMemo(
        () => partitionTestSignals(matchedSignals, includeTest),
        [matchedSignals, includeTest]
    )
    const matchedCases = useMemo(
        () =>
            (caseRows || []).filter((row) =>
                caseMatches(row, filters, signalsById)
            ),
        [caseRows, filters, signalsById]
    )
    const testCases = useMemo(
        () => partitionTestCases(matchedCases, signalsById, includeTest),
        [matchedCases, signalsById, includeTest]
    )
    const scopedSignals = testSignals.signals
    const scopedCases = testCases.cases
    const useCases = casesLoaded && caseRows.length > 0
    const period = useMemo(
        () => selectedPeriod(scopedSignals, scopedCases, from, to),
        [scopedSignals, scopedCases, from, to]
    )
    const periodSignals = useMemo(
        () => signalsInPeriod(scopedSignals, period.from, period.to),
        [scopedSignals, period]
    )
    const periodCases = useMemo(
        () => casesInPeriod(scopedCases, period.from, period.to),
        [scopedCases, period]
    )
    const epiSeries = useMemo(
        () =>
            weeklyEpiSeries({
                signals: scopedSignals,
                cases: scopedCases,
                useCases,
                from: period.from,
                to: period.to,
            }),
        [scopedSignals, scopedCases, useCases, period]
    )
    const figures = useMemo(
        () =>
            headerFigures({
                signals: periodSignals,
                cases: periodCases,
                useCases,
            }),
        [periodSignals, periodCases, useCases]
    )
    const rule = useMemo(
        () => thresholdForHazard(cfg()?.ibsRules || [], hazard),
        [hazard, version]
    )
    const ibsThreshold = absoluteThreshold(rule)
    const crossed = useMemo(
        () => crossedWeeks(epiSeries, ibsThreshold),
        [epiSeries, ibsThreshold]
    )
    const bounds = useMemo(() => {
        const prev = previousPeriod(period.from, period.to)
        const last = samePeriodLastYear(period.from, period.to)
        const figuresFor = (range) =>
            headerFigures({
                signals: signalsInPeriod(scopedSignals, range.from, range.to),
                cases: casesInPeriod(scopedCases, range.from, range.to),
                useCases,
            })
        return {
            prev,
            last,
            previous: figuresFor(prev),
            lastYear: figuresFor(last),
        }
    }, [period, scopedSignals, scopedCases, useCases])
    const person = useMemo(() => personBreakdown(periodCases), [periodCases])
    const placeCases = useMemo(
        () =>
            casesByPlaceFrom({
                signals: periodSignals,
                cases: periodCases,
                useCases,
            }),
        [periodSignals, periodCases, useCases]
    )
    const rates = useMemo(
        () =>
            placeRates(placeCases, popByOu, [
                ...(storeS.ous?.values?.() || []),
            ]),
        [placeCases, popByOu, version]
    )
    const placeRows = useMemo(
        () =>
            placeTableRows(placeCases, placeLabel).map((row) => ({
                ...row,
                rate:
                    rates.mode === 'rate' && rates.values.has(row.id)
                        ? rates.values.get(row.id)
                        : null,
            })),
        [placeCases, rates]
    )
    const weeks = useMemo(() => activeWeeks(epiSeries), [epiSeries])
    const total = useMemo(() => weeklyTotal(epiSeries), [epiSeries])
    const tableRows = showEmptyWeeks ? epiSeries : weeks.shown
    const siteKpis = useMemo(() => {
        if (!siteState || !(siteState.sites || []).length) {
            return null
        }
        const sites = (siteState.sites || []).filter((site) => {
            if (site.active === false) {
                return false
            }
            if (!region) {
                return true
            }
            const ou = site.orgUnitId || site.id
            return (ouAncestor(ou, 2) || ou) === region
        })
        if (!sites.length) {
            return null
        }
        const weekStart = weekStartOf(period.to || undefined)
        return computeSiteKpis({ ...siteState, sites }, weekStart)
    }, [siteState, region, period.to, version])
    const leading = useMemo(
        () => leadingPlace(placeCases, placeLabel),
        [placeCases, version]
    )
    const placeDeaths = useMemo(
        () =>
            deathsByPlaceFrom({
                signals: periodSignals,
                cases: periodCases,
                useCases,
            }),
        [periodSignals, periodCases, useCases]
    )
    const hazards = useMemo(
        () =>
            hazardBreakdown({
                signals: periodSignals,
                cases: periodCases,
                useCases,
            }),
        [periodSignals, periodCases, useCases]
    )
    const methods = useMemo(
        () =>
            methodSplit({
                signals: periodSignals,
                cases: periodCases,
                useCases,
                signalsById,
            }),
        [periodSignals, periodCases, useCases, signalsById]
    )
    const outcomes = useMemo(
        () => alertOutcome(periodSignals),
        [periodSignals]
    )
    const reconciled = useMemo(
        () =>
            reconcileSurveillanceCounts({
                figures,
                series: epiSeries,
                placeCases,
                placeDeaths,
            }),
        [figures, epiSeries, placeCases, placeDeaths]
    )
    const interpretation = useMemo(
        () =>
            surveillanceLines({
                hazardLabel: hazard
                    ? optLabel('hazard', hazard)
                    : hazardGroup
                      ? optLabel('hazardGroup', hazardGroup)
                      : 'All hazards',
                placeLabel: region ? ouName(region) || region : 'all places',
                period,
                figures,
                previous: bounds.previous,
                previousPeriod: bounds.prev,
                series: epiSeries,
                rule,
                leading,
                hazards: {
                    ...hazards,
                    rows: hazards.rows.map((row) => ({
                        ...row,
                        key: hazardName(row.key),
                    })),
                },
                excludedSignals: testSignals.excluded,
                excludedCases: testCases.excluded,
                includeTest,
                populationMissing: rates.mode !== 'rate',
                personMissing: person.missing.length > 0,
                caseSource: figures.caseSource,
            }),
        [
            hazard,
            hazardGroup,
            region,
            period,
            figures,
            bounds.previous,
            epiSeries,
            rule,
            leading,
            testSignals.excluded,
            testCases.excluded,
            includeTest,
            rates.mode,
            person.missing.length,
            hazards,
            bounds.prev,
        ]
    )
    const overTime = useMemo(
        () => signalsOverTime(periodSignals),
        [periodSignals]
    )
    const byGroup = useMemo(
        () => signalsByHazardGroup(periodSignals),
        [periodSignals]
    )
    const canMap = geo && geoHasPolygons(geo, 2)
    const caseSourceText =
        figures.caseSource === 'cases'
            ? i18n.t('Cases registry')
            : i18n.t('Case counts recorded on signals')

    const reset = () => {
        setHazard('')
        setHazardGroup('')
        setRegion('')
        setSource('')
        const range = defaultTrendRange(localToday())
        setFrom(range.from)
        setTo(range.to)
        setIncludeTest(false)
    }

    const exportCsv = () => {
        downloadCsv(
            'trend-analysis',
            [
                [
                    'Week',
                    'Cases',
                    'Deaths',
                    'Case fatality %',
                    'Signals',
                    'Alerts',
                    'Verified %',
                ],
                ...epiSeries.map((r) => [
                    r.key,
                    r.cases,
                    r.deaths,
                    r.cfr == null ? '' : r.cfr,
                    r.signals,
                    r.alerts,
                    r.verifiedPct == null ? '' : r.verifiedPct,
                ]),
                [
                    'Total',
                    total.cases,
                    total.deaths,
                    total.cfr == null ? '' : total.cfr,
                    total.signals,
                    total.alerts,
                    total.verifiedPct == null ? '' : total.verifiedPct,
                ],
            ]
        )
    }

    const kpis = [
        {
            label: i18n.t('Cases'),
            value: figures.cases,
            source: caseSourceText,
        },
        {
            label: i18n.t('Deaths'),
            value: figures.deaths,
            source: caseSourceText,
        },
        {
            label: i18n.t('Case fatality'),
            value: figures.cfr == null ? '—' : `${figures.cfr}%`,
            source: i18n.t('Deaths divided by cases'),
        },
        {
            label: i18n.t('Signals'),
            value: figures.signals,
            source: i18n.t('Signal tracker'),
        },
        {
            label: i18n.t('Events'),
            value: figures.events,
            source: i18n.t('Verified signals'),
        },
        {
            label: i18n.t('Alerts'),
            value: figures.alerts,
            source: i18n.t('Early-action alerts'),
        },
        {
            label: i18n.t('Verified'),
            value:
                figures.verifiedPct == null ? '—' : `${figures.verifiedPct}%`,
            source: i18n.t('Signals with a verification date'),
        },
        {
            label: i18n.t('Reporting completeness'),
            value:
                siteKpis?.completenessPct == null
                    ? '—'
                    : `${siteKpis.completenessPct}%`,
            source: siteKpis
                ? `${i18n.t('Reporting sites')}, ${i18n.t('week of')} ${siteKpis.weekStart}`
                : i18n.t('Reporting-site data do not exist'),
        },
        {
            label: i18n.t('Reporting timeliness'),
            value:
                siteKpis?.timelinessPct == null
                    ? '—'
                    : `${siteKpis.timelinessPct}%`,
            source: siteKpis
                ? `${i18n.t('Reporting sites')}, ${i18n.t('week of')} ${siteKpis.weekStart}`
                : i18n.t('Reporting-site data do not exist'),
        },
    ]

    const comparisonRows = [
        ['Cases', figures.cases, bounds.previous.cases, bounds.lastYear.cases],
        [
            'Deaths',
            figures.deaths,
            bounds.previous.deaths,
            bounds.lastYear.deaths,
        ],
        [
            'Signals',
            figures.signals,
            bounds.previous.signals,
            bounds.lastYear.signals,
        ],
    ]

    return (
        <>
            <PageHeader title={i18n.t('Trend Analysis')}>
                <ButtonStrip>
                    <Button primary onClick={exportCsv}>
                        {i18n.t('Export CSV')}
                    </Button>
                </ButtonStrip>
            </PageHeader>
            <p className={classes.sub} style={{ marginTop: -8, marginBottom: 16 }}>
                {i18n.t(
                    'Weekly surveillance review for the selected period and place.'
                )}
                {period.from && period.to
                    ? ` ${period.from} – ${period.to}.`
                    : ''}
            </p>

            <div className={classes.filtersCard}>
                <div className={classes.filterRow}>
                    <SingleSelectField
                        dense
                        clearable
                        selected={hazardGroup}
                        placeholder={i18n.t('Hazard group')}
                        onChange={({ selected }) => {
                            setHazardGroup(selected || '')
                        }}
                    >
                        {selectOptions(optionItems('hazardGroup'))}
                    </SingleSelectField>
                    <SingleSelectField
                        dense
                        clearable
                        selected={hazard}
                        placeholder={i18n.t('Hazard')}
                        onChange={({ selected }) => {
                            setHazard(selected || '')
                        }}
                    >
                        {selectOptions(optionItems('hazard'))}
                    </SingleSelectField>
                    <SingleSelectField
                        dense
                        clearable
                        selected={region}
                        placeholder={i18n.t('Region')}
                        onChange={({ selected }) => {
                            setRegion(selected || '')
                        }}
                    >
                        {selectOptions(regions)}
                    </SingleSelectField>
                    <SingleSelectField
                        dense
                        clearable
                        selected={source}
                        placeholder={i18n.t('Source')}
                        onChange={({ selected }) => {
                            setSource(selected || '')
                        }}
                    >
                        {selectOptions(optionItems('source'))}
                    </SingleSelectField>
                    <InputField
                        dense
                        type="date"
                        label={i18n.t('From')}
                        value={from}
                        onChange={({ value }) => {
                            setFrom(value)
                        }}
                    />
                    <InputField
                        dense
                        type="date"
                        label={i18n.t('To')}
                        value={to}
                        onChange={({ value }) => {
                            setTo(value)
                        }}
                    />
                    <div className={classes.filterActions}>
                        <Button secondary small onClick={reset}>
                            {i18n.t('Reset')}
                        </Button>
                    </div>
                </div>
                <div className={classes.filterMeta}>
                    <Checkbox
                        dense
                        checked={includeTest}
                        label={i18n.t('Include test data')}
                        onChange={({ checked }) => setIncludeTest(checked)}
                    />
                    <span className={classes.sub}>
                        {!includeTest &&
                        (testSignals.excluded || testCases.excluded)
                            ? i18n.t(
                                  '{{signals}} signals and {{cases}} cases marked dummy or not real are excluded.',
                                  {
                                      signals: testSignals.excluded,
                                      cases: testCases.excluded,
                                  }
                              )
                            : i18n.t('Showing {{n}} signals', {
                                  n: periodSignals.length,
                              })}
                    </span>
                </div>
            </div>

            {reconciled.casesMatch && reconciled.deathsMatch ? null : (
                <NoticeBox warning title={i18n.t('Case counts')}>
                    {i18n.t(
                        'Header, weekly total, and place total do not match. Header {{headerCases}} cases and {{headerDeaths}} deaths. Weekly total {{weeklyCases}} cases and {{weeklyDeaths}} deaths. Place total {{placeCases}} cases and {{placeDeaths}} deaths.',
                        reconciled
                    )}
                </NoticeBox>
            )}

            <div className={classes.kpiRow}>
                {kpis.map((kpi) => (
                    <div key={kpi.label} className={classes.kpiCard}>
                        <div className={classes.kpiValue}>{kpi.value}</div>
                        <div className={classes.kpiLabel}>{kpi.label}</div>
                        <div className={classes.kpiSource}>{kpi.source}</div>
                    </div>
                ))}
            </div>

            <div className={classes.card} style={{ marginBottom: 16 }}>
                <h2 className={classes.sectionTitle}>
                    {i18n.t('Epidemic curve')}
                </h2>
                <p className={classes.sub}>
                    {i18n.t(
                        'Cases and deaths use the left axis. Signals use the right axis, so signal counts do not hide the case curve.'
                    )}
                    {ibsThreshold != null
                        ? ` ${i18n.t('Alert threshold')}: ${ibsThreshold}.`
                        : ` ${i18n.t('No absolute alert threshold is set for this hazard.')}`}
                    {crossed.length
                        ? ` ${i18n.t('Threshold crossed in')} ${crossed.join(', ')}.`
                        : ''}
                    {` ${caseSourceText}.`}
                    {` ${i18n.t('Every week in the selected range is drawn, including weeks with zero cases.')}`}
                </p>
                <ChartHost
                    deps={[
                        epiSeries
                            .map(
                                (r) =>
                                    `${r.cases}:${r.deaths}:${r.signals}`
                            )
                            .join('|'),
                        ibsThreshold,
                        crossed.join(','),
                    ]}
                    build={() =>
                        epiCurve(epiSeries, {
                            threshold: ibsThreshold,
                            crossed,
                            width: 1100,
                            height: 440,
                        })
                    }
                />
            </div>

            <div className={classes.card} style={{ marginBottom: 16 }}>
                <h2 className={classes.sectionTitle}>
                    {i18n.t('Time comparison')}
                </h2>
                <p className={classes.sub}>
                    {i18n.t('This period')}: {period.from || '—'} –{' '}
                    {period.to || '—'}. {i18n.t('Previous period')}:{' '}
                    {bounds.prev.from || '—'} – {bounds.prev.to || '—'}.{' '}
                    {i18n.t('Same period last year')}: {bounds.last.from || '—'}{' '}
                    – {bounds.last.to || '—'}.
                </p>
                <div className={classes.tableWrap}>
                    <table className={classes.dataTable}>
                        <thead>
                            <tr>
                                <th>{i18n.t('Measure')}</th>
                                <th>
                                    {i18n.t('This period')} {period.from} –{' '}
                                    {period.to}
                                </th>
                                <th>
                                    {i18n.t('Previous period')} {bounds.prev.from}{' '}
                                    – {bounds.prev.to}
                                </th>
                                <th>{i18n.t('Change')}</th>
                                <th>
                                    {i18n.t('Same period last year')}{' '}
                                    {bounds.last.from} – {bounds.last.to}
                                </th>
                                <th>{i18n.t('Change')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {comparisonRows.map(
                                ([label, now, prev, last]) => (
                                    <tr key={label}>
                                        <td>{i18n.t(label)}</td>
                                        <td>{now}</td>
                                        <td>{prev}</td>
                                        <td>
                                            {changeLabel(pctChange(now, prev))}
                                        </td>
                                        <td>{last}</td>
                                        <td>
                                            {changeLabel(pctChange(now, last))}
                                        </td>
                                    </tr>
                                )
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            <div className={classes.card} style={{ marginBottom: 16 }}>
                <h2 className={classes.sectionTitle}>{i18n.t('Place')}</h2>
                {rates.mode === 'rate' ? (
                    <p className={classes.sub}>
                        {i18n.t(
                            'Attack rate is cases per 10,000 population. Places without population are listed as counts only.'
                        )}
                    </p>
                ) : (
                    <p className={classes.sub}>
                        {i18n.t(
                            'Population is unavailable, so place figures are case counts. They are not attack rates.'
                        )}
                    </p>
                )}
                <div className={classes.tableWrap}>
                    <table className={classes.dataTable}>
                        <thead>
                            <tr>
                                <th>{i18n.t('Place')}</th>
                                <th>{i18n.t('Cases')}</th>
                                <th>{i18n.t('Attack rate per 10,000')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {placeRows.length ? (
                                placeRows.map((row) => (
                                    <tr key={row.id}>
                                        <td>{row.label}</td>
                                        <td>{row.value}</td>
                                        <td>
                                            {row.rate == null
                                                ? i18n.t('Count only')
                                                : row.rate}
                                        </td>
                                    </tr>
                                ))
                            ) : (
                                <tr>
                                    <td colSpan={3}>
                                        {i18n.t('No cases in this selection.')}
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
                {geo == null ? (
                    <p className={classes.sub}>{i18n.t('Loading map…')}</p>
                ) : canMap ? (
                    <ChartHost
                        deps={[
                            [...(rates.mode === 'rate'
                                ? rates.values
                                : placeCases
                            ).entries()]
                                .map(([k, v]) => `${k}:${v}`)
                                .join('|'),
                            geo?.size,
                            rates.mode,
                        ]}
                        build={() =>
                            mapSvg(geo, {
                                level: 2,
                                values:
                                    rates.mode === 'rate'
                                        ? rates.values
                                        : placeCases,
                                hue: 'red',
                                height: 420,
                                width: 860,
                                labels: false,
                                legendTitle:
                                    rates.mode === 'rate'
                                        ? i18n.t('per 10,000')
                                        : i18n.t('cases'),
                            })
                        }
                    />
                ) : (
                    <p className={classes.sub}>
                        {i18n.t(
                            'No map boundaries are available. The place table lists every place.'
                        )}
                    </p>
                )}
                <p className={classes.sub}>
                    {i18n.t(
                        'Map labels are omitted so names do not overlap. The table names every place. Point to a map area to read its name and value.'
                    )}
                </p>
            </div>

            <div className={classes.card} style={{ marginBottom: 16 }}>
                <h2 className={classes.sectionTitle}>{i18n.t('Person')}</h2>
                {!casesLoaded ? (
                    <p className={classes.sub}>{i18n.t('Loading cases…')}</p>
                ) : person.missing.includes('sex') &&
                  person.missing.includes('age') ? (
                    <NoticeBox title={i18n.t('Person')}>
                        {i18n.t(
                            'The Cases program has no sex or age field.'
                        )}
                    </NoticeBox>
                ) : (
                    <>
                        {person.missing.length ? (
                            <NoticeBox title={i18n.t('Person')}>
                                {i18n.t(
                                    'The Cases program has no {{fields}} field.',
                                    { fields: person.missing.join(', ') }
                                )}
                            </NoticeBox>
                        ) : null}
                        {person.sexKnown ? (
                            <p>
                                {i18n.t('Male')}: {person.male}.{' '}
                                {i18n.t('Female')}: {person.female}.
                            </p>
                        ) : null}
                        {person.ageKnown ? (
                            <p>
                                {i18n.t('Under 5')}: {person.under5}.{' '}
                                {i18n.t('5 and over')}: {person.fivePlus}.
                            </p>
                        ) : null}
                    </>
                )}
            </div>

            <div className={classes.card} style={{ marginBottom: 16 }}>
                <h2 className={classes.sectionTitle}>
                    {i18n.t('Surveillance interpretation')}
                </h2>
                <ul>
                    {interpretation.map((line) => (
                        <li key={line}>{line}</li>
                    ))}
                </ul>
            </div>

            <div className={classes.card} style={{ marginBottom: 16 }}>
                <h2 className={classes.sectionTitle}>
                    {i18n.t('Hazard breakdown')}
                </h2>
                <p className={classes.sub}>{caseSourceText}</p>
                {hazards.missingHazardSignals || hazards.missingHazardCases ? (
                    <p className={classes.sub}>
                        {i18n.t('Hazard field missing')}:{' '}
                        {hazards.missingHazardSignals} {i18n.t('Signals')},{' '}
                        {hazards.missingHazardCases} {i18n.t('Cases')}.
                    </p>
                ) : null}
                <BreakdownTable
                    rows={hazards.rows}
                    nameOf={hazardName}
                />
            </div>

            <div className={classes.card} style={{ marginBottom: 16 }}>
                <h2 className={classes.sectionTitle}>
                    {i18n.t('IBS and EBS')}
                </h2>
                <p className={classes.sub}>
                    {i18n.t(
                        'Split by the signal method. Cases follow the same source as the header.'
                    )}
                </p>
                {methods.missingMethod ? (
                    <p className={classes.sub}>
                        {i18n.t('Method field missing')}: {methods.missingMethod}
                    </p>
                ) : null}
                {methods.missingLinkedSignal ? (
                    <p className={classes.sub}>
                        {i18n.t('Linked signal missing')}:{' '}
                        {methods.missingLinkedSignal}
                    </p>
                ) : null}
                <BreakdownTable rows={methods.rows} nameOf={methodName} />
            </div>

            <div className={classes.card} style={{ marginBottom: 16 }}>
                <h2 className={classes.sectionTitle}>
                    {i18n.t('Alert outcome')}
                </h2>
                <div className={classes.tableWrap}>
                    <table className={classes.dataTable}>
                        <thead>
                            <tr>
                                <th>{i18n.t('Outcome')}</th>
                                <th>{i18n.t('Signals')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr>
                                <td>{i18n.t('Verified')}</td>
                                <td>{outcomes.verified}</td>
                            </tr>
                            <tr>
                                <td>{i18n.t('Not verified')}</td>
                                <td>{outcomes.unverified}</td>
                            </tr>
                            <tr>
                                <td>{i18n.t('Discarded')}</td>
                                <td>{outcomes.discarded}</td>
                            </tr>
                            <tr>
                                <td>{i18n.t('Duplicate')}</td>
                                <td>{outcomes.duplicate}</td>
                            </tr>
                            {outcomes.missingStage ? (
                                <tr>
                                    <td>{i18n.t('Stage field missing')}</td>
                                    <td>{outcomes.missingStage}</td>
                                </tr>
                            ) : null}
                            {outcomes.risk.map((row) => (
                                <tr key={row.key}>
                                    <td>
                                        {i18n.t('Risk')}{' '}
                                        {optLabel('risk', row.key) || row.key}
                                    </td>
                                    <td>{row.count}</td>
                                </tr>
                            ))}
                            {outcomes.missingRisk ? (
                                <tr>
                                    <td>{i18n.t('Risk field missing')}</td>
                                    <td>{outcomes.missingRisk}</td>
                                </tr>
                            ) : null}
                        </tbody>
                    </table>
                </div>
            </div>

            <div className={classes.card} style={{ marginBottom: 16 }}>
                <h2 className={classes.sectionTitle}>
                    {i18n.t('Deaths by place')}
                </h2>
                <p className={classes.sub}>{caseSourceText}</p>
                <div className={classes.tableWrap}>
                    <table className={classes.dataTable}>
                        <thead>
                            <tr>
                                <th>{i18n.t('Place')}</th>
                                <th>{i18n.t('Deaths')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {placeTableRows(placeDeaths, placeLabel).length ? (
                                placeTableRows(
                                    placeDeaths,
                                    placeLabel
                                ).map((row) => (
                                    <tr key={row.id}>
                                        <td>{row.label}</td>
                                        <td>{row.value}</td>
                                    </tr>
                                ))
                            ) : (
                                <tr>
                                    <td colSpan={2}>
                                        {i18n.t('No deaths in this selection.')}
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            <div className={classes.card} style={{ marginBottom: 16 }}>
                <h2 className={classes.sectionTitle}>
                    {i18n.t('Weekly line list')}
                </h2>
                <p className={classes.sub}>
                    {weeks.hidden
                        ? i18n.t(
                              '{{n}} weeks with no cases, deaths, or signals are hidden.',
                              { n: weeks.hidden }
                          )
                        : i18n.t('Every week in the selected period is shown.')}
                </p>
                {weeks.hidden ? (
                    <Button
                        secondary
                        small
                        onClick={() => setShowEmptyWeeks((v) => !v)}
                    >
                        {showEmptyWeeks
                            ? i18n.t('Hide empty weeks')
                            : i18n.t('Show empty weeks')}
                    </Button>
                ) : null}
                <div className={classes.tableWrap} style={{ marginTop: 8 }}>
                    <table className={classes.dataTable}>
                        <thead>
                            <tr>
                                <th>{i18n.t('Week')}</th>
                                <th>{i18n.t('Cases')}</th>
                                <th>{i18n.t('Deaths')}</th>
                                <th>{i18n.t('Case fatality')}</th>
                                <th>{i18n.t('Signals')}</th>
                                <th>{i18n.t('Alerts')}</th>
                                <th>{i18n.t('Verified')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {tableRows.map((row) => (
                                <tr key={row.key}>
                                    <td>{row.key}</td>
                                    <td>{row.cases}</td>
                                    <td>{row.deaths}</td>
                                    <td>
                                        {row.cfr == null ? '—' : `${row.cfr}%`}
                                    </td>
                                    <td>{row.signals}</td>
                                    <td>{row.alerts}</td>
                                    <td>
                                        {row.verifiedPct == null
                                            ? '—'
                                            : `${row.verifiedPct}%`}
                                    </td>
                                </tr>
                            ))}
                            <tr>
                                <td>
                                    <strong>{i18n.t('Total')}</strong>
                                </td>
                                <td>{total.cases}</td>
                                <td>{total.deaths}</td>
                                <td>
                                    {total.cfr == null ? '—' : `${total.cfr}%`}
                                </td>
                                <td>{total.signals}</td>
                                <td>{total.alerts}</td>
                                <td>
                                    {total.verifiedPct == null
                                        ? '—'
                                        : `${total.verifiedPct}%`}
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>

            <div className={classes.trendGrid}>
                <div className={classes.card}>
                    <h2 className={classes.sectionTitle}>
                        {i18n.t('Signals over time')}
                    </h2>
                    <p className={classes.sub}>
                        {i18n.t('Monthly number of signals')}
                    </p>
                    <ChartHost
                        deps={[overTime.map((p) => p.value).join('|')]}
                        build={() =>
                            lines(
                                [
                                    {
                                        name: i18n.t('Signals'),
                                        color: '#0093d5',
                                        points: overTime,
                                    },
                                ],
                                {
                                    height: 280,
                                    width: 640,
                                    labels: overTime.map((p) => p.label),
                                }
                            )
                        }
                    />
                </div>
                <div className={classes.card}>
                    <h2 className={classes.sectionTitle}>
                        {i18n.t('Signals by hazard group')}
                    </h2>
                    <ChartHost
                        deps={[byGroup.map((r) => r.value).join('|')]}
                        build={() =>
                            hbars(
                                byGroup.map((r, i) => ({
                                    ...r,
                                    color: PALETTE[i % PALETTE.length],
                                })),
                                { labelW: 180, width: 560 }
                            )
                        }
                    />
                </div>
            </div>

            <div className={classes.card} style={{ marginTop: 16 }}>
                <h2 className={classes.sectionTitle}>
                    {i18n.t('About this analysis')}
                </h2>
                <dl className={classes.metaList}>
                    <dt>{i18n.t('Data source')}</dt>
                    <dd>
                        DHIS2 Signal management · {storeS.signals?.length ?? 0}{' '}
                        {i18n.t('Signals').toLowerCase()}
                    </dd>
                    <dt>{i18n.t('Last updated')}</dt>
                    <dd>{fmtDateTime(updatedAt)}</dd>
                    <dt>{i18n.t('Note')}</dt>
                    <dd className={classes.sub}>
                        {i18n.t(
                            'Figures follow the filters. Test records are excluded unless Include test data is selected.'
                        )}
                    </dd>
                </dl>
            </div>
        </>
    )
}
