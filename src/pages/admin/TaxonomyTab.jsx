import i18n from '@dhis2/d2-i18n'
import {
    Button,
    InputField,
    SingleSelectField,
    SingleSelectOption,
    TextAreaField,
} from '@dhis2/ui'
import { useEffect } from 'react'
import classes from '../../App.module.css'
import { DEFAULT_TAXONOMY } from '../../domain/s717.js'

export function TaxonomyTab({ draft, mark, update, S }) {
    useEffect(() => {
        if (!draft.taxonomy?.length) {
            update((d) => {
                d.taxonomy = JSON.parse(JSON.stringify(DEFAULT_TAXONOMY))
                if (!d.related) {
                    d.related = { days: 7, level: d.dup?.level || 2 }
                }
            })
        }
    }, [])
    const list = draft.taxonomy || []
    const levels = [...new Set([...S.ous.values()].map((o) => o.level))].sort()
    return (
        <div className={classes.stack}>
            <div className={`${classes.section} ${classes.formGrid}`}>
                <InputField
                    type="number"
                    label={i18n.t('Related signals window (days)')}
                    value={String(draft.related?.days ?? 7)}
                    onChange={({ value }) =>
                        mark('related.days', Number(value) || 7)
                    }
                    dense
                />
                <SingleSelectField
                    label={i18n.t('Related area level')}
                    selected={String(draft.related?.level ?? 2)}
                    onChange={({ selected }) =>
                        mark('related.level', Number(selected) || 2)
                    }
                    dense
                >
                    {levels.map((l) => (
                        <SingleSelectOption
                            key={l}
                            value={String(l)}
                            label={`L${l}`}
                        />
                    ))}
                </SingleSelectField>
            </div>
            <div className={classes.section}>
                <h2 className={classes.sectionTitle}>
                    {i18n.t('Bottleneck / enabler taxonomy')}
                </h2>
                <p className={classes.muted}>
                    {i18n.t(
                        'Annex A categories plus optional national additions.'
                    )}
                </p>
                <Button
                    small
                    onClick={() =>
                        update((d) => {
                            if (!d.taxonomy) {d.taxonomy = []}
                            d.taxonomy.push({
                                code: `NAT_${Date.now().toString(36).toUpperCase()}`,
                                theme: 'NATIONAL',
                                themeEn: 'National category',
                                themeFr: 'Catégorie nationale',
                                bottleneck: '',
                                enabler: '',
                                mapsTo: '',
                            })
                        })
                    }
                >
                    + {i18n.t('Add national category')}
                </Button>
                <div className={classes.tableWrap} style={{ marginTop: 12 }}>
                    <table className={classes.dataTable}>
                        <thead>
                            <tr>
                                <th>{i18n.t('Code')}</th>
                                <th>{i18n.t('Theme')}</th>
                                <th>{i18n.t('Bottleneck')}</th>
                                <th>{i18n.t('Enabler')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {list.slice(0, 80).map((x, i) => (
                                <tr key={x.code}>
                                    <td>
                                        <code>{x.code}</code>
                                    </td>
                                    <td>{x.themeEn || x.theme}</td>
                                    <td>
                                        <TextAreaField
                                            value={x.bottleneck || ''}
                                            rows={2}
                                            onChange={({ value }) =>
                                                mark(
                                                    `taxonomy.${i}.bottleneck`,
                                                    value
                                                )
                                            }
                                            dense
                                        />
                                    </td>
                                    <td>
                                        <TextAreaField
                                            value={x.enabler || ''}
                                            rows={2}
                                            onChange={({ value }) =>
                                                mark(
                                                    `taxonomy.${i}.enabler`,
                                                    value
                                                )
                                            }
                                            dense
                                        />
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
