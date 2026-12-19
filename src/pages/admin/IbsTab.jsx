import i18n from '@dhis2/d2-i18n'
import {
    Button,
    Checkbox,
    InputField,
    SingleSelectField,
    SingleSelectOption,
} from '@dhis2/ui'
import { useEffect, useState } from 'react'
import { optionItems, selectOptions } from '../../app/shared.jsx'
import classes from '../../App.module.css'
import { findById } from '../../domain/api.js'
import { seedRules } from '../../domain/ibs.js'
import { fmtDateTime } from '../../domain/time.js'
import { IbsScanControls } from './IbsScanControls.jsx'

export function IbsTab({
    draft,
    mark,
    update,
    dirty,
    me,
    toast,
    setDraft,
    setDirty,
    reloadConfig,
    refreshSignals,
}) {
    const rules = draft.ibsRules || []
    const [des, setDes] = useState([])

    useEffect(() => {
        let cancelled = false
        ;(async () => {
            if (!draft.ibsDataSet) {
                setDes([])
                return
            }
            // Filter probe — missing/wrong UID must not 404 in the console.
            const ds = await findById('dataSets', draft.ibsDataSet, {
                fields: 'id,dataSetElements[dataElement[id,displayName]]',
            })
            if (cancelled) {
                return
            }
            setDes(
                (ds?.dataSetElements || [])
                    .map((x) => x.dataElement)
                    .sort((a, b) =>
                        a.displayName.localeCompare(b.displayName)
                    )
            )
        })().catch(() => {
            if (!cancelled) {
                setDes([])
            }
        })
        return () => {
            cancelled = true
        }
    }, [draft.ibsDataSet])

    return (
        <div className={classes.stack}>
            <div className={classes.section}>
                <p>
                    {i18n.t(
                        'Indicator-based signal rules run against weekly aggregate data. Save configuration before running a live scan.'
                    )}
                </p>
                {draft.lastScan ? (
                    <p className={classes.muted}>
                        {i18n.t('Last scan')}:{' '}
                        {fmtDateTime(draft.lastScan.at)} ·{' '}
                        {JSON.stringify(draft.lastScan.result)}
                    </p>
                ) : null}
                <div className={classes.row}>
                    <Button
                        small
                        onClick={() =>
                            update((d) => {
                                d.ibsRules.push({
                                    id: `ibs_${Date.now().toString(36)}`,
                                    name: '',
                                    dataElement: '',
                                    hazard: 'BIO_OTHER',
                                    type: 'ABSOLUTE',
                                    value: 1,
                                    min: 1,
                                    weeks: 8,
                                    level: 4,
                                    enabled: true,
                                })
                            })
                        }
                    >
                        + {i18n.t('Add rule')}
                    </Button>
                    <Button
                        small
                        onClick={async () => {
                            const seeded = await seedRules(draft.ibsDataSet)
                            if (!seeded.length) {
                                // Never replace the rules with an empty list (no data set, or none of its elements match).
                                toast(
                                    i18n.t('No default rules could be created. Check the aggregate data set above.'),
                                    { warning: true }
                                )
                                return
                            }
                            update((d) => {
                                d.ibsRules = seeded
                            })
                        }}
                    >
                        {i18n.t('Seed defaults')}
                    </Button>
                </div>
                <IbsScanControls
                    disabled={dirty}
                    me={me}
                    toast={toast}
                    onDone={async (c) => {
                        await reloadConfig?.()
                        setDraft(JSON.parse(JSON.stringify(c)))
                        setDirty(false)
                        await refreshSignals?.()
                    }}
                />
            </div>
            <div className={classes.section}>
                <div className={classes.tableWrap}>
                    <table className={classes.dataTable}>
                        <thead>
                            <tr>
                                <th>{i18n.t('On')}</th>
                                <th>{i18n.t('Name')}</th>
                                <th>{i18n.t('Data element')}</th>
                                <th>{i18n.t('Hazard')}</th>
                                <th>{i18n.t('Type')}</th>
                                <th>{i18n.t('Value')}</th>
                                <th />
                            </tr>
                        </thead>
                        <tbody>
                            {rules.map((r, i) => (
                                <tr key={r.id || i}>
                                    <td>
                                        <Checkbox
                                            checked={r.enabled !== false}
                                            onChange={({ checked }) =>
                                                mark(
                                                    `ibsRules.${i}.enabled`,
                                                    checked
                                                )
                                            }
                                        />
                                    </td>
                                    <td>
                                        <InputField
                                            value={r.name || ''}
                                            onChange={({ value }) =>
                                                mark(
                                                    `ibsRules.${i}.name`,
                                                    value
                                                )
                                            }
                                            dense
                                        />
                                    </td>
                                    <td>
                                        <SingleSelectField
                                            selected={r.dataElement || ''}
                                            filterable
                                            onChange={({ selected }) =>
                                                mark(
                                                    `ibsRules.${i}.dataElement`,
                                                    selected
                                                )
                                            }
                                            dense
                                        >
                                            {des.map((d) => (
                                                <SingleSelectOption
                                                    key={d.id}
                                                    value={d.id}
                                                    label={d.displayName}
                                                />
                                            ))}
                                        </SingleSelectField>
                                    </td>
                                    <td>
                                        <SingleSelectField
                                            selected={r.hazard || 'BIO_OTHER'}
                                            onChange={({ selected }) =>
                                                mark(
                                                    `ibsRules.${i}.hazard`,
                                                    selected
                                                )
                                            }
                                            dense
                                        >
                                            {selectOptions(optionItems('hazard'))}
                                        </SingleSelectField>
                                    </td>
                                    <td>
                                        <SingleSelectField
                                            selected={r.type || 'ABSOLUTE'}
                                            onChange={({ selected }) =>
                                                mark(
                                                    `ibsRules.${i}.type`,
                                                    selected
                                                )
                                            }
                                            dense
                                        >
                                            <SingleSelectOption
                                                value="ABSOLUTE"
                                                label={i18n.t('Absolute')}
                                            />
                                            <SingleSelectOption
                                                value="MEAN_SD"
                                                label={i18n.t('Mean + SD')}
                                            />
                                            <SingleSelectOption
                                                value="PCT"
                                                label={i18n.t('% increase')}
                                            />
                                        </SingleSelectField>
                                    </td>
                                    <td>
                                        <InputField
                                            type="number"
                                            value={String(r.value ?? 1)}
                                            onChange={({ value }) =>
                                                mark(
                                                    `ibsRules.${i}.value`,
                                                    Number(value)
                                                )
                                            }
                                            dense
                                        />
                                    </td>
                                    <td>
                                        <Button
                                            small
                                            destructive
                                            secondary
                                            onClick={() =>
                                                update((d) => {
                                                    d.ibsRules.splice(i, 1)
                                                })
                                            }
                                        >
                                            {i18n.t('Remove')}
                                        </Button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    )
}
