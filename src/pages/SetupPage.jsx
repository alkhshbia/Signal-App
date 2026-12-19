import i18n from '@dhis2/d2-i18n'
import {
    Button,
    InputField,
    NoticeBox,
    CircularLoader,
} from '@dhis2/ui'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../app/AppProvider.jsx'
import { PageHeader, useToast } from '../app/shared.jsx'
import classes from '../App.module.css'
import { applyAccessRules, accessStatus, migrateRestricted, needsMigration, transitionalMetadata } from '../domain/access.js'
import { post, exists } from '../domain/api.js'
import { cfg, saveConfig } from '../domain/config.js'
import { sourceRouteStatus, sources as enrichSources } from '../domain/enrich.js'
import { seedRules } from '../domain/ibs.js'
import { IDS } from '../domain/ids.js'
import { sendEmail, smtpConfigured } from '../domain/notify.js'
import {
    assignSelectedOrgUnits,
    countProgramAssignments,
    dhis2ErrorMessage,
    listProgramOrgUnitIds,
    signalProgramId,
    casesProgramId,
} from '../domain/programOrgUnits.js'
import { canInstallMetadata, PROGRAM_PROBE_STATUS as PROBE } from '../domain/programProbe.js'
import { loadSession, serverListsReady } from '../domain/store.js'
import { listFieldChanges } from '../domain/workflow.js'

function CheckRow({ label, ok, href, detail }) {
    return (
        <tr>
            <td>
                {label}
                {detail ? <div className={classes.muted}>{detail}</div> : null}
            </td>
            <td>
                {ok === null ? (
                    <span className={classes.muted}>?</span>
                ) : ok ? (
                    <span className={classes.checkOk}>✓ {i18n.t('OK')}</span>
                ) : (
                    <span className={classes.checkBad}>
                        ✕ {i18n.t('Problem')}
                    </span>
                )}
            </td>
            <td>
                {!ok && href ? <Link to={href}>{i18n.t('Fix')}</Link> : null}
            </td>
        </tr>
    )
}

function Card({ title, children }) {
    return (
        <section className={classes.card} style={{ marginBottom: 16 }}>
            {title ? <h2 className={classes.sectionTitle}>{title}</h2> : null}
            {children}
        </section>
    )
}

