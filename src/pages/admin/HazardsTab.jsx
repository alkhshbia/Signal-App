import i18n from '@dhis2/d2-i18n'
import {
    Checkbox,
    SingleSelectField,
    MultiSelectField,
    MultiSelectOption,
} from '@dhis2/ui'
import { optionItems, selectOptions } from '../../app/shared.jsx'
import classes from '../../App.module.css'
import { hazardGroupOf } from '../../domain/config.js'
import { OPTION_CODES } from '../../domain/ids.js'
import { optLabel } from '../../domain/options.js'

export function HazardsTab({ draft, mark, update }) {
    return (
        <div className={classes.stack}>
            <div className={classes.section}>
                <h2 className={classes.sectionTitle}>
                    {i18n.t('Default lead sector')}
                </h2>
                <div className={classes.formGrid}>
                    {OPTION_CODES.hazardGroup.map((g) => (
                        <SingleSelectField
                            key={g}
                            label={optLabel('hazardGroup', g)}
                            selected={draft.leadSector?.[g] || ''}
                            onChange={({ selected }) =>
                                mark(`leadSector.${g}`, selected)
                            }
                            dense
                        >
                            {selectOptions(optionItems('sector'))}
                        </SingleSelectField>
                    ))}
                </div>
            </div>
            <div className={classes.section}>
                <h2 className={classes.sectionTitle}>{i18n.t('Hazards')}</h2>
                <div className={classes.tableWrap}>
                    <table className={classes.dataTable}>
                        <thead>
                            <tr>
                                <th>{i18n.t('Enabled')}</th>
                                <th>{i18n.t('Code')}</th>
                                <th>{i18n.t('Group')}</th>
                                <th>{i18n.t('Label')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {OPTION_CODES.hazard.map((code) => (
                                <tr key={code}>
                                    <td>
                                        <Checkbox
                                            checked={
                                                (draft.hazards?.[code] || {})
                                                    .enabled !== false
                                            }
                                            onChange={({ checked }) =>
                                                update((d) => {
                                                    d.hazards[code] = {
                                                        enabled: checked,
                                                    }
                                                })
                                            }
                                        />
                                    </td>
                                    <td>
                                        <code>{code}</code>
                                    </td>
                                    <td>
                                        {optLabel(
                                            'hazardGroup',
                                            hazardGroupOf(code)
                                        )}
                                    </td>
                                    <td>{optLabel('hazard', code)}</td>
                                </tr>
                            ))}
                            {(draft.customHazards || []).map((x, i) => (
                                <tr key={x.code}>
                                    <td>
                                        <Checkbox
                                            checked={x.enabled !== false}
                                            onChange={({ checked }) =>
                                                mark(
                                                    `customHazards.${i}.enabled`,
                                                    checked
                                                )
                                            }
                                        />
                                    </td>
                                    <td>
                                        <code>{x.code}</code>
                                    </td>
                                    <td>
                                        {optLabel(
                                            'hazardGroup',
                                            hazardGroupOf(x.code)
                                        )}
                                    </td>
                                    <td>
                                        {x.en} / {x.fr || ''} / {x.ar || ''}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
            <div className={classes.section}>
                <h2 className={classes.sectionTitle}>
                    {i18n.t('High-threat hazards (QIRA before verification)')}
                </h2>
                <MultiSelectField
                    selected={draft.risk?.highThreat || []}
                    onChange={({ selected }) =>
                        mark('risk.highThreat', selected)
                    }
                    dense
                >
                    {OPTION_CODES.hazard.map((c) => (
                        <MultiSelectOption
                            key={c}
                            value={c}
                            label={optLabel('hazard', c)}
                        />
                    ))}
                </MultiSelectField>
            </div>
        </div>
    )
}
