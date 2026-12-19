import i18n from '@dhis2/d2-i18n'
import {
    Button,
    DataTable,
    DataTableBody,
    DataTableCell,
    DataTableColumnHeader,
    DataTableHead,
    DataTableRow,
    InputField,
    NoticeBox,
    SingleSelectField,
    SingleSelectOption,
} from '@dhis2/ui'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { StageTag } from '../../../app/shared.jsx'
import { cfg } from '../../../domain/config.js'
import { IDS } from '../../../domain/ids.js'
import { optLabel } from '../../../domain/options.js'
import {
    S,
    can,
    findRelated,
    findRelatedAsync,
    isOpen,
    lookupSignalByKey,
    lookupSignalsById,
    ouName,
} from '../../../domain/store.js'
import { fmtDate } from '../../../domain/time.js'
import { linkSignals } from '../../../domain/workflow.js'
import { Section } from '../Kv.jsx'
import classes from '../SignalPage.module.css'

export function RelatedTab({ sig, onRefresh, toast, onOpenLink }) {
    const [linkKey, setLinkKey] = useState('')
    const [linkType, setLinkType] = useState('relatedTo')
    const [busy, setBusy] = useState(false)

    const rels = sig.relationships || []
    // G-13: linked and related signals are read from the server when the full set is not loaded.
    const [linked, setLinked] = useState(new Map())
    const [related, setRelated] = useState(null)
    const days = (cfg().related || {}).days || 7
    const linkedKey = rels
        .map((r) => r.from.trackedEntity.trackedEntity + r.to.trackedEntity.trackedEntity)
        .join()
    useEffect(() => {
        let off = false
        const ids = rels.map((r) =>
            r.from.trackedEntity.trackedEntity === sig.id
                ? r.to.trackedEntity.trackedEntity
                : r.from.trackedEntity.trackedEntity
        )
        lookupSignalsById(ids)
            .then((m) => {
                if (!off) {setLinked(m)}
            })
            .catch((e) => console.warn('linked signals', e))
        findRelatedAsync(sig, days)
            .then((r) => {
                if (!off) {setRelated(r)}
            })
            .catch((e) => console.warn('related signals', e))
        return () => {
            off = true
        }
    }, [sig.id, linkedKey, days])
    const linkedIds = new Set()
    const rows = rels.map((r) => {
        const other =
            r.from.trackedEntity.trackedEntity === sig.id
                ? r.to.trackedEntity.trackedEntity
                : r.from.trackedEntity.trackedEntity
        linkedIds.add(other)
        const os = S.signals.find((s) => s.id === other) || linked.get(other)
        const type =
            r.relationshipType === IDS.relationshipTypes.duplicateOf
                ? r.from.trackedEntity.trackedEntity === sig.id
                    ? i18n.t('Duplicate of')
                    : i18n.t('Possible duplicate')
                : i18n.t('Related to')
        return { other, os, type }
    })

    const sugg = (related || findRelated(sig, days)).filter((x) => !linkedIds.has(x.s.id))

    const doLink = async (otherKey, type) => {
        const other = await lookupSignalByKey(otherKey)
        if (!other || other.id === sig.id) {
            toast(`${i18n.t('Signal key to link')}: ?`, { critical: true })
            return
        }
        if (linkedIds.has(other.id)) {
            toast(i18n.t('Already linked.'), { warning: true })
            return
        }
        setBusy(true)
        try {
            await linkSignals(sig, other, type || 'relatedTo')
            toast(i18n.t('Saved.'), { success: true })
            onRefresh()
        } catch (e) {
            toast(e.message || String(e), { critical: true })
        } finally {
            setBusy(false)
        }
    }

    return (
        <div>
            <Section
                title={`${i18n.t('Related')} (${rows.length})`}
                actions={
                    <Button small secondary onClick={onOpenLink}>
                        {i18n.t('Link related signal')}
                    </Button>
                }
            >
                {rows.length ? (
                    <div className={classes.tableWrap}>
                        <DataTable>
                            <DataTableHead>
                                <DataTableRow>
                                    {[
                                        i18n.t('Link type'),
                                        i18n.t('Signal'),
                                        i18n.t('Stage'),
                                        i18n.t('Hazard'),
                                        i18n.t('Location'),
                                        i18n.t('Detected'),
                                    ].map((h) => (
                                        <DataTableColumnHeader key={h}>
                                            {h}
                                        </DataTableColumnHeader>
                                    ))}
                                </DataTableRow>
                            </DataTableHead>
                            <DataTableBody>
                                {rows.map(({ other, os, type }) => (
                                    <DataTableRow key={other}>
                                        <DataTableCell>{type}</DataTableCell>
                                        <DataTableCell>
                                            <Link
                                                to={`/signal/${other}`}
                                                className={classes.link}
                                            >
                                                {os ? os.a.key : other}
                                            </Link>
                                        </DataTableCell>
                                        <DataTableCell>
                                            {os ? (
                                                <StageTag stage={os.a.stage} />
                                            ) : null}
                                        </DataTableCell>
                                        <DataTableCell>
                                            {os
                                                ? optLabel(
                                                      'hazard',
                                                      os.a.hazard
                                                  )
                                                : ''}
                                        </DataTableCell>
                                        <DataTableCell>
                                            {os ? ouName(os.orgUnit) : ''}
                                        </DataTableCell>
                                        <DataTableCell>
                                            {os
                                                ? fmtDate(
                                                      os.a.detectedAt ||
                                                          os.enrolledAt
                                                  )
                                                : ''}
                                        </DataTableCell>
                                    </DataTableRow>
                                ))}
                            </DataTableBody>
                        </DataTable>
                    </div>
                ) : (
                    <p className={classes.muted}>
                        {i18n.t('Related signals')}
                    </p>
                )}

                {can('triage') ? (
                    <div className={classes.row} style={{ marginTop: 12 }}>
                        <InputField
                            dense
                            label={i18n.t('Signal key to link')}
                            value={linkKey}
                            placeholder="SIG-…"
                            onChange={({ value }) => setLinkKey(value)}
                        />
                        <SingleSelectField
                            dense
                            label={i18n.t('Link type')}
                            selected={linkType}
                            onChange={({ selected }) => setLinkType(selected)}
                        >
                            <SingleSelectOption
                                value="relatedTo"
                                label={i18n.t('Related to')}
                            />
                            <SingleSelectOption
                                value="duplicateOf"
                                label={i18n.t('Duplicate of')}
                            />
                        </SingleSelectField>
                        <Button
                            primary
                            small
                            disabled={busy}
                            onClick={() => doLink(linkKey, linkType)}
                        >
                            {i18n.t('Link')}
                        </Button>
                    </div>
                ) : null}
            </Section>

            <Section
                title={i18n.t(
                    'Automatically found: same hazard or hazard group, same area, detected within {{d}} days of this signal, any stage. Link them or mark as duplicate.',
                    { d: days }
                )}
            >
                {sugg.length ? (
                    <div className={classes.tableWrap}>
                        <DataTable>
                            <DataTableHead>
                                <DataTableRow>
                                    {[
                                        i18n.t('Signal'),
                                        i18n.t('Stage'),
                                        i18n.t('Hazard'),
                                        i18n.t('Location'),
                                        i18n.t('Detected'),
                                        i18n.t('Matched'),
                                        '',
                                    ].map((h) => (
                                        <DataTableColumnHeader key={h || 'x'}>
                                            {h}
                                        </DataTableColumnHeader>
                                    ))}
                                </DataTableRow>
                            </DataTableHead>
                            <DataTableBody>
                                {sugg.map(({ s, why, gap }) => (
                                    <DataTableRow key={s.id}>
                                        <DataTableCell>
                                            <Link
                                                to={`/signal/${s.id}`}
                                                className={classes.link}
                                            >
                                                {s.a.key}
                                            </Link>
                                            <div className={classes.sub}>
                                                {s.a.title || ''}
                                            </div>
                                        </DataTableCell>
                                        <DataTableCell>
                                            <StageTag stage={s.a.stage} />
                                        </DataTableCell>
                                        <DataTableCell>
                                            {optLabel('hazard', s.a.hazard)}
                                        </DataTableCell>
                                        <DataTableCell>
                                            {ouName(s.orgUnit)}
                                        </DataTableCell>
                                        <DataTableCell>
                                            {fmtDate(
                                                s.a.detectedAt || s.enrolledAt
                                            )}
                                            <div className={classes.sub}>
                                                {gap === 0
                                                    ? i18n.t('same day')
                                                    : i18n.t(
                                                          '{{n}} day(s) apart',
                                                          { n: gap }
                                                      )}
                                            </div>
                                        </DataTableCell>
                                        <DataTableCell>
                                            {why
                                                .map((w) =>
                                                    w === 'matchHazard'
                                                        ? i18n.t('same hazard')
                                                        : w ===
                                                            'matchHazardGroup'
                                                          ? i18n.t(
                                                                'same hazard group'
                                                            )
                                                          : w ===
                                                              'matchLocation'
                                                            ? i18n.t(
                                                                  'same location'
                                                              )
                                                            : i18n.t(
                                                                  'same area'
                                                              )
                                                )
                                                .join(' · ')}
                                        </DataTableCell>
                                        <DataTableCell>
                                            {can('triage') ? (
                                                <div className={classes.row}>
                                                    <Button
                                                        small
                                                        onClick={() =>
                                                            doLink(
                                                                s.a.key,
                                                                'relatedTo'
                                                            )
                                                        }
                                                    >
                                                        {i18n.t('Related to')}
                                                    </Button>
                                                    {isOpen(sig) ? (
                                                        <Button
                                                            small
                                                            onClick={() =>
                                                                doLink(
                                                                    s.a.key,
                                                                    'duplicateOf'
                                                                )
                                                            }
                                                        >
                                                            {i18n.t(
                                                                'Duplicate of'
                                                            )}
                                                        </Button>
                                                    ) : null}
                                                </div>
                                            ) : null}
                                        </DataTableCell>
                                    </DataTableRow>
                                ))}
                            </DataTableBody>
                        </DataTable>
                    </div>
                ) : (
                    <NoticeBox>—</NoticeBox>
                )}
            </Section>
        </div>
    )
}
