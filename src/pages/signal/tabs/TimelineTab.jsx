import i18n from '@dhis2/d2-i18n'
import { NoticeBox } from '@dhis2/ui'
import { useMemo } from 'react'
import { fmtDateTime } from '../../../domain/time.js'
import { Section } from '../Kv.jsx'
import {
    build717ChartModel,
    Timeline717Chart,
} from '../Timeline717Chart.jsx'
import classes from '../TimelinePillChart.module.css'

/**
 * Timeline tab: secondary milestone table + hero Option 1 7-1-7 chart.
 */
export function TimelineTab({ sig, onStepAction }) {
    const model = useMemo(() => build717ChartModel(sig), [sig])
    const rows = model.markers.filter((m) => m.x != null && m.date)

    return (
        <>
            {rows.length ? (
                <Section>
                    <details className={classes.tableBlock}>
                        <summary className={classes.tableTitle}>
                            {i18n.t('Milestones')}
                        </summary>
                        <table className={classes.table}>
                            <thead>
                                <tr>
                                    <th scope="col">{i18n.t('Datetime')}</th>
                                    <th scope="col">
                                        {i18n.t('Checkpoint Name')}
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map((m) => (
                                    <tr
                                        key={m.id}
                                        className={classes.rowClick}
                                        title={m.detail}
                                        tabIndex={0}
                                        role="button"
                                        onClick={() =>
                                            onStepAction?.({
                                                action: m.action,
                                                stepId: m.id,
                                                label: m.label,
                                                enabled: true,
                                                hint: m.detail,
                                            })
                                        }
                                        onKeyDown={(e) => {
                                            if (
                                                e.key === 'Enter' ||
                                                e.key === ' '
                                            ) {
                                                e.preventDefault()
                                                onStepAction?.({
                                                    action: m.action,
                                                    stepId: m.id,
                                                    label: m.label,
                                                    enabled: true,
                                                    hint: m.detail,
                                                })
                                            }
                                        }}
                                    >
                                        <td className={classes.when}>
                                            {fmtDateTime(`${m.date}T12:00:00`)}
                                        </td>
                                        <td>
                                            <span className={classes.event}>
                                                <span
                                                    className={classes.dot}
                                                    style={{
                                                        background: m.color,
                                                    }}
                                                    aria-hidden="true"
                                                />
                                                <span className={classes.name}>
                                                    {m.label}
                                                </span>
                                            </span>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </details>
                </Section>
            ) : null}

            <Section title={i18n.t('7-1-7 timeline')}>
                <Timeline717Chart
                    sig={sig}
                    onMilestoneAction={onStepAction}
                />
            </Section>

            {!sig?.a?.detectedAt && !sig?.a?.onset ? (
                <NoticeBox title={i18n.t('Timeline')}>
                    {i18n.t(
                        'Emergence / detection date missing — record onset or detectedAt so the chart can anchor at D0.'
                    )}
                </NoticeBox>
            ) : null}
        </>
    )
}
