import i18n from '@dhis2/d2-i18n'
import {
    Button,
    Checkbox,
    InputField,
    SingleSelectField,
    SingleSelectOption,
    MultiSelectField,
    MultiSelectOption,
} from '@dhis2/ui'
import { optionItems, selectOptions } from '../../app/shared.jsx'
import classes from '../../App.module.css'
import { IDS } from '../../domain/ids.js'
import { userGroups as UG_NAMES } from '../../domain/ugnames.js'

export function RulesTab({ draft, mark, update }) {
    const list = draft.rules || []
    const trig = [
        { value: 'CREATED', label: i18n.t('Created') },
        { value: 'STAGE', label: i18n.t('Stage change') },
        { value: 'DECISION', label: i18n.t('Decision') },
        { value: 'HIGH_RISK', label: i18n.t('High risk') },
        { value: 'OVERDUE', label: i18n.t('Overdue') },
    ]
    return (
        <div className={classes.stack}>
            <div className={classes.section}>
                <Button
                    small
                    onClick={() =>
                        update((d) => {
                            d.rules.push({
                                id: `r_${Date.now().toString(36)}`,
                                enabled: true,
                                trigger: 'CREATED',
                                templateId: d.templates?.[0]?.id || '',
                                userGroups: [],
                                users: [],
                                contacts: [],
                                emails: '',
                                includeOwner: false,
                                inbox: true,
                                hazardGroups: [],
                                minRisk: '',
                            })
                        })
                    }
                >
                    + {i18n.t('Add notification rule')}
                </Button>
            </div>
            {list.map((r, i) => (
                <div key={r.id} className={`${classes.section} ${classes.formGrid}`}>
                    <Checkbox
                        checked={!!r.enabled}
                        label={i18n.t('Enabled')}
                        onChange={({ checked }) =>
                            mark(`rules.${i}.enabled`, checked)
                        }
                    />
                    <SingleSelectField
                        label={i18n.t('Trigger')}
                        selected={r.trigger || 'CREATED'}
                        onChange={({ selected }) =>
                            mark(`rules.${i}.trigger`, selected)
                        }
                        dense
                    >
                        {selectOptions(trig)}
                    </SingleSelectField>
                    <SingleSelectField
                        label={i18n.t('Stage')}
                        selected={r.stage || ''}
                        clearable
                        onChange={({ selected }) =>
                            mark(`rules.${i}.stage`, selected || '')
                        }
                        dense
                    >
                        {selectOptions(optionItems('stage'))}
                    </SingleSelectField>
                    <SingleSelectField
                        label={i18n.t('Template')}
                        selected={r.templateId || ''}
                        onChange={({ selected }) =>
                            mark(`rules.${i}.templateId`, selected)
                        }
                        dense
                    >
                        {(draft.templates || []).map((t) => (
                            <SingleSelectOption
                                key={t.id}
                                value={t.id}
                                label={`${t.name} (${t.lang})`}
                            />
                        ))}
                    </SingleSelectField>
                    <MultiSelectField
                        label={i18n.t('User groups')}
                        selected={r.userGroups || []}
                        onChange={({ selected }) =>
                            mark(`rules.${i}.userGroups`, selected)
                        }
                        dense
                    >
                        {Object.keys(IDS.userGroups).map((k) => (
                            <MultiSelectOption
                                key={k}
                                value={k}
                                label={UG_NAMES[k] || k}
                            />
                        ))}
                    </MultiSelectField>
                    <InputField
                        label={i18n.t('Extra emails')}
                        value={r.emails || ''}
                        onChange={({ value }) =>
                            mark(`rules.${i}.emails`, value)
                        }
                        dense
                    />
                    <Checkbox
                        checked={!!r.includeOwner}
                        label={i18n.t('Include owner')}
                        onChange={({ checked }) =>
                            mark(`rules.${i}.includeOwner`, checked)
                        }
                    />
                    <Checkbox
                        checked={!!r.inbox}
                        label={i18n.t('Also DHIS2 inbox')}
                        onChange={({ checked }) =>
                            mark(`rules.${i}.inbox`, checked)
                        }
                    />
                    <div className={classes.span2}>
                        <Button
                            small
                            destructive
                            secondary
                            onClick={() =>
                                update((d) => {
                                    d.rules.splice(i, 1)
                                })
                            }
                        >
                            {i18n.t('Remove')}
                        </Button>
                    </div>
                </div>
            ))}
        </div>
    )
}
