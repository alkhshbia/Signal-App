import i18n from '@dhis2/d2-i18n'
import {
    DataTable,
    DataTableBody,
    DataTableCell,
    DataTableColumnHeader,
    DataTableHead,
    DataTableRow,
    NoticeBox,
} from '@dhis2/ui'
import { SlaTag } from '../../../app/shared.jsx'
import { CONTEXT } from '../../../domain/api.js'
import { cfg } from '../../../domain/config.js'
import { optLabel } from '../../../domain/options.js'
import { restrictedView } from '../../../domain/restricted.js'
import { can, stageClock } from '../../../domain/store.js'
import {
    fmtDate,
    fmtDateTime,
    fmtDuration,
} from '../../../domain/time.js'
import {
    formatSla,
    k717,
    lastOf,
    mark717Label,
    originOf,
    defLabel,
} from '../helpers.js'
import { Kv, Section } from '../Kv.jsx'
import classes from '../SignalPage.module.css'

export function OverviewTab({ sig, onOpen717 }) {
    const intake = lastOf(sig, 'intake') || { v: {} }
    const ibs = lastOf(sig, 'ibs')
    const verif = lastOf(sig, 'verification') || { v: {} }
    const riskEv = lastOf(sig, 'risk') || { v: {} }
    const v = intake.v
    const srcs = (sig.events || []).filter((e) => e.stage === 'sourceReport')
    // Reporter details and restricted content come from the Restricted details stage, which DHIS2 only returns to
    // users whose groups may read it (1.3.0 access model). Older signals may still hold them in Intake.
    const rv = restrictedView(sig)
    const showConf = can('viewConfidential') || rv.visible
    const clock = stageClock(sig)
    const k = k717(sig)
    const a = sig.a

    return (
        <div className={classes.grid2}>
            <div>
                <Section
                    title={`${i18n.t('Original report (read-only)')}${rv.restrictedSig && !rv.hidden ? ' 🔒' : ''}`}
                >
                    {rv.hidden ? (
                        <NoticeBox warning>
                            {i18n.t(
                                'This signal is restricted. Its title, report and reporter details are visible only to the triage, risk assessment and manager groups.'
                            )}
                        </NoticeBox>
                    ) : null}
                    <pre className={classes.report}>
                        {(rv.restrictedSig && rv.report) || v.report || '—'}
                    </pre>
                </Section>

                {ibs ? (
                    <Section title={i18n.t('IBS threshold rule')}>
                        <div className={classes.kvGrid}>
                            <Kv label={i18n.t('Rule')}>
                                {(
                                    cfg().ibsRules.find(
                                        (r) => r.id === ibs.v.ibsRule
                                    ) || {}
                                ).name || ibs.v.ibsRule}
                            </Kv>
                            <Kv label={i18n.t('Period')}>{ibs.v.ibsPeriod}</Kv>
                            <Kv label={i18n.t('Observed')}>
                                {ibs.v.ibsObserved}
                            </Kv>
                            <Kv label={i18n.t('Threshold')}>
                                {`${ibs.v.ibsThreshold} (${ibs.v.ibsType})`}
                            </Kv>
                        </div>
                        {cfg().ibsDataSet ? (
                            <a
                                className={classes.link}
                                target="_blank"
                                rel="noopener noreferrer"
                                href={`${CONTEXT}/dhis-web-aggregate-data-entry/index.html#/?dataSetId=${cfg().ibsDataSet}&orgUnitId=${sig.orgUnit}&periodId=${ibs.v.ibsPeriod}`}
                            >
                                {i18n.t('Sources')} ↗
                            </a>
                        ) : null}
                    </Section>
                ) : null}

                <Section title={i18n.t('Overview')}>
                    <div className={classes.kvGrid}>
                        <Kv label={i18n.t('Detection method')}>
                            {optLabel('method', a.method)}
                        </Kv>
                        <Kv label={i18n.t('Source')}>
                            {optLabel('source', a.source)}
                        </Kv>
                        <Kv label={i18n.t('Origin system')}>
                            {optLabel('origin', originOf(sig))}
                        </Kv>
                        {a.extId ? (
                            <Kv label={i18n.t('External ID')}>{a.extId}</Kv>
                        ) : null}
                        {a.extUrl && /^https?:\/\//i.test(a.extUrl) ? (
                            <Kv label={i18n.t('Source article')}>
                                <a
                                    href={a.extUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className={classes.link}
                                >
                                    {(() => {
                                        try {
                                            return new URL(a.extUrl).hostname
                                        } catch {
                                            return a.extUrl
                                        }
                                    })()}{' '}
                                    ↗
                                </a>
                            </Kv>
                        ) : null}
                        <Kv label={i18n.t('Source reliability')}>
                            {optLabel('reliability', v.reliability)}
                        </Kv>
                        <Kv label={i18n.t('Hazard group')}>
                            {optLabel('hazardGroup', a.hazardGroup)}
                        </Kv>
                        <Kv label={i18n.t('Signal definition')}>
                            {defLabel(v.signalDefinition)}
                        </Kv>
                        <Kv label={i18n.t('Village, site or place detail')}>
                            {v.place}
                        </Kv>
                        <Kv label={i18n.t('Emergence (onset)')}>
                            {fmtDate(a.onset)}
                        </Kv>
                        <Kv label={i18n.t('Detected')}>
                            {fmtDate(v.sourceDetection)}
                        </Kv>
                        <Kv label={i18n.t('Cases')}>{a.cases}</Kv>
                        <Kv label={i18n.t('Deaths')}>{a.deaths}</Kv>
                        <Kv label={i18n.t('People affected')}>
                            {v.peopleAffected}
                        </Kv>
                        <Kv label={i18n.t('Animals affected')}>{v.animals}</Kv>
                        <Kv label={i18n.t('Animal deaths')}>
                            {v.animalDeaths}
                        </Kv>
                        <Kv label={i18n.t('Sectors involved')}>
                            {(a.sectors || '')
                                .split(',')
                                .filter(Boolean)
                                .map((s) => optLabel('sector', s))
                                .join(', ')}
                        </Kv>
                        <Kv label={`${i18n.t('Source')} #`}>
                            {a.sourceCount || 1}
                        </Kv>
                        {showConf ? (
                            <>
                                <Kv label={i18n.t('Reporter name')}>
                                    {rv.reporterName || v.reporterName}
                                </Kv>
                                <Kv label={i18n.t('Reporter phone')}>
                                    {rv.reporterPhone || v.reporterPhone}
                                </Kv>
                                <Kv label={i18n.t('Reporter organisation')}>
                                    {v.reporterOrg}
                                </Kv>
                            </>
                        ) : null}
                    </div>
                </Section>

                <Section title={i18n.t('WHO signal log')}>
                    <div className={classes.kvGrid}>
                        <Kv label={i18n.t('Verification started')}>
                            {fmtDate(verif.v.verifStartedAt)}
                        </Kv>
                        <Kv label={i18n.t('Verification ended')}>
                            {fmtDate(verif.v.verifEndedAt || a.verifiedAt)}
                        </Kv>
                        <Kv label={i18n.t('Verification outcome')}>
                            {optLabel('verifOutcome', verif.v.verifOutcome)}
                        </Kv>
                        <Kv label={i18n.t('Verification rationale')}>
                            {verif.v.verifNotes}
                        </Kv>
                        <Kv label={i18n.t('Cases (male / female / under 5)')}>
                            {[
                                verif.v.verifCasesMale,
                                verif.v.verifCasesFemale,
                                verif.v.verifCasesUnder5,
                            ]
                                .map((x) => (x === '' || x == null ? '—' : x))
                                .join(' / ')}
                        </Kv>
                        <Kv label={i18n.t('Deaths (male / female / under 5)')}>
                            {[
                                verif.v.verifDeathsMale,
                                verif.v.verifDeathsFemale,
                                verif.v.verifDeathsUnder5,
                            ]
                                .map((x) => (x === '' || x == null ? '—' : x))
                                .join(' / ')}
                        </Kv>
                        <Kv label={i18n.t('Exposures / context')}>
                            {verif.v.verifExposure}
                        </Kv>
                        <Kv label={i18n.t('Re-verification date')}>
                            {fmtDate(
                                verif.v.verifReVerifyAt ||
                                    a.reVerifyAt ||
                                    verif.v.verifDue
                            )}
                        </Kv>
                        <Kv label={i18n.t('Hazard pillar')}>
                            {optLabel('risk', riskEv.v.raPillarHazard)}
                        </Kv>
                        <Kv label={i18n.t('Exposure pillar')}>
                            {optLabel('risk', riskEv.v.raPillarExposure)}
                        </Kv>
                        <Kv label={i18n.t('Context pillar')}>
                            {optLabel('risk', riskEv.v.raPillarContext)}
                        </Kv>
                        <Kv label={i18n.t('Risk characterization')}>
                            {optLabel('risk', a.risk || riskEv.v.raDecided)}
                        </Kv>
                        <Kv label={i18n.t('Alert decision')}>
                            {optLabel('decision', a.decision || riskEv.v.raDecision)}
                        </Kv>
                        <Kv label={i18n.t('Risk justification')}>
                            {riskEv.v.raJustification}
                        </Kv>
                    </div>
                </Section>

                {srcs.length ? (
                    <Section title={`${i18n.t('Source')} (${srcs.length})`}>
                        {srcs.map((e) => (
                            <div key={e.event} className={classes.src}>
                                <div className={classes.sub}>
                                    {fmtDateTime(e.createdAt)} ·{' '}
                                    {optLabel('source', e.v.srcChannel)}
                                    {e.v.srcFromSignal
                                        ? ` · ⧉ ${e.v.srcFromSignal}`
                                        : ''}
                                </div>
                                <pre className={classes.reportSmall}>
                                    {e.v.srcText || ''}
                                </pre>
                                {showConf && e.v.srcReporter ? (
                                    <div className={classes.sub}>
                                        {e.v.srcReporter}
                                    </div>
                                ) : null}
                            </div>
                        ))}
                    </Section>
                ) : null}
                {rv.sources.length ? (
                    <Section title={`${i18n.t('Restricted source details')} 🔒`}>
                        {rv.sources.map((e) => (
                            <div key={e.event} className={classes.src}>
                                <div className={classes.sub}>
                                    {fmtDateTime(e.createdAt)}
                                    {e.v.srcReporter ? ` · ${e.v.srcReporter}` : ''}
                                </div>
                                {e.v.rdTitle || e.v.rdReport ? (
                                    <pre className={classes.reportSmall}>
                                        {`${e.v.rdTitle || ''}\n\n${e.v.rdReport || ''}`}
                                    </pre>
                                ) : null}
                            </div>
                        ))}
                    </Section>
                ) : null}
            </div>

            <div>
                <Section title={i18n.t('Current stage clock')}>
                    {clock.status === 'none' ? (
                        <p className={classes.muted}>
                            {i18n.t('No clock in this stage')}
                        </p>
                    ) : (
                        <div className={classes.kvGrid}>
                            <Kv label={i18n.t('Target')}>
                                {clock.targetH
                                    ? fmtDuration(clock.targetH)
                                    : fmtDate(a.nextReview)}
                            </Kv>
                            <Kv label={i18n.t('Elapsed')}>
                                {clock.elapsedH !== null &&
                                clock.elapsedH !== undefined
                                    ? fmtDuration(clock.elapsedH)
                                    : '—'}
                            </Kv>
                            <Kv label={i18n.t('Remaining')}>
                                <SlaTag
                                    status={clock.status}
                                    label={formatSla(sig, clock)}
                                />
                            </Kv>
                        </div>
                    )}
                </Section>

                <Section title={i18n.t('7-1-7 milestones')}>
                    <div className={classes.tableWrap}>
                        <DataTable>
                            <DataTableHead>
                                <DataTableRow>
                                    <DataTableColumnHeader>
                                        {i18n.t('Interval')}
                                    </DataTableColumnHeader>
                                    <DataTableColumnHeader>
                                        {i18n.t('Actual')}
                                    </DataTableColumnHeader>
                                    <DataTableColumnHeader>
                                        {i18n.t('Target')}
                                    </DataTableColumnHeader>
                                    <DataTableColumnHeader />
                                </DataTableRow>
                            </DataTableHead>
                            <DataTableBody>
                                {[
                                    [
                                        `${i18n.t('Emergence (onset)')} → ${i18n.t('Detected')}`,
                                        k.detection_,
                                    ],
                                    [
                                        `${i18n.t('Detected')} → ${i18n.t('Notified')}`,
                                        k.notification_,
                                    ],
                                    [
                                        `${i18n.t('Notified')} → ${i18n.t('Early response completed')}`,
                                        k.response_,
                                    ],
                                ].map(([lab, x]) => (
                                    <DataTableRow key={lab}>
                                        <DataTableCell>{lab}</DataTableCell>
                                        <DataTableCell>
                                            {x.days !== null &&
                                            x.days !== undefined
                                                ? `${x.days} ${i18n.t('days')}`
                                                : '—'}
                                        </DataTableCell>
                                        <DataTableCell>
                                            ≤ {x.target}
                                        </DataTableCell>
                                        <DataTableCell>
                                            {mark717Label(x.status)}
                                        </DataTableCell>
                                    </DataTableRow>
                                ))}
                                <DataTableRow>
                                    <DataTableCell>
                                        <strong>{i18n.t('Full 7-1-7')}</strong>
                                    </DataTableCell>
                                    <DataTableCell />
                                    <DataTableCell />
                                    <DataTableCell>
                                        {mark717Label(k.full)}
                                    </DataTableCell>
                                </DataTableRow>
                            </DataTableBody>
                        </DataTable>
                    </div>
                    <div className={classes.eraStrip}>
                        {k.eras.map((e) => (
                            <span
                                key={e.n}
                                className={`${classes.eraChip} ${
                                    e.cell === 'met'
                                        ? classes.eraMet
                                        : e.cell === 'missed'
                                          ? classes.eraMissed
                                          : e.cell === 'na'
                                            ? classes.eraNa
                                            : classes.eraNotdone
                                }`}
                                title={`ERA${e.n}`}
                            >
                                ERA{e.n}
                            </span>
                        ))}
                    </div>
                    <div className={classes.kvGrid}>
                        <Kv label={i18n.t('Emergence (onset)')}>
                            {fmtDate(a.onset)}
                        </Kv>
                        <Kv label={i18n.t('Detected')}>
                            {fmtDateTime(a.detectedAt)}
                        </Kv>
                        <Kv label={i18n.t('Notified')}>
                            {fmtDateTime(a.notifiedAt)}
                        </Kv>
                        <Kv label={i18n.t('Triage')}>
                            {fmtDateTime(a.triagedAt)}
                        </Kv>
                        <Kv label={i18n.t('Verified at')}>
                            {fmtDateTime(a.verifiedAt)}
                        </Kv>
                        <Kv label={i18n.t('Risk assessment')}>
                            {fmtDateTime(a.assessedAt)}
                        </Kv>
                        <Kv label={i18n.t('Response started')}>
                            {fmtDate(a.responseStartAt)}
                        </Kv>
                        <Kv label={i18n.t('Early response completed')}>
                            {fmtDate(a.responseDoneAt)}
                        </Kv>
                        <Kv label={i18n.t('Closed')}>
                            {fmtDateTime(a.closedAt)}
                        </Kv>
                    </div>
                    <button
                        type="button"
                        className={classes.link}
                        style={{
                            background: 'none',
                            border: 'none',
                            cursor: 'pointer',
                            padding: 0,
                            marginTop: 8,
                        }}
                        onClick={onOpen717}
                    >
                        {i18n.t('7-1-7')} →
                    </button>
                </Section>
            </div>
        </div>
    )
}
