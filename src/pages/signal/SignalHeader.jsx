import i18n from '@dhis2/d2-i18n'
import { Tag } from '@dhis2/ui'
import { Link } from 'react-router-dom'
import { RiskTag, SlaTag, StageTag } from '../../app/shared.jsx'
import { TestDataMark } from '../../app/TestDataMark.jsx'
import { optLabel } from '../../domain/options.js'
import { displayTitle } from '../../domain/restricted.js'
import { ouLabel, stageClock } from '../../domain/store.js'
import { fmtDateTime } from '../../domain/time.js'
import { chainHome } from '../../domain/workflowChain.js'
import { formatSla, originOf } from './helpers.js'
import { Kv } from './Kv.jsx'
import { LifecycleStrip } from './LifecycleStrip.jsx'
import classes from './SignalPage.module.css'

const ORIGIN_SHORT = {
    EIOS: 'EIOS',
    IBS: 'IBS',
    MANUAL: '',
    CONNECTOR: 'API',
    IMPORT: 'CSV',
}

export function SignalHeader({ sig, actionBar, onLifecycleAction }) {
    const a = sig.a || {}
    const clock = stageClock(sig)
    const origin = originOf(sig)
    const originShort = ORIGIN_SHORT[origin]

    return (
        <>
            <div className={classes.crumbs}>
                <Link to={chainHome(sig).to}>
                    ‹ {i18n.t(chainHome(sig).label)}
                </Link>
            </div>
            <div className={classes.head}>
                <div className={classes.titleRow}>
                    <span className={classes.key}>{a.key}</span>
                    <StageTag stage={a.stage} />
                    {originShort ? (
                        <Tag neutral>{originShort}</Tag>
                    ) : null}
                    {a.historical === 'true' ? (
                        <Tag neutral>{i18n.t('Historical')}</Tag>
                    ) : null}
                    {a.confidentiality && a.confidentiality !== 'OPEN' ? (
                        <Tag>
                            {optLabel('confidentiality', a.confidentiality)}
                        </Tag>
                    ) : null}
                </div>
                <h1 className={classes.title}>
                    {displayTitle(sig) || optLabel('hazard', a.hazard)}
                    <TestDataMark record={sig} />
                </h1>
                <div className={classes.meta}>
                    <Kv label={i18n.t('Hazard')}>
                        {optLabel('hazard', a.hazard)}
                    </Kv>
                    <Kv label={i18n.t('Location')}>{ouLabel(sig.orgUnit)}</Kv>
                    <Kv label={i18n.t('Risk')}>
                        <RiskTag risk={a.risk} />
                    </Kv>
                    <Kv label={i18n.t('Owner')}>{a.owner}</Kv>
                    <Kv label={i18n.t('SLA')}>
                        <SlaTag
                            status={clock.status}
                            label={formatSla(sig, clock)}
                        />
                    </Kv>
                    <Kv label={i18n.t('Lead sector')}>
                        {optLabel('sector', a.leadSector)}
                    </Kv>
                    <Kv label={i18n.t('Received')}>
                        {fmtDateTime(sig.enrolledAt)}
                    </Kv>
                    <Kv label={i18n.t('Priority')}>
                        {optLabel('priority', a.priority)}
                    </Kv>
                </div>
                {actionBar}
            </div>
            <LifecycleStrip sig={sig} onStepAction={onLifecycleAction} />
        </>
    )
}
