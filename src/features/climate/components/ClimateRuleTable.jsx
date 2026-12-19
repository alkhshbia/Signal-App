import i18n from '@dhis2/d2-i18n'
import classes from '../../../App.module.css'

export function ClimateRuleTable({
    rules = [],
    onToggle,
    busy = false,
    canConfigure = false,
}) {
    return (
        <section className={classes.card} aria-labelledby="climate-rules-title">
            <h2 id="climate-rules-title" className={classes.sectionTitle}>
                {i18n.t('Climate rules')}
            </h2>
            <p className={classes.muted}>
                {i18n.t(
                    'Enabled rules may create climate-derived Signals after evaluation.'
                )}
            </p>
            {rules.length === 0 ? (
                <div className={classes.emptyState}>
                    {i18n.t('No climate rules configured.')}
                </div>
            ) : (
                <div className={classes.tableWrap}>
                    <table className={classes.dataTable}>
                        <caption className="sr-only">
                            {i18n.t('Configured climate rules')}
                        </caption>
                        <thead>
                            <tr>
                                <th scope="col">{i18n.t('Rule')}</th>
                                <th scope="col">{i18n.t('Indicator')}</th>
                                <th scope="col">{i18n.t('Condition')}</th>
                                <th scope="col">{i18n.t('Scope')}</th>
                                <th scope="col">{i18n.t('Signal category')}</th>
                                <th scope="col">{i18n.t('State')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rules.map((rule) => (
                                <tr key={rule.id}>
                                    <td>
                                        <strong>{rule.name}</strong>
                                        <div className={classes.muted}>
                                            {i18n.t('Version {{version}}', {
                                                version: rule.version || 1,
                                            })}
                                        </div>
                                    </td>
                                    <td>{rule.indicatorId}</td>
                                    <td>
                                        {rule.operator} {rule.threshold}{' '}
                                        {rule.unit}
                                        {rule.consecutivePeriods > 1 ? (
                                            <div className={classes.muted}>
                                                {i18n.t(
                                                    '{{count}} consecutive periods',
                                                    {
                                                        count: rule.consecutivePeriods,
                                                    }
                                                )}
                                            </div>
                                        ) : null}
                                    </td>
                                    <td>
                                        {rule.organisationUnitScope?.length
                                            ? i18n.t(
                                                  '{{count}} organisation units',
                                                  {
                                                      count: rule
                                                          .organisationUnitScope
                                                          .length,
                                                  }
                                              )
                                            : i18n.t('All permitted units')}
                                    </td>
                                    <td>
                                        {rule.signalCategory ||
                                            i18n.t('Not configured')}
                                    </td>
                                    <td>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                onToggle?.(rule, !rule.enabled)
                                            }
                                            disabled={busy || !canConfigure}
                                            aria-pressed={Boolean(rule.enabled)}
                                        >
                                            {rule.enabled
                                                ? i18n.t('Enabled')
                                                : i18n.t('Disabled')}
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </section>
    )
}
