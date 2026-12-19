import i18n from '@dhis2/d2-i18n'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import classes from '../App.module.css'
import { loadIhrRecords } from '../domain/ewarStore.js'
import {
    isEventRecord,
    riskAssessmentLabel,
} from '../domain/workflowChain.js'
import { SignalQueue } from './SignalQueue.jsx'

export default function EventsPage() {
    const [ihr, setIhr] = useState([])

    useEffect(() => {
        loadIhrRecords()
            .then(setIhr)
            .catch(() => setIhr([]))
    }, [])

    const ihrSection = ihr.length ? (
                <div style={{ marginTop: 20 }}>
                    <h2 className={classes.sectionTitle}>
                        {i18n.t('IHR records')}
                    </h2>
                    <p className={classes.sub}>
                        {i18n.t(
                            'Saved IHR records are kept. Open the linked event to continue. A record with no event is listed here and is not deleted.'
                        )}
                    </p>
                    <div className={classes.tableWrap}>
                        <table className={classes.dataTable}>
                            <thead>
                                <tr>
                                    <th>{i18n.t('Type')}</th>
                                    <th>{i18n.t('Title')}</th>
                                    <th>{i18n.t('Event')}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {ihr.map((row) => (
                                    <tr key={row.id}>
                                        <td>
                                            {row.kind} · Art. {row.article}
                                        </td>
                                        <td>{row.title}</td>
                                        <td>
                                            {row.signalId ? (
                                                <Link
                                                    to={`/signal/${row.signalId}`}
                                                >
                                                    {i18n.t('Open event')}
                                                </Link>
                                            ) : (
                                                i18n.t('No linked event')
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            ) : null

    return (
        <SignalQueue
            serverList="EVENT"
            title={i18n.t('Events')}
            scopeLabel={i18n.t('Verified events')}
            intro={i18n.t(
                'Verified signals. Open an event to do the risk assessment, monitoring, and the IHR decision.'
            )}
            scope={isEventRecord}
            openTab="risk"
            csvPrefix="events"
            emptyText={i18n.t('No verified events.')}
            extraColumns={[
                {
                    name: 'riskAssessment',
                    label: i18n.t('Risk assessment'),
                    render: (s) => i18n.t(riskAssessmentLabel(s)),
                },
            ]}
            footer={ihrSection}
        />
    )
}
