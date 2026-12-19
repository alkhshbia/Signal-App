import i18n from '@dhis2/d2-i18n'
import {
    Button,
    ButtonStrip,
    Checkbox,
    InputField,
    Modal,
    ModalActions,
    ModalContent,
    ModalTitle,
    NoticeBox,
    OrganisationUnitTree,
    Radio,
    SingleSelectField,
    SingleSelectOption,
    TextAreaField,
} from '@dhis2/ui'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useApp } from '../app/AppProvider.jsx'
import {
    optionItems,
    PageHeader,
    StageTag,
    useToast,
} from '../app/shared.jsx'
import { TestDataMark } from '../app/TestDataMark.jsx'
import classes from '../App.module.css'
import { cfg, enabledHazards, hazardGroupOf } from '../domain/config.js'
import { OPTION_CODES } from '../domain/ids.js'
import { currentLanguage } from '../domain/language.js'
import { optLabel } from '../domain/options.js'
import { isRestricted, sourceEvents } from '../domain/restricted.js'
import {
    findDuplicatesAsync,
    loadSignal,
    ouName,
} from '../domain/store.js'
import { fmtDate, utcStamp } from '../domain/time.js'
import { addEvents, createSignal } from '../domain/workflow.js'
import { chainHome } from '../domain/workflowChain.js'

const SOURCE_CODES = OPTION_CODES.source.filter((x) => x !== 'IBS_SYSTEM')

function emptyForm() {
    return {
        source: '',
        reliability: 'UNKNOWN',
        hazardGroup: '',
        hazard: '',
        title: '',
        report: '',
        signalDefinition: '',
        orgUnit: '',
        orgUnitPath: '',
        place: '',
        onset: '',
        sourceDetection: '',
        cases: '',
        deaths: '',
        peopleAffected: '',
        animals: '',
        animalDeaths: '',
        sectors: [],
        leadSector: '',
        confidentiality: 'OPEN',
        reporterName: '',
        reporterPhone: '',
        reporterOrg: '',
    }
}

