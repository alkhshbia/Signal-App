import {
    absoluteThreshold,
    activeWeeks,
    casesByPlaceFrom,
    deathsByPlaceFrom,
    defaultTrendRange,
    hazardBreakdown,
    headerFigures,
    MISSING_PLACE,
    methodSplit,
    reconcileSurveillanceCounts,
    signalsInPeriod,
    casesInPeriod,
    alertOutcome,
    changeSentence,
    comparisonSentences,
    interpretTrend,
    isoEpiWeek,
    partitionTestSignals,
    personBreakdown,
    placeRates,
    previousPeriod,
    samePeriodLastYear,
    surveillanceBrief,
    weeklyEpiSeries,
    weeklyTotal,
} from './trendsEpi.js'

jest.mock('./store.js', () => ({
    ouAncestor: (id) => id,
}))

jest.mock('./config.js', () => ({
    hazardGroupOf: () => 'BIOLOGICAL',
    cfg: () => ({ cfrMinCases: 1 }),
}))

describe('trends epidemiology', () => {
    it('labels an ISO epidemiological week', () => {
        expect(isoEpiWeek('2026-12-16').key).toBe('2026-W51')
        expect(isoEpiWeek('2026-01-01').key).toBe('2026-W01')
    })

    it('builds a weekly curve of cases, deaths, and signals', () => {
        const series = weeklyEpiSeries({
            from: '2026-12-07',
            to: '2026-12-20',
            signals: [
                {
                    orgUnit: 'aden',
                    a: {
                        onset: '2026-12-08',
                        cases: 4,
                        deaths: 1,
                        verifiedAt: '2026-12-09',
                        decision: 'EARLY_ACTION',
                    },
                },
                {
                    orgUnit: 'aden',
                    a: { onset: '2026-12-15', cases: 2, deaths: 0 },
                },
            ],
        })
        const w50 = series.find((r) => r.key === '2026-W50')
        const w51 = series.find((r) => r.key === '2026-W51')
        expect(w50.cases).toBe(4)
        expect(w50.deaths).toBe(1)
        expect(w50.signals).toBe(1)
        expect(w50.alerts).toBe(1)
        expect(w50.verifiedPct).toBe(100)
        expect(w50.cfr).toBe(25)
        expect(w51.cases).toBe(2)
        expect(w51.signals).toBe(1)
    })

    it('counts Cases registry rows when they are the source', () => {
        const series = weeklyEpiSeries({
            useCases: true,
            from: '2026-12-14',
            to: '2026-12-20',
            signals: [{ a: { onset: '2026-12-15', cases: 9 } }],
            cases: [
                { onset: '2026-12-15', outcome: 'DIED' },
                { onset: '2026-12-16', outcome: 'RECOVERED' },
            ],
        })
        const row = series.find((r) => r.key === '2026-W51')
        expect(row.cases).toBe(2)
        expect(row.deaths).toBe(1)
        expect(row.signals).toBe(1)
    })

    it('states percent change against the previous period and last year', () => {
        expect(previousPeriod('2026-12-01', '2026-12-07')).toEqual({
            from: '2026-11-24',
            to: '2026-11-30',
        })
        expect(samePeriodLastYear('2026-12-01', '2026-12-07')).toEqual({
            from: '2025-12-01',
            to: '2025-12-07',
        })
        expect(
            changeSentence('Cases', 14, 10, 'the previous period')
        ).toBe('Cases rose 40% compared with the previous period (10 to 14).')
        const lines = comparisonSentences(
            { cases: 8, deaths: 1, signals: 3 },
            { cases: 10, deaths: 1, signals: 3 },
            { cases: 4, deaths: 0, signals: 2 }
        )
        expect(lines[0]).toMatch(/Cases fell 20%/)
        expect(lines[3]).toMatch(/same period last year/)
    })

    it('uses attack rate per 10,000 only when population exists', () => {
        const counts = new Map([['aden', 20]])
        const none = placeRates(counts, new Map(), [])
        expect(none.mode).toBe('counts')
        expect(none.values.get('aden')).toBe(20)
        const rated = placeRates(counts, new Map([['aden', 10000]]), [])
        expect(rated.mode).toBe('rate')
        expect(rated.per).toBe(10000)
        expect(rated.values.get('aden')).toBe(20)
    })

    it('names missing Cases sex and age fields', () => {
        const missing = personBreakdown([{ id: 'c1', outcome: 'DIED' }])
        expect(missing.missing).toEqual(['sex', 'age'])
        const present = personBreakdown([
            { sex: 'FEMALE', age: 3 },
            { sex: 'MALE', ageYears: 12 },
        ])
        expect(present.missing).toEqual([])
        expect(present.female).toBe(1)
        expect(present.male).toBe(1)
        expect(present.under5).toBe(1)
        expect(present.fivePlus).toBe(1)
    })

    it('writes a specific interpretation for hazard, place, trend, and threshold weeks', () => {
        const series = [
            { key: '2026-W47', cases: 2, signals: 1 },
            { key: '2026-W48', cases: 2, signals: 1 },
            { key: '2026-W49', cases: 6, signals: 1 },
            { key: '2026-W50', cases: 8, signals: 1 },
        ]
        const text = interpretTrend({
            hazardLabel: 'Acute watery diarrhoea',
            placeLabel: 'Ibb',
            series,
            rule: { type: 'ABSOLUTE', value: 5, name: 'AWD threshold' },
        })
        expect(text).toMatch(/Acute watery diarrhoea in Ibb is rising/)
        expect(text).toMatch(/2026-W49/)
        expect(text).toMatch(/2026-W50/)
        expect(text).toMatch(/threshold of 5/)
        expect(absoluteThreshold({ type: 'MEAN_SD', value: 2 })).toBeNull()
    })

    it('sums signal case counts by place when Cases rows are absent', () => {
        const values = casesByPlaceFrom({
            signals: [
                { orgUnit: 'aden', a: { cases: 3 } },
                { orgUnit: 'aden', a: { cases: 1 } },
            ],
        })
        expect(values.get('aden')).toBe(4)
    })

    it('excludes dummy signals unless test data are included', () => {
        const rows = [
            { a: { title: '[DUMMY / NOT REAL] TEST 1' } },
            { a: { title: 'Cluster of diarrhoea' } },
        ]
        expect(partitionTestSignals(rows, false).excluded).toBe(1)
        expect(partitionTestSignals(rows, false).signals).toHaveLength(1)
        expect(partitionTestSignals(rows, true).signals).toHaveLength(2)
    })

    it('hides empty weeks and totals the line list', () => {
        const series = [
            {
                key: '2026-W49',
                cases: 0,
                deaths: 0,
                signals: 0,
                alerts: 0,
                verified: 0,
            },
            {
                key: '2026-W50',
                cases: 4,
                deaths: 1,
                signals: 2,
                alerts: 1,
                verified: 1,
            },
        ]
        const split = activeWeeks(series)
        expect(split.shown).toHaveLength(1)
        expect(split.hidden).toBe(1)
        const total = weeklyTotal(series)
        expect(total.cases).toBe(4)
        expect(total.cfr).toBe(25)
        expect(total.verifiedPct).toBe(50)
    })

    it('writes a surveillance brief with counts, threshold week, and limits', () => {
        const figures = headerFigures({
            useCases: false,
            signals: [
                {
                    a: {
                        cases: 8,
                        deaths: 1,
                        verifiedAt: '2026-12-10',
                        decision: 'EARLY_ACTION',
                        stage: 'EARLY_ACTION',
                    },
                },
            ],
        })
        expect(figures.cases).toBe(8)
        expect(figures.events).toBe(1)
        expect(figures.alerts).toBe(1)
        const text = surveillanceBrief({
            hazardLabel: 'Acute watery diarrhoea',
            placeLabel: 'Ibb',
            period: { from: '2026-12-01', to: '2026-12-14' },
            figures,
            previous: { cases: 4, deaths: 0 },
            series: [
                { key: '2026-W49', cases: 2, signals: 1 },
                { key: '2026-W50', cases: 8, signals: 1 },
            ],
            rule: { type: 'ABSOLUTE', value: 5, name: 'AWD' },
            leading: { label: 'Ibb', cases: 8 },
            excludedSignals: 3,
            excludedCases: 0,
            populationMissing: true,
            personMissing: true,
            caseSource: 'signals',
        })
        expect(text).toMatch(/8 cases/)
        expect(text).toMatch(/2026-W50/)
        expect(text).toMatch(/3 signals/)
        expect(text).toMatch(/Population is unavailable/)
        expect(text).toMatch(/no sex or age field/)
    })

    it('defaults the review to the last 12 epidemiological weeks ending today', () => {
        expect(defaultTrendRange('2026-12-16')).toEqual({
            from: '2026-09-28',
            to: '2026-12-16',
        })
        const series = weeklyEpiSeries({
            from: '2026-09-28',
            to: '2026-12-16',
            signals: [{ a: { onset: '2026-12-05', cases: 5, deaths: 1 } }],
        })
        expect(series).toHaveLength(12)
        expect(series.some((row) => row.cases === 0)).toBe(true)
        expect(series.find((row) => row.key === '2026-W49').cases).toBe(5)
    })

    it('keeps header cases equal to the weekly total and the place total', () => {
        const signals = [
            {
                orgUnit: 'abyan',
                a: {
                    onset: '2026-12-05',
                    hazard: 'BIO_AWD',
                    method: 'EBS',
                    cases: 5,
                    deaths: 1,
                    verifiedAt: '2026-12-06',
                    stage: 'EARLY_ACTION',
                    risk: 'HIGH',
                },
            },
        ]
        const period = { from: '2026-09-28', to: '2026-12-16' }
        const periodSignals = signalsInPeriod(
            signals,
            period.from,
            period.to
        )
        const figures = headerFigures({
            signals: periodSignals,
            cases: [],
            useCases: false,
        })
        const series = weeklyEpiSeries({
            signals,
            useCases: false,
            from: period.from,
            to: period.to,
        })
        const placeCases = casesByPlaceFrom({
            signals: periodSignals,
            useCases: false,
        })
        const placeDeaths = deathsByPlaceFrom({
            signals: periodSignals,
            useCases: false,
        })
        const reconciled = reconcileSurveillanceCounts({
            figures,
            series,
            placeCases,
            placeDeaths,
        })
        expect(figures.cases).toBe(5)
        expect(figures.deaths).toBe(1)
        expect(reconciled.casesMatch).toBe(true)
        expect(reconciled.deathsMatch).toBe(true)
        expect(reconciled.weeklyCases).toBe(5)
        expect(reconciled.placeCases).toBe(5)
        expect(hazardBreakdown({ signals: periodSignals }).rows[0].cases).toBe(5)
        expect(methodSplit({ signals: periodSignals }).rows[0].key).toBe('EBS')
        expect(alertOutcome(periodSignals).verified).toBe(1)
        expect(alertOutcome(periodSignals).risk[0].key).toBe('HIGH')
        expect(casesInPeriod([], period.from, period.to)).toEqual([])
    })

    it('keeps place totals when the organisation unit is missing', () => {
        const signals = [
            {
                a: { onset: '2026-12-05', cases: 3, deaths: 1 },
            },
        ]
        const periodSignals = signalsInPeriod(
            signals,
            '2026-09-28',
            '2026-12-16'
        )
        const figures = headerFigures({
            signals: periodSignals,
            useCases: false,
        })
        const series = weeklyEpiSeries({
            signals,
            useCases: false,
            from: '2026-09-28',
            to: '2026-12-16',
        })
        const placeCases = casesByPlaceFrom({
            signals: periodSignals,
            useCases: false,
        })
        const placeDeaths = deathsByPlaceFrom({
            signals: periodSignals,
            useCases: false,
        })
        const reconciled = reconcileSurveillanceCounts({
            figures,
            series,
            placeCases,
            placeDeaths,
        })
        expect(placeCases.get(MISSING_PLACE)).toBe(3)
        expect(placeDeaths.get(MISSING_PLACE)).toBe(1)
        expect(reconciled.casesMatch).toBe(true)
        expect(reconciled.deathsMatch).toBe(true)
    })
})
