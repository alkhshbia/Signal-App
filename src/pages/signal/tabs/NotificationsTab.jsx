import i18n from '@dhis2/d2-i18n'
import { Button, NoticeBox } from '@dhis2/ui'
import { can } from '../../../domain/store.js'
import { fmtDateTime } from '../../../domain/time.js'
import { eventAuthor } from '../helpers.js'
import { Kv } from '../Kv.jsx'
import classes from '../SignalPage.module.css'

export function NotificationsTab({ sig, onNotify }) {
    const evs = (sig.events || [])
        .filter((e) => e.stage === 'notification')
        .slice()
        .reverse()

    return (
        <div>
            <div className={classes.row} style={{ marginBottom: 12 }}>
                <Button primary onClick={() => onNotify()}>
                    ✉ {i18n.t('Send notification')}
                </Button>
                {!can('notify') ? (
                    <span className={classes.why}>
                        {i18n.t('your role cannot do this')}
                    </span>
                ) : null}
            </div>

            {evs.length ? (
                evs.map((e) => (
                    <div key={e.event} className={classes.eventCard}>
                        <div className={classes.eventHead}>
                            {fmtDateTime(e.createdAt || e.occurredAt)}
                            {eventAuthor(e) ? ` · ${eventAuthor(e)}` : ''}
                        </div>
                        <div className={classes.kvGrid}>
                            <Kv label={i18n.t('Template')}>
                                {e.v.notTemplate}
                            </Kv>
                            <Kv label={i18n.t('Subject')}>
                                {e.v.notSubject}
                            </Kv>
                            <Kv label={i18n.t('Contacts')}>
                                {e.v.notRecipients}
                            </Kv>
                            <Kv label={i18n.t('Status')}>{e.v.notStatus}</Kv>
                        </div>
                    </div>
                ))
            ) : (
                <NoticeBox title={i18n.t('Notifications')}>—</NoticeBox>
            )}
        </div>
    )
}