export default function SetupPage() {
    const { me, programInstalled, S, reloadConfig, can } = useApp()
    const toast = useToast()
    const [smtp, setSmtp] = useState(null)
    const [ouAssigned, setOuAssigned] = useState(0)
    const [ouTotal, setOuTotal] = useState(0)
    const [selectedOus, setSelectedOus] = useState([])
    const [signalOus, setSignalOus] = useState(new Set())
    const [casesOus, setCasesOus] = useState(new Set())
    const [assignError, setAssignError] = useState('')
    const [assigning, setAssigning] = useState(false)
    const [dataOk, setDataOk] = useState(false)
    const [routes, setRoutes] = useState(null)
    const [access, setAccess] = useState(null)
    const [loading, setLoading] = useState(true)
    const [log, setLog] = useState('')
    const [installing, setInstalling] = useState(false)
    const [testTo, setTestTo] = useState(me?.email || '')

    useEffect(() => {
        let cancelled = false
        ;(async () => {
            setLoading(true)
            try {
                const smtpVal = await smtpConfigured()
                let assigned = 0
                let total = 0
                let dsOk = false
                if (programInstalled) {
                    try {
                        const counts = await countProgramAssignments()
                        const [signalIds, casesIds] = await Promise.all([
                            listProgramOrgUnitIds(signalProgramId()),
                            listProgramOrgUnitIds(casesProgramId()),
                        ])
                        assigned = counts.assigned
                        total = counts.total
                        if (!cancelled) {
                            setSignalOus(new Set(signalIds))
                            setCasesOus(new Set(casesIds))
                        }
                    } catch (e) {
                        setAssignError(dhis2ErrorMessage(e))
                    }
                }
                // Optional IBS aggregate dataset (instance-specific UID in config).
                // Use a filter probe so a missing dataset never 404s in the console.
                dsOk = cfg().ibsDataSet
                    ? await exists('dataSets', cfg().ibsDataSet)
                    : false
                let routeInfo = null
                try {
                    const st = await sourceRouteStatus()
                    const enabled = new Set(enrichSources().filter((s) => s.enabled).map((s) => s.id))
                    const wanted = st.filter((x) => enabled.has(x.id))
                    routeInfo = { total: wanted.length, ok: wanted.filter((x) => x.exists && !x.disabled).length }
                } catch {
                    routeInfo = null
                }
                let acc = null
                if (programInstalled) {
                    try {
                        acc = await accessStatus()
                    } catch {
                        acc = null
                    }
                }
                if (!cancelled) {
                    setAccess(acc)
                    setRoutes(routeInfo)
                    setSmtp(smtpVal)
                    setOuAssigned(assigned)
                    setOuTotal(total)
                    setDataOk(dsOk)
                    setTestTo(me?.email || '')
                }
            } finally {
                if (!cancelled) {
                    setLoading(false)
                }
            }
        })()
        return () => {
            cancelled = true
        }
    }, [programInstalled, me?.email])

    const inGroup =
        S.roles.size > 0
            ? true
            : (me?.userGroups || []).some((g) =>
                  Object.values(IDS.userGroups).includes(g.id)
              )

    const signalProbe = S.programProbes?.signal
    const casesProbe = S.programProbes?.cases
    const probeText = (probe) => {
        const labels = {
            [PROBE.INSTALLED]: i18n.t('Metadata found'),
            [PROBE.MISSING]: i18n.t('Metadata not found'),
            [PROBE.DENIED]: i18n.t('Metadata check denied by server'),
            [PROBE.NETWORK_ERROR]: i18n.t('Metadata check failed due to network or server error'),
            [PROBE.SCHEMA_ERROR]: i18n.t('Metadata response had an unexpected schema'),
            [PROBE.UNKNOWN_ERROR]: i18n.t('Metadata check failed'),
        }
        return probe ? labels[probe.status] || i18n.t('Metadata check pending') : i18n.t('Metadata check pending')
    }
    const checks = [
        [
            i18n.t('Signal program installed'),
            signalProbe?.status === PROBE.INSTALLED,
            null,
            probeText(signalProbe),
        ],
        [
            i18n.t('Cases program (Signal cases)'),
            casesProbe?.status === PROBE.INSTALLED,
            '/cases',
            probeText(casesProbe),
        ],
        [i18n.t('Configuration saved'), !!cfg()._saved, '/admin/general'],
        [
            i18n.t('Country code and time zone set'),
            !!(cfg().countryCode && cfg().timeZone),
            '/admin/general',
            i18n.t('Until a time zone is set the browser time zone is used.'),
        ],
        [
            `${i18n.t('Program assigned to org units')}${
                programInstalled ? ` (${ouAssigned}/${ouTotal})` : ''
            }`,
            programInstalled
                ? ouTotal > 0 && ouAssigned >= ouTotal
                : false,
            null,
        ],
        [
            i18n.t('You belong to a signal user group'),
            inGroup,
            null,
        ],
        [i18n.t('Email server configured'), smtp, null],
        [
            `${i18n.t('Enrichment source routes created')}${routes ? ` (${routes.ok}/${routes.total})` : ''}`,
            // Optional: a DHIS2 administrator creates them (README → External services and routes).
            routes ? routes.total === 0 || routes.ok >= routes.total : null,
            '/admin/sources',
            routes ? undefined : i18n.t('Could not check routes with this account.'),
        ],
        [
            i18n.t('Reporter details and restricted signals in the "Restricted details" stage'),
            access ? !!(access.restrictedStage && access.intakeClean) : null,
            null,
            i18n.t('Run Install / update metadata: it moves existing reporter details and restricted content.'),
        ],
        [
            i18n.t('Configuration and app state protected by data store sharing'),
            access ? access.datastore : null,
            null,
            i18n.t('Run Install / update metadata to apply the sharing.'),
        ],
        [
            i18n.t('Server-side list paging (SIG List field filled)'),
            // Optional: lists work without it; with it they load one page at a time.
            serverListsReady() && listFieldChanges(S.signals).length === 0 ? true : null,
            '/admin/general',
            i18n.t('Import the metadata, then an administrator fills the list field once in Configuration → General.'),
        ],
        [
            `${i18n.t('Aggregate data for threshold rules')} (${cfg().ibsDataSet || '—'})`,
            // Optional until an admin points Configuration → IBS at a real dataset.
            dataOk ? true : cfg().ibsDataSet ? false : null,
            '/admin/ibs',
        ],
        [
            i18n.t('IBS rules'),
            (cfg().ibsRules || []).length > 0,
            '/admin/ibs',
        ],
    ]

    const installMetadata = async () => {
        setInstalling(true)
        setLog(i18n.t('Loading…'))
        try {
            const md = await fetch('metadata.json').then((r) => {
                if (!r.ok) {
                    throw new Error(`metadata.json HTTP ${r.status}`)
                }
                return r.json()
            })
            const lines = []
            const say = (line) => {
                lines.push(line)
                setLog(lines.join('\n'))
            }
            // Servers set up before 2.2.1 keep reporter details in the shared Intake stage. Attach the new
            // Restricted details stage first (old fields still attached), move the data, then import the final
            // metadata, which detaches the old fields.
            if (await needsMigration()) {
                say(i18n.t('Moving reporter details and restricted content to the "Restricted details" stage…'))
                await post(
                    '/metadata?importStrategy=CREATE_AND_UPDATE&atomicMode=ALL&identifier=UID',
                    transitionalMetadata(md)
                )
                const mig = await migrateRestricted(say)
                if (mig.errors) {
                    throw new Error(
                        i18n.t('Some signals could not be migrated. The metadata was not finalised; fix the errors above and run the install again.')
                    )
                }
            }
            const res = await post(
                '/metadata?importStrategy=CREATE_AND_UPDATE&atomicMode=ALL&identifier=UID',
                md
            )
            const report = res?.response || res || {}
            const errs = []
            const walk = (node) => {
                if (!node || typeof node !== 'object') {
                    return
                }
                if (Array.isArray(node)) {
                    node.forEach(walk)
                    return
                }
                if (node.message && (node.status === 'ERROR' || node.errorCode)) {
                    errs.push(node.message)
                }
                Object.values(node).forEach(walk)
            }
            walk(report)
            const status = String(report.status || res.status || '').toUpperCase()
            const text = JSON.stringify(report, null, 2).slice(0, 4000)
            if (
                status === 'OK' ||
                status === 'SUCCESS' ||
                (!errs.length && !status.includes('ERROR'))
            ) {
                await loadSession()
                try {
                    await applyAccessRules(say)
                } catch (ex) {
                    say(`${i18n.t('Access rules not applied')}: ${dhis2ErrorMessage(ex)}`)
                }
                if (!cfg()._saved) {
                    const c = { ...cfg() }
                    try {
                        // Seed only when a data set is configured and rules were really created (no default data set).
                        const seeded = c.ibsDataSet ? await seedRules(c.ibsDataSet) : []
                        if (seeded.length) {
                            c.ibsRules = seeded
                            c.ibsSeeded = true
                        }
                    } catch {
                        /* optional */
                    }
                    await saveConfig(c, me.username)
                    await reloadConfig?.()
                }
                setLog([...lines, text].join('\n'))
                toast(i18n.t('Metadata installed'), { success: true })
                setTimeout(() => window.location.reload(), 800)
            } else {
                setLog(text)
                toast(errs[0] || res.message || i18n.t('Import failed'), {
                    critical: true,
                })
            }
        } catch (ex) {
            const msg = dhis2ErrorMessage(ex)
            setLog(msg)
            setAssignError(msg)
            toast(msg, { critical: true })
        } finally {
            setInstalling(false)
        }
    }

    return (
        <>
            <PageHeader title={i18n.t('Setup')} />

            {loading ? (
                <div className={classes.loading}>
                    <CircularLoader />
                    <span>{i18n.t('Loading…')}</span>
                </div>
            ) : (
                <>
                    <Card title={i18n.t('Readiness check')}>
                        <div className={classes.tableWrap}>
                            <table className={classes.dataTable}>
                                <tbody>
                                    {checks.map(([label, ok, href, detail]) => (
                                        <CheckRow
                                            key={label}
                                            label={label}
                                            ok={ok}
                                            href={href}
                                            detail={detail}
                                        />
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        {assignError ? (
                            <NoticeBox
                                error
                                title={i18n.t('Organisation units')}
                            >
                                {assignError}
                            </NoticeBox>
                        ) : null}
                        {smtp === false ? (
                            <NoticeBox warning title={i18n.t('Email')}>
                                {i18n.t(
                                    'SMTP is not configured. Open DHIS2 System Settings → Email, then retry the test below.'
                                )}
                            </NoticeBox>
                        ) : null}
                    </Card>

                    <Card title={i18n.t('Install / update metadata')}>
                        <p className={classes.muted}>
                            {i18n.t(
                                'Signal tracked entity type, program attributes, stages, option sets, relationship types, user groups and program indicators. Safe to run again (updates in place, keeps data).'
                            )}
                        </p>
                        <div className={classes.row}>
                            <Button
                                primary
                                disabled={installing || !canInstallMetadata(S.programProbes)}
                                loading={installing}
                                onClick={installMetadata}
                            >
                                {i18n.t('Install / update metadata')}
                            </Button>
                            <Button
                                secondary
                                disabled={!can?.('configure') || !selectedOus.length || installing || assigning}
                                loading={assigning}
                                onClick={async () => {
                                    setAssigning(true)
                                    setAssignError('')
                                    try {
                                        const result = await assignSelectedOrgUnits(selectedOus)
                                        let report = result.failures.map((failure) =>
                                            `${failure.programId}/${failure.orgUnitId}: ${failure.message}`
                                        ).join('\n')
                                        try {
                                            const fresh = await countProgramAssignments()
                                            const [signalIds, casesIds] = await Promise.all([
                                                listProgramOrgUnitIds(signalProgramId()),
                                                listProgramOrgUnitIds(casesProgramId()),
                                            ])
                                            setOuAssigned(fresh.assigned)
                                            setOuTotal(fresh.total)
                                            setSignalOus(new Set(signalIds))
                                            setCasesOus(new Set(casesIds))
                                        } catch (error) {
                                            report = [report, dhis2ErrorMessage(error)].filter(Boolean).join('\n')
                                        }
                                        setAssignError(report)
                                        toast(report || i18n.t('Selected organisation units assigned.'), {
                                            success: !report,
                                            critical: !!report,
                                        })
                                    } catch (e) {
                                        const msg = dhis2ErrorMessage(e)
                                        setAssignError(msg)
                                        toast(msg, { critical: true })
                                        try {
                                            const fresh =
                                                await countProgramAssignments()
                                            setOuAssigned(fresh.assigned)
                                            setOuTotal(fresh.total)
                                        } catch {
                                            /* keep the assignment error */
                                        }
                                    } finally {
                                        setAssigning(false)
                                    }
                                }}
                            >
                                {i18n.t('Assign selected org units')}
                            </Button>
                        </div>
                        <label className={classes.filterField}>
                            {i18n.t('Preview and select organisation units')}
                            <select
                                multiple
                                aria-label={i18n.t('Preview and select organisation units')}
                                value={selectedOus}
                                disabled={!can?.('configure') || installing || assigning}
                                onChange={(event) => setSelectedOus(
                                    [...event.target.selectedOptions].map((option) => option.value)
                                )}
                                style={{ display: 'block', minHeight: 180, width: '100%' }}
                            >
                                {[...S.ous.values()].map((ou) => (
                                    <option key={ou.id} value={ou.id}>
                                        {ou.displayName || ou.id} — {ou.id} · Signal {signalOus.has(ou.id) ? 'assigned' : 'not assigned'} · Cases {casesOus.has(ou.id) ? 'assigned' : 'not assigned'}
                                    </option>
                                ))}
                            </select>
                        </label>
                        {!inGroup ? (
                            <NoticeBox warning title={i18n.t('Signal access')}>
                                {i18n.t('Ask a DHIS2 administrator to assign your approved Signal user group, then reload this page.')}
                            </NoticeBox>
                        ) : null}
                        {log ? (
                            <pre className={classes.preLog}>{log}</pre>
                        ) : null}
                    </Card>

                    <Card title={i18n.t('Send a test email')}>
                        <div className={classes.row}>
                            <div className={classes.filterField}>
                                <InputField
                                    type="email"
                                    label={i18n.t('Send test to')}
                                    value={testTo}
                                    onChange={({ value }) =>
                                        setTestTo(value || '')
                                    }
                                    dense
                                />
                            </div>
                            <Button
                                onClick={async () => {
                                    try {
                                        await sendEmail(
                                            [testTo],
                                            '[Signal management] Test',
                                            `Test email from the Signal management app (${window.location.host}) at ${new Date().toISOString()}.`
                                        )
                                        toast(i18n.t('Test email sent'), {
                                            success: true,
                                        })
                                    } catch (e) {
                                        toast(e.message || String(e), {
                                            critical: true,
                                        })
                                    }
                                }}
                            >
                                {i18n.t('Test')}
                            </Button>
                        </div>
                    </Card>

                    <Card title={i18n.t('EIOS connector')}>
                        <p className={classes.muted}>
                            {i18n.t(
                                'Optional server-side importer for pinned EIOS articles. See the documentation (docs/eios-connector.md) and download the zip from Configuration → EIOS or public/connector/eios-connector.zip.'
                            )}
                        </p>
                        <a href="connector/eios-connector.zip" download>
                            {i18n.t('Download eios-connector.zip')}
                        </a>
                    </Card>
                </>
            )}
        </>
    )
}
