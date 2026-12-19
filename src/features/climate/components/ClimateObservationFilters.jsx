import i18n from '@dhis2/d2-i18n'
import { Button } from '@dhis2/ui'
import classes from '../../../App.module.css'

export function ClimateObservationFilters({
    indicators = [],
    values,
    onChange,
    onReset,
}) {
    return (
        <section className={classes.card} aria-labelledby="climate-filters-title">
            <h2 id="climate-filters-title" className={classes.sectionTitle}>{i18n.t('Climate observation filters')}</h2>
            <div className={classes.formGrid}>
                <label>
                    <span>{i18n.t('Organisation unit UID')}</span>
                    <input value={values.organisationUnitId} onChange={(event) => onChange({ organisationUnitId: event.target.value, page: 1 })} />
                </label>
                <label>
                    <span>{i18n.t('Indicator')}</span>
                    <select value={values.indicatorId} onChange={(event) => onChange({ indicatorId: event.target.value, page: 1 })}>
                        <option value="">{i18n.t('All indicators')}</option>
                        {indicators.map((indicator) => <option key={indicator.id} value={indicator.id}>{indicator.name || indicator.id}</option>)}
                    </select>
                </label>
                <label>
                    <span>{i18n.t('Canonical period')}</span>
                    <input placeholder="2026W50" value={values.period} onChange={(event) => onChange({ period: event.target.value, page: 1 })} />
                </label>
                <div className={classes.pageActions}>
                    <Button small secondary onClick={onReset}>{i18n.t('Clear filters')}</Button>
                </div>
            </div>
        </section>
    )
}