export default function IntakePage() {
    const { can, me, refreshSignals, version } = useApp()
    const toast = useToast()
    const navigate = useNavigate()
    const c = cfg()
    const [form, setForm] = useState(emptyForm)
    const [error, setError] = useState('')
    const [saving, setSaving] = useState(false)
    const [dups, setDups] = useState(null)
    const [dupChoice, setDupChoice] = useState('new')

    const roots = useMemo(
        () => (me?.organisationUnits || []).map((o) => o.id),
        [me]
    )

    const defaultSelected = useMemo(() => {
        const only = me?.organisationUnits || []
        if (only.length === 1 && only[0].level >= 3) {
            return {
                id: only[0].id,
                path: only[0].path,
            }
        }
        return null
    }, [me])

    useEffect(() => {
        if (defaultSelected && !form.orgUnit) {
            setForm((f) => ({
                ...f,
                orgUnit: defaultSelected.id,
                orgUnitPath: defaultSelected.path,
            }))
        }
    }, [defaultSelected])

    const lang = currentLanguage()

    const hazardOptions = useMemo(() => {
        const g = form.hazardGroup
        return enabledHazards().filter(
            (code) => !g || hazardGroupOf(code) === g
        )
    }, [form.hazardGroup, version])

    const defOptions = useMemo(
        () =>
            (c?.definitions || []).map((d) => ({
                value: d.code,
                label: d[lang] || d.en,
            })),
        [c, lang]
    )

    if (!can('create')) {
        return (
            <>
                <PageHeader title={i18n.t('New report')} />
                <NoticeBox warning title={i18n.t('New report')}>
                    {i18n.t(
                        'You do not have access to create signals. Ask a DHIS2 administrator to review your approved Signal role, then refresh.'
                    )}{' '}
                    <a href="#/setup">{i18n.t('Open Setup')}</a>
                </NoticeBox>
            </>
        )
    }

    const set = (key) => (payload) => {
        const value =
            payload && typeof payload === 'object' && 'value' in payload
                ? payload.value
                : payload && typeof payload === 'object' && 'selected' in payload
                  ? payload.selected
                  : payload
        setForm((f) => {
            const next = { ...f, [key]: value }
            if (key === 'hazardGroup') {
                next.leadSector = c.leadSector[value] || f.leadSector
                if (
                    f.hazard &&
                    hazardGroupOf(f.hazard) !== value
                ) {
                    next.hazard = ''
                }
            }
            if (key === 'hazard' && value) {
                if (!f.hazardGroup) {
                    next.hazardGroup = hazardGroupOf(value)
                    next.leadSector =
                        c.leadSector[next.hazardGroup] || f.leadSector
                }
                if ((c.animalHazards || []).includes(value)) {
                    if (!next.sectors.includes('ANIMAL')) {
                        next.sectors = [...next.sectors, 'ANIMAL']
                    }
                }
            }
            return next
        })
    }

    const toggleSector = (code, checked) => {
        setForm((f) => ({
            ...f,
            sectors: checked
                ? [...new Set([...f.sectors, code])]
                : f.sectors.filter((s) => s !== code),
        }))
    }

    const onOuChange = ({ id, path, checked }) => {
        if (checked) {
            setForm((f) => ({ ...f, orgUnit: id, orgUnitPath: path }))
        } else if (form.orgUnit === id) {
            setForm((f) => ({ ...f, orgUnit: '', orgUnitPath: '' }))
        }
    }

    const validate = () => {
        const miss = []
        if (!form.source) {
            miss.push(i18n.t('Source'))
        }
        if (!form.hazardGroup) {
            miss.push(i18n.t('Hazard group'))
        }
        if (!form.hazard) {
            miss.push(i18n.t('Hazard'))
        }
        if (!form.title) {
            miss.push(i18n.t('Title'))
        }
        if (!form.report) {
            miss.push(i18n.t('What happened? (report as received)'))
        }
        if (!form.orgUnit) {
            miss.push(i18n.t('Location'))
        }
        if (!form.onset && !form.sourceDetection) {
            miss.push(
                `${i18n.t('Date of onset')} / ${i18n.t('Date detected by source')}`
            )
        }
        return miss
    }

    const buildData = () => ({
        ...form,
        method: 'EBS',
        sectors: form.sectors,
        detectedAt: form.sourceDetection
            ? `${form.sourceDetection}T12:00:00.000`
            : utcStamp(),
    })

    const doCreate = async () => {
        setSaving(true)
        setError('')
        try {
            const sig = await createSignal(buildData())
            await refreshSignals()
            toast(
                i18n.t('Signal {{key}} created.', { key: sig.a.key }),
                { success: true }
            )
            // B-03: open the new record; its header links back to Incoming reports.
            navigate(`/signal/${sig.id}`)
        } catch (ex) {
            setError(ex?.message || String(ex))
        } finally {
            setSaving(false)
        }
    }

    const doAttach = async (targetId) => {
        setSaving(true)
        setError('')
        try {
            const data = buildData()
            const full = await loadSignal(targetId)
            await addEvents(
                full,
                // Reporter details and restricted content go to the Restricted details stage.
                sourceEvents(data, {
                    restricted:
                        ['RESTRICTED', 'CONFIDENTIAL'].includes(data.confidentiality) ||
                        isRestricted(full),
                    title: data.title,
                    report: data.report,
                }),
                {
                    sourceCount: (Number(full.a.sourceCount) || 1) + 1,
                },
                'SOURCE_ADDED',
                `${optLabel('source', data.source)}: ${isRestricted(full) || ['RESTRICTED', 'CONFIDENTIAL'].includes(data.confidentiality) ? i18n.t('restricted report') : data.title}`
            )
            await refreshSignals()
            toast(
                i18n.t('Report added to {{key}} as a new source.', {
                    key: full.a.key,
                }),
                { success: true }
            )
            const home = chainHome(full)
            navigate(`${home.to}?created=${targetId}`)
        } catch (ex) {
            setError(ex?.message || String(ex))
        } finally {
            setSaving(false)
            setDups(null)
        }
    }

    const onSubmit = async (e) => {
        e.preventDefault()
        setError('')
        const miss = validate()
        if (miss.length) {
            setError(
                `${i18n.t('Missing information')}: ${[...new Set(miss)].join(', ')}`
            )
            return
        }
        const data = buildData()
        const found = await findDuplicatesAsync({
            hazard: data.hazard,
            orgUnit: data.orgUnit,
            onset: data.onset,
            detectedAt: data.detectedAt,
            title: data.title,
            report: data.report,
            method: 'EBS',
        })
        if (!found.length) {
            await doCreate()
            return
        }
        setDupChoice('new')
        setDups(found)
    }

    const onDupConfirm = async () => {
        if (dupChoice === 'new') {
            setDups(null)
            await doCreate()
            return
        }
        await doAttach(dupChoice)
    }

    const today = new Date().toISOString().slice(0, 10)
    const selectedPaths = form.orgUnitPath ? [form.orgUnitPath] : []

    return (
        <>
            <PageHeader title={i18n.t('New report')} />
            <NoticeBox title={i18n.t('All-hazards intake')}>
                {i18n.t(
                    'Intake covers emerging disease, zoonosis, chemical, and radiological events, plus natural, technological, and societal hazards. Animal health is a source. IHR consultation and notification are recorded on the IHR screen.'
                )}
            </NoticeBox>
            <form className={classes.formCard} onSubmit={onSubmit} noValidate>
                <h2 className={classes.formTitle}>
                    {i18n.t('Report a new signal')}
                </h2>
                <div className={classes.formGrid}>
                    <SingleSelectField
                        required
                        label={i18n.t('Source')}
                        selected={form.source}
                        onChange={set('source')}
                    >
                        {SOURCE_CODES.map((code) => (
                            <SingleSelectOption
                                key={code}
                                value={code}
                                label={optLabel('source', code)}
                            />
                        ))}
                    </SingleSelectField>
                    <SingleSelectField
                        label={i18n.t('Source reliability')}
                        selected={form.reliability}
                        onChange={set('reliability')}
                    >
                        {optionItems('reliability').map(({ value, label }) => (
                            <SingleSelectOption
                                key={value}
                                value={value}
                                label={label}
                            />
                        ))}
                    </SingleSelectField>
                    <SingleSelectField
                        required
                        label={i18n.t('Hazard group')}
                        selected={form.hazardGroup}
                        onChange={set('hazardGroup')}
                    >
                        {optionItems('hazardGroup').map(({ value, label }) => (
                            <SingleSelectOption
                                key={value}
                                value={value}
                                label={label}
                            />
                        ))}
                    </SingleSelectField>
                    <SingleSelectField
                        required
                        label={i18n.t('Hazard')}
                        selected={form.hazard}
                        onChange={set('hazard')}
                    >
                        {hazardOptions.map((code) => (
                            <SingleSelectOption
                                key={code}
                                value={code}
                                label={optLabel('hazard', code)}
                            />
                        ))}
                    </SingleSelectField>
                    <div className={classes.span2}>
                        <InputField
                            required
                            label={i18n.t('Title')}
                            value={form.title}
                            maxLength="200"
                            placeholder={i18n.t(
                                'Short summary, e.g. "5 cases of watery diarrhoea in a village"'
                            )}
                            onChange={set('title')}
                        />
                    </div>
                    <div className={classes.span2}>
                        <TextAreaField
                            required
                            label={i18n.t(
                                'What happened? (report as received)'
                            )}
                            value={form.report}
                            rows={4}
                            onChange={set('report')}
                        />
                    </div>
                    <SingleSelectField
                        clearable
                        label={i18n.t('Signal definition')}
                        selected={form.signalDefinition}
                        onChange={set('signalDefinition')}
                    >
                        {defOptions.map(({ value, label }) => (
                            <SingleSelectOption
                                key={value}
                                value={value}
                                label={label}
                            />
                        ))}
                    </SingleSelectField>
                    <div>
                        <div className={classes.fieldLabel}>
                            {i18n.t('Location')} *
                        </div>
                        {roots.length ? (
                            <div className={classes.ouTree}>
                                <OrganisationUnitTree
                                    roots={roots}
                                    singleSelection
                                    selected={selectedPaths}
                                    onChange={onOuChange}
                                />
                            </div>
                        ) : (
                            <NoticeBox>
                                {i18n.t('Choose a location')}
                            </NoticeBox>
                        )}
                        {form.orgUnit ? (
                            <div className={classes.sub}>
                                {ouName(form.orgUnit)}
                            </div>
                        ) : null}
                    </div>
                    <InputField
                        label={i18n.t('Village, site or place detail')}
                        value={form.place}
                        onChange={set('place')}
                    />
                    <InputField
                        type="date"
                        label={i18n.t('Date of onset')}
                        value={form.onset}
                        max={today}
                        helpText={i18n.t(
                            'Give the onset date or the date the source detected it (at least one).'
                        )}
                        onChange={set('onset')}
                    />
                    <InputField
                        type="date"
                        label={i18n.t('Date detected by source')}
                        value={form.sourceDetection}
                        max={today}
                        onChange={set('sourceDetection')}
                    />
                    <InputField
                        type="number"
                        min="0"
                        label={i18n.t('Cases')}
                        value={form.cases}
                        onChange={set('cases')}
                    />
                    <InputField
                        type="number"
                        min="0"
                        label={i18n.t('Deaths')}
                        value={form.deaths}
                        onChange={set('deaths')}
                    />
                    <InputField
                        type="number"
                        min="0"
                        label={i18n.t('People affected')}
                        value={form.peopleAffected}
                        onChange={set('peopleAffected')}
                    />
                    <InputField
                        type="number"
                        min="0"
                        label={i18n.t('Animals affected')}
                        value={form.animals}
                        onChange={set('animals')}
                    />
                    <InputField
                        type="number"
                        min="0"
                        label={i18n.t('Animal deaths')}
                        value={form.animalDeaths}
                        onChange={set('animalDeaths')}
                    />
                    <div className={classes.span2}>
                        <div className={classes.fieldLabel}>
                            {i18n.t('Sectors involved')}
                        </div>
                        <div className={classes.checks}>
                            {OPTION_CODES.sector.map((code) => (
                                <Checkbox
                                    key={code}
                                    label={optLabel('sector', code)}
                                    checked={form.sectors.includes(code)}
                                    onChange={({ checked }) =>
                                        toggleSector(code, checked)
                                    }
                                />
                            ))}
                        </div>
                    </div>
                    <SingleSelectField
                        clearable
                        label={i18n.t('Lead sector')}
                        selected={form.leadSector}
                        onChange={set('leadSector')}
                    >
                        {optionItems('sector').map(({ value, label }) => (
                            <SingleSelectOption
                                key={value}
                                value={value}
                                label={label}
                            />
                        ))}
                    </SingleSelectField>
                    <SingleSelectField
                        label={i18n.t('Confidentiality level')}
                        helpText={i18n.t(
                            'Restricted and confidential signals: the title, report and reporter details are stored so that only the triage, risk assessment and manager groups can read them.'
                        )}
                        selected={form.confidentiality}
                        onChange={set('confidentiality')}
                    >
                        {optionItems('confidentiality').map(
                            ({ value, label }) => (
                                <SingleSelectOption
                                    key={value}
                                    value={value}
                                    label={label}
                                />
                            )
                        )}
                    </SingleSelectField>
                    <fieldset className={`${classes.span2} ${classes.confidential}`}>
                        <legend>
                            {i18n.t(
                                'Confidential fields (visible to cleared users only)'
                            )}
                        </legend>
                        <div className={classes.formGrid}>
                            <InputField
                                label={i18n.t('Reporter name')}
                                value={form.reporterName}
                                onChange={set('reporterName')}
                            />
                            <InputField
                                type="tel"
                                label={i18n.t('Reporter phone')}
                                value={form.reporterPhone}
                                onChange={set('reporterPhone')}
                            />
                            <InputField
                                label={i18n.t('Reporter organisation')}
                                value={form.reporterOrg}
                                onChange={set('reporterOrg')}
                            />
                        </div>
                    </fieldset>
                </div>
                {error ? (
                    <div className={classes.formError} role="alert">
                        {error}
                    </div>
                ) : null}
                <ButtonStrip end>
                    <Link to="/incoming" className={classes.linkBtn}>
                        <Button secondary type="button">
                            {i18n.t('Cancel')}
                        </Button>
                    </Link>
                    <Button primary type="submit" loading={saving}>
                        {i18n.t('Create signal')}
                    </Button>
                </ButtonStrip>
            </form>

            {dups ? (
                <Modal onClose={() => setDups(null)} large>
                    <ModalTitle>
                        {i18n.t('Possible duplicates found')}
                    </ModalTitle>
                    <ModalContent>
                        <p>
                            {i18n.t(
                                'These open signals look similar (same hazard, area and dates). What do you want to do?'
                            )}
                        </p>
                        <div className={classes.dupList}>
                            <Radio
                                name="dup"
                                value="new"
                                checked={dupChoice === 'new'}
                                label={i18n.t('Create a new signal anyway')}
                                onChange={() => setDupChoice('new')}
                            />
                            {dups.map(({ s, score }) => (
                                <div key={s.id} className={classes.dupOpt}>
                                    <Radio
                                        name="dup"
                                        value={s.id}
                                        checked={dupChoice === s.id}
                                        onChange={() => setDupChoice(s.id)}
                                        label={
                                            <span>
                                                <strong>
                                                    {i18n.t(
                                                        'Add as source report to {{key}}',
                                                        { key: s.a.key }
                                                    )}
                                                </strong>{' '}
                                                <StageTag stage={s.a.stage} />
                                                <div className={classes.sub}>
                                                    {optLabel(
                                                        'hazard',
                                                        s.a.hazard
                                                    )}{' '}
                                                    · {ouName(s.orgUnit)} ·{' '}
                                                    {fmtDate(
                                                        s.a.onset ||
                                                            s.enrolledAt
                                                    )}{' '}
                                                    · {Math.round(score * 100)}%
                                                </div>
                                                <div className={classes.sub}>
                                                    {s.a.title}
                                                    <TestDataMark record={s} />
                                                </div>
                                            </span>
                                        }
                                    />
                                </div>
                            ))}
                        </div>
                    </ModalContent>
                    <ModalActions>
                        <ButtonStrip end>
                            <Button
                                secondary
                                onClick={() => setDups(null)}
                            >
                                {i18n.t('Cancel')}
                            </Button>
                            <Button
                                primary
                                loading={saving}
                                onClick={onDupConfirm}
                            >
                                {i18n.t('Save')}
                            </Button>
                        </ButtonStrip>
                    </ModalActions>
                </Modal>
            ) : null}
        </>
    )
}
