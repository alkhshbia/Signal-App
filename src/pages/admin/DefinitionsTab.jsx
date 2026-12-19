import i18n from '@dhis2/d2-i18n'
import { Button, SingleSelectField, TextAreaField } from '@dhis2/ui'
import { optionItems, selectOptions } from '../../app/shared.jsx'
import classes from '../../App.module.css'

export function DefinitionsTab({ draft, update, mark }) {
    const list = draft.definitions || []
    return (
        <div className={classes.section}>
            <Button
                small
                onClick={() =>
                    update((d) => {
                        d.definitions.push({
                            code: `DEF_${Date.now().toString(36).toUpperCase()}`,
                            sector: 'HUMAN',
                            en: '',
                            fr: '',
                        })
                    })
                }
            >
                + {i18n.t('Add')}
            </Button>
            <div className={classes.tableWrap} style={{ marginTop: 12 }}>
                <table className={classes.dataTable}>
                    <thead>
                        <tr>
                            <th>{i18n.t('Code')}</th>
                            <th>{i18n.t('Sector')}</th>
                            <th>English</th>
                            <th>Français</th>
                            <th />
                        </tr>
                    </thead>
                    <tbody>
                        {list.map((d, i) => (
                            <tr key={d.code + i}>
                                <td>
                                    <code>{d.code}</code>
                                </td>
                                <td>
                                    <SingleSelectField
                                        selected={d.sector || 'HUMAN'}
                                        onChange={({ selected }) =>
                                            mark(
                                                `definitions.${i}.sector`,
                                                selected
                                            )
                                        }
                                        dense
                                    >
                                        {selectOptions(optionItems('sector'))}
                                    </SingleSelectField>
                                </td>
                                <td>
                                    <TextAreaField
                                        value={d.en || ''}
                                        onChange={({ value }) =>
                                            mark(`definitions.${i}.en`, value)
                                        }
                                        rows={2}
                                        dense
                                    />
                                </td>
                                <td>
                                    <TextAreaField
                                        value={d.fr || ''}
                                        onChange={({ value }) =>
                                            mark(`definitions.${i}.fr`, value)
                                        }
                                        rows={2}
                                        dense
                                    />
                                </td>
                                <td>
                                    <Button
                                        small
                                        destructive
                                        secondary
                                        onClick={() =>
                                            update((d2) => {
                                                d2.definitions.splice(i, 1)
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
    )
}
