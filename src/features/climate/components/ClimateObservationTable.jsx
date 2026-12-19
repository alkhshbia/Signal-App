import i18n from '@dhis2/d2-i18n'
import { Button } from '@dhis2/ui'
import classes from '../../../App.module.css'

function valueLabel(observation) {
    if (observation.value === null || observation.value === undefined) {
        return i18n.t('Missing')
    }
    return `${observation.value} ${observation.unit || ''}`.trim()
}

export function ClimateObservationTable({
    observations = [],
    page = 1,
    pageCount = 1,
    total,
    onPageChange,
    onExport,
    onCreateSignal,
    signalBusy,
}) {
    return (
        <section
            className={classes.card}
            aria-labelledby="climate-observations-title"
        >
            <div className={classes.pageHeader}>
                <div>
                    <h2
                        id="climate-observations-title"
                        className={classes.sectionTitle}
                    >
                        {i18n.t('Recent observations')}
                    </h2>
                    <p className={classes.muted}>
                        {total === undefined
                            ? i18n.t('Showing the current observation page.')
                            : i18n.t('{{count}} observations', {
                                  count: total,
                              })}
                    </p>
                </div>
                <Button small secondary onClick={onExport} disabled={!observations.length}>
                    {i18n.t('Export current page')}
                </Button>
            </div>
            {observations.length === 0 ? (
                <div className={classes.emptyState}>
                    {i18n.t('No climate observations found.')}
                </div>
            ) : (
                <>
                    <div className={classes.tableWrap}>
                        <table className={classes.dataTable}>
                            <caption className="sr-only">
                                {i18n.t('Recent climate observations')}
                            </caption>
                            <thead>
                                <tr>
                                    <th scope="col">{i18n.t('Period')}</th>
                                    <th scope="col">
                                        {i18n.t('Organisation unit')}
                                    </th>
                                    <th scope="col">{i18n.t('Indicator')}</th>
                                    <th scope="col">{i18n.t('Value')}</th>
                                    <th scope="col">{i18n.t('Quality')}</th>
                                    <th scope="col">{i18n.t('Received')}</th>
                                    {onCreateSignal ? <th scope="col">{i18n.t('Signal')}</th> : null}
                                </tr>
                            </thead>
                            <tbody>
                                {observations.map((observation) => (
                                    <tr key={observation.id}>
                                        <td>
                                            {observation.canonicalPeriod ||
                                                i18n.t('Unknown')}
                                        </td>
                                        <td>
                                            {observation.organisationUnitId}
                                        </td>
                                        <td>{observation.indicatorId}</td>
                                        <td>{valueLabel(observation)}</td>
                                        <td>
                                            {observation.qualityStatus ||
                                                i18n.t('Unknown')}
                                        </td>
                                        <td>
                                            {observation.receivedAt ||
                                                i18n.t('Unknown')}
                                        </td>
                                        {onCreateSignal ? (
                                            <td>
                                                <Button small secondary disabled={signalBusy} onClick={() => onCreateSignal(observation)}>
                                                    {i18n.t('Create Signal')}
                                                </Button>
                                            </td>
                                        ) : null}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    <div
                        className={classes.pager}
                        aria-label={i18n.t('Observation pages')}
                    >
                        <Button
                            small
                            secondary
                            onClick={() => onPageChange?.(page - 1)}
                            disabled={page <= 1}
                        >
                            {i18n.t('Previous')}
                        </Button>
                        <span aria-live="polite">
                            {i18n.t('Page {{page}} of {{pageCount}}', {
                                page,
                                pageCount,
                            })}
                        </span>
                        <Button
                            small
                            secondary
                            onClick={() => onPageChange?.(page + 1)}
                            disabled={page >= pageCount}
                        >
                            {i18n.t('Next')}
                        </Button>
                    </div>
                </>
            )}
        </section>
    )
}
