import i18n from '@dhis2/d2-i18n'
import {
    Button,
    DataTable,
    DataTableBody,
    DataTableCell,
    DataTableColumnHeader,
    DataTableHead,
    DataTableRow,
    NoticeBox,
    Tag,
} from '@dhis2/ui'
import { optLabel } from '../../../domain/options.js'
import { can, isOpen } from '../../../domain/store.js'
import { fmtDate } from '../../../domain/time.js'
import { responseMilestones } from '../../../domain/workflow.js'
import classes from '../SignalPage.module.css'

export function ActionsTab({ sig, onAdd, onEdit }) {
    const m = responseMilestones(sig)

    return (
        <div>
            {m.allDone &&
            ['EARLY_ACTION', 'MONITORING'].includes(sig.a.stage) ? (
                <NoticeBox valid title={i18n.t('Early actions')}>
                    {i18n.t(
                        'All mandatory actions are complete. Reassess to decide Monitor or Close.'
                    )}
                </NoticeBox>
            ) : null}

            {isOpen(sig) ? (
                <div className={classes.row} style={{ margin: '12px 0' }}>
                    <Button primary onClick={() => onAdd()}>
                        + {i18n.t('Add early action')}
                    </Button>
                    {!can('action') ? (
                        <span className={classes.why}>
                            {i18n.t('your role cannot do this')}
                        </span>
                    ) : null}
                </div>
            ) : null}

            {m.acts.length ? (
                <div className={classes.tableWrap}>
                    <DataTable>
                        <DataTableHead>
                            <DataTableRow>
                                {[
                                    i18n.t('Action type'),
                                    i18n.t('Description'),
                                    i18n.t('Responsible team / person'),
                                    i18n.t('Sector'),
                                    i18n.t('Due'),
                                    i18n.t('Status'),
                                    i18n.t('Completed'),
                                    '',
                                ].map((h) => (
                                    <DataTableColumnHeader key={h || 'x'}>
                                        {h}
                                    </DataTableColumnHeader>
                                ))}
                            </DataTableRow>
                        </DataTableHead>
                        <DataTableBody>
                            {m.acts.map((e) => (
                                <DataTableRow key={e.event}>
                                    <DataTableCell>
                                        {optLabel('actionType', e.v.actType)}
                                        {e.v.actMandatory === 'true' ? (
                                            <span className={classes.sub}>
                                                {' '}
                                                *
                                            </span>
                                        ) : null}
                                    </DataTableCell>
                                    <DataTableCell>
                                        {e.v.actDescription}
                                    </DataTableCell>
                                    <DataTableCell>
                                        {e.v.actResponsible}
                                    </DataTableCell>
                                    <DataTableCell>
                                        {optLabel('sector', e.v.actSector)}
                                    </DataTableCell>
                                    <DataTableCell>
                                        {fmtDate(e.v.actDue)}
                                    </DataTableCell>
                                    <DataTableCell>
                                        <Tag>
                                            {optLabel(
                                                'actionStatus',
                                                e.v.actStatus
                                            )}
                                        </Tag>
                                    </DataTableCell>
                                    <DataTableCell>
                                        {fmtDate(e.v.actCompleted)}
                                    </DataTableCell>
                                    <DataTableCell>
                                        {can('action') ? (
                                            <Button
                                                small
                                                secondary
                                                onClick={() => onEdit(e)}
                                            >
                                                {i18n.t('Edit')}
                                            </Button>
                                        ) : null}
                                    </DataTableCell>
                                </DataTableRow>
                            ))}
                        </DataTableBody>
                    </DataTable>
                </div>
            ) : (
                <NoticeBox title={i18n.t('No early actions yet.')}>
                    {i18n.t('No early actions yet.')}
                </NoticeBox>
            )}
        </div>
    )
}
