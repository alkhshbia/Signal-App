import i18n from '@dhis2/d2-i18n'
import classes from '../../../App.module.css'

export function ClimateIndicatorTable({ indicators = [] }) {
    return (
        <section className={classes.card} aria-labelledby="climate-indicators-title">
            <h2 id="climate-indicators-title" className={classes.sectionTitle}>
                {i18n.t('Climate indicator catalog')}
            </h2>
            <p className={classes.muted}>
                {i18n.t('Only approved indicators with an explicit canonical unit may be evaluated.')}
            </p>
            {indicators.length === 0 ? (
                <div className={classes.emptyState}>{i18n.t('No climate indicators configured.')}</div>
            ) : (
                <div className={classes.tableWrap}>
                    <table className={classes.dataTable}>
                        <caption className="sr-only">{i18n.t('Approved climate indicators')}</caption>
                        <thead><tr>
                            <th scope="col">{i18n.t('Indicator')}</th>
                            <th scope="col">{i18n.t('Unit')}</th>
                            <th scope="col">{i18n.t('Resolution')}</th>
                            <th scope="col">{i18n.t('Valid range')}</th>
                            <th scope="col">{i18n.t('Signal use')}</th>
                        </tr></thead>
                        <tbody>{indicators.map((indicator) => (
                            <tr key={indicator.id}>
                                <td><strong>{indicator.name || indicator.id}</strong><div className={classes.muted}>{indicator.id}</div></td>
                                <td className={classes.mono}>{indicator.unit || i18n.t('Unknown')}</td>
                                <td>{indicator.temporalResolution || i18n.t('Not specified')}</td>
                                <td>{indicator.minimum !== undefined || indicator.maximum !== undefined ? `${indicator.minimum ?? '−∞'} – ${indicator.maximum ?? '∞'}` : i18n.t('Not specified')}</td>
                                <td>{indicator.signalEnabled ? i18n.t('Signal eligible') : i18n.t('Dashboard only')}</td>
                            </tr>
                        ))}</tbody>
                    </table>
                </div>
            )}
        </section>
    )
}
