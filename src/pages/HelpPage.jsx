import i18n from '@dhis2/d2-i18n'
import { NoticeBox } from '@dhis2/ui'
import { PageHeader } from 'dhis2-app-kit'
import { Link } from 'react-router-dom'
import classes from '../App.module.css'

const SECTIONS = [
    {
        id: 'start',
        title: () => i18n.t('Getting started'),
        body: () =>
            i18n.t(
                'Open Setup to review metadata and organisation-unit readiness. Ask a DHIS2 administrator to assign your approved Signal user group. Then open Incoming reports and use New report. Triage is done on that queue. A report that passes triage becomes a signal.'
            ),
        link: '/setup',
        linkLabel: () => i18n.t('Open Setup'),
    },
    {
        id: 'workflow',
        title: () => i18n.t('Signal workflow'),
        body: () =>
            i18n.t(
                'One record moves forward: incoming report, then signal, then event, then alert. Open the record to triage, verify, assess risk, monitor, and record the IHR decision. The same event is not entered again.'
            ),
        link: '/queues',
        linkLabel: () => i18n.t('Signals'),
    },
    {
        id: 'alerts',
        title: () => i18n.t('Alerts'),
        body: () =>
            i18n.t(
                'WHO EWAR operable flow: Detection → Triage → Signal → Verification → Event → Risk assessment → Alert → Response → Complete/AAR. Use the lifecycle strip, Timeline milestones, or Next-step actions. Alerts page lists Alert-phase only. SLA/IBS stay on Signals. Join SIG - Alerts operators in Setup.'
            ),
        link: '/alerts',
        linkLabel: () => i18n.t('Alerts'),
    },
    {
        id: 'cases',
        title: () => i18n.t('Cases'),
        body: () =>
            i18n.t(
                'Cases is a tracker program (Signal cases) for TEIs linked to signals — also available in Tracker Capture after Install / update metadata.'
            ),
        link: '/cases',
        linkLabel: () => i18n.t('Cases'),
    },
    {
        id: 'dashboard',
        title: () => i18n.t('Dashboard & 7-1-7'),
        body: () =>
            i18n.t(
                'The Dashboard tracks 7-1-7 timeliness, bottlenecks, corrective actions, and performance by hazard, location and people. Filters apply to every sub-tab.'
            ),
        link: '/dashboard/overview',
        linkLabel: () => i18n.t('Dashboard'),
    },
    {
        id: 'trends',
        title: () => i18n.t('Trend Analysis'),
        body: () =>
            i18n.t(
                'Trend Analysis charts signals over time and by hazard group or region. Export CSV from the page header.'
            ),
        link: '/trends',
        linkLabel: () => i18n.t('Trend Analysis'),
    },
    {
        id: 'reports',
        title: () => i18n.t('Reports'),
        body: () =>
            i18n.t(
                'Reports include executive, operational, synthesis, performance, EAR, signal summary and QIRA templates. Export with Print, PDF, Word or Booklet.'
            ),
        link: '/reports',
        linkLabel: () => i18n.t('Reports'),
    },
    {
        id: 'config',
        title: () => i18n.t('Configuration'),
        body: () =>
            i18n.t(
                'Configuration covers hazards, timeliness (SLA), signal definitions, IBS threshold rules, risk tools, 7-1-7 taxonomy, contacts, email templates, notification rules, AI, sources, EIOS, users and history.'
            ),
        link: '/admin/general',
        linkLabel: () => i18n.t('Configuration'),
    },
    {
        id: 'roles',
        title: () => i18n.t('Roles & permissions'),
        body: () =>
            i18n.t(
                'Access comes from DHIS2 user groups (reporters, triage, assessors, managers, viewers, admins) or SIGNAL_MGMT_* authorities. Geography follows each user’s organisation units.'
            ),
        link: '/setup',
        linkLabel: () => i18n.t('Open Setup diagnostics'),
    },
]

export default function HelpPage() {
    return (
        <>
            <PageHeader title={i18n.t('Help')} />
            <NoticeBox title={i18n.t('Signal management')}>
                {i18n.t(
                    'All-hazard, multisectoral signals: intake, triage, verification, risk assessment and response.'
                )}
            </NoticeBox>
            <div className={classes.stack} style={{ marginTop: 16 }}>
                {SECTIONS.map((s) => (
                    <section key={s.id} className={classes.card} id={s.id}>
                        <h2 className={classes.sectionTitle}>{s.title()}</h2>
                        <p className={classes.muted}>{s.body()}</p>
                        {s.link ? (
                            <Link to={s.link}>{s.linkLabel()}</Link>
                        ) : null}
                    </section>
                ))}
            </div>
        </>
    )
}
