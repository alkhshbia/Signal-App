import i18n from '@dhis2/d2-i18n'
import { Button, Checkbox } from '@dhis2/ui'
import classes from '../../../App.module.css'

function sourceStatus(source) {
    if (source.lastFailureAt) {
        return i18n.t('Failed')
    }
    if (source.lastSuccessAt) {
        return i18n.t('Ready')
    }
    return i18n.t('Never imported')
}

export function ClimateSourceTable({
    sources = [],
    onToggle,
    onCheck,
    onImport,
    busy = false,
    canConfigure = false,
}) {
    return (
        <section
            className={classes.card}
            aria-labelledby="climate-sources-title"
        >
            <div className={classes.pageHeader}>
                <div>
                    <h2
                        id="climate-sources-title"
                        className={classes.sectionTitle}
                    >
                        {i18n.t('Climate sources')}
                    </h2>
                    <p className={classes.muted}>
                        {i18n.t(
                            'Sources are disabled by default. Credentials remain in the DHIS2 route configuration.'
                        )}
                    </p>
                </div>
                <div className={classes.pageActions}>
                    <Button secondary onClick={onCheck} disabled={busy}>
                        {i18n.t('Check connections')}
                    </Button>
                </div>
            </div>
            {sources.length === 0 ? (
                <div className={classes.emptyState}>
                    {i18n.t('No climate sources configured.')}
                </div>
            ) : (
                <div className={classes.tableWrap}>
                    <table className={classes.dataTable}>
                        <caption className="sr-only">
                            {i18n.t('Configured climate sources')}
                        </caption>
                        <thead>
                            <tr>
                                <th scope="col">{i18n.t('Enabled')}</th>
                                <th scope="col">{i18n.t('Source')}</th>
                                <th scope="col">{i18n.t('Type')}</th>
                                <th scope="col">{i18n.t('Route')}</th>
                                <th scope="col">{i18n.t('Status')}</th>
                                <th scope="col">{i18n.t('Actions')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {sources.map((source) => (
                                <tr key={source.id}>
                                    <td>
                                        <Checkbox
                                            checked={Boolean(source.enabled)}
                                            onChange={({ checked }) =>
                                                onToggle?.(source, checked)
                                            }
                                            disabled={busy || !canConfigure}
                                            aria-label={i18n.t(
                                                'Enable {{name}}',
                                                {
                                                    name: source.name,
                                                }
                                            )}
                                        />
                                    </td>
                                    <td>
                                        <strong>{source.name}</strong>
                                        {source.description ? (
                                            <div className={classes.muted}>
                                                {source.description}
                                            </div>
                                        ) : null}
                                    </td>
                                    <td>{source.type || i18n.t('Unknown')}</td>
                                    <td className={classes.mono}>
                                        {source.routeId ||
                                            i18n.t('Not configured')}
                                    </td>
                                    <td>{sourceStatus(source)}</td>
                                    <td>
                                        <Button
                                            small
                                            secondary
                                            onClick={() => onImport?.(source)}
                                            disabled={
                                                busy ||
                                                !source.enabled ||
                                                !canConfigure
                                            }
                                        >
                                            {i18n.t('Import now')}
                                        </Button>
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
