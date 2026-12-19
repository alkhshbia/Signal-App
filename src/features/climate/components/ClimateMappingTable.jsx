import i18n from '@dhis2/d2-i18n'
import classes from '../../../App.module.css'

function mappingState(mapping) {
    if (!mapping.organisationUnitId) {return i18n.t('Unmapped')}
    if (mapping.reviewState) {return mapping.reviewState}
    if (mapping.effectiveEnd && mapping.effectiveEnd < new Date().toISOString().slice(0, 10)) {return i18n.t('Expired')}
    return i18n.t('Verified')
}

export function ClimateMappingTable({ mappings = [] }) {
    return (
        <section className={classes.card} aria-labelledby="climate-mappings-title">
            <h2 id="climate-mappings-title" className={classes.sectionTitle}>{i18n.t('Organisation-unit mappings')}</h2>
            <p className={classes.muted}>{i18n.t('UIDs are authoritative; display names are shown for review only.')}</p>
            {mappings.length === 0 ? (
                <div className={classes.emptyState}>{i18n.t('No climate mappings configured.')}</div>
            ) : (
                <div className={classes.tableWrap}>
                    <table className={classes.dataTable}>
                        <caption className="sr-only">{i18n.t('Climate location mappings')}</caption>
                        <thead><tr>
                            <th scope="col">{i18n.t('Source location')}</th>
                            <th scope="col">{i18n.t('Organisation unit')}</th>
                            <th scope="col">{i18n.t('Method')}</th>
                            <th scope="col">{i18n.t('Effective period')}</th>
                            <th scope="col">{i18n.t('Review state')}</th>
                        </tr></thead>
                        <tbody>{mappings.map((mapping) => (
                            <tr key={mapping.id || `${mapping.sourceLocationId}-${mapping.organisationUnitId}`}>
                                <td><strong>{mapping.sourceLocationName || mapping.sourceLocationId || i18n.t('Unknown')}</strong><div className={classes.muted}>{mapping.sourceLocationId}</div></td>
                                <td><strong>{mapping.organisationUnitName || mapping.organisationUnitId || i18n.t('Unmapped')}</strong><div className={classes.muted}>{mapping.organisationUnitId}</div></td>
                                <td>{mapping.mappingMethod || i18n.t('Not specified')}</td>
                                <td>{mapping.effectiveStart || '—'} – {mapping.effectiveEnd || '—'}</td>
                                <td>{mappingState(mapping)}</td>
                            </tr>
                        ))}</tbody>
                    </table>
                </div>
            )}
        </section>
    )
}
