import i18n from '@dhis2/d2-i18n'
import { Button, InputField, SingleSelectField, TextAreaField } from '@dhis2/ui'
import { SUPPORTED_LANGS as LANGS } from 'dhis2-i18n-kit'
import { selectOptions } from '../../app/shared.jsx'
import classes from '../../App.module.css'
import { PLACEHOLDERS } from '../../domain/config.js'

export function TemplatesTab({ draft, mark, update }) {
    const list = draft.templates || []
    return (
        <div className={classes.stack}>
            <div className={classes.section}>
                <p>
                    {i18n.t('Placeholders')}:{' '}
                    {PLACEHOLDERS.map((p) => (
                        <code key={p} style={{ marginInlineEnd: 6 }}>
                            {p}
                        </code>
                    ))}
                </p>
                <Button
                    small
                    onClick={() =>
                        update((d) => {
                            d.templates.push({
                                id: `tpl_${Date.now().toString(36)}`,
                                name: 'New template',
                                lang: d.defaultLang || 'en',
                                subject: '[Signal {{key}}] ',
                                body: '{{title}}\n\n{{link}}',
                            })
                        })
                    }
                >
                    + {i18n.t('Add template')}
                </Button>
            </div>
            {list.map((tp, i) => (
                <div key={tp.id} className={`${classes.section} ${classes.formGrid}`}>
                    <InputField
                        label={i18n.t('Name')}
                        value={tp.name || ''}
                        onChange={({ value }) =>
                            mark(`templates.${i}.name`, value)
                        }
                        dense
                    />
                    <SingleSelectField
                        label={i18n.t('Language')}
                        selected={tp.lang || 'en'}
                        onChange={({ selected }) =>
                            mark(`templates.${i}.lang`, selected)
                        }
                        dense
                    >
                        {selectOptions(LANGS)}
                    </SingleSelectField>
                    <div className={classes.span2}>
                        <InputField
                            label={i18n.t('Subject')}
                            value={tp.subject || ''}
                            onChange={({ value }) =>
                                mark(`templates.${i}.subject`, value)
                            }
                            dense
                        />
                    </div>
                    <div className={classes.span2}>
                        <TextAreaField
                            label={i18n.t('Body')}
                            value={tp.body || ''}
                            rows={6}
                            onChange={({ value }) =>
                                mark(`templates.${i}.body`, value)
                            }
                        />
                    </div>
                    <div className={classes.span2}>
                        <code className={classes.muted}>{tp.id}</code>{' '}
                        <Button
                            small
                            destructive
                            secondary
                            onClick={() => {
                                if (
                                    (draft.rules || []).some(
                                        (r) => r.templateId === tp.id
                                    )
                                ) {
                                    return
                                }
                                update((d) => {
                                    d.templates.splice(i, 1)
                                })
                            }}
                        >
                            {i18n.t('Remove')}
                        </Button>
                    </div>
                </div>
            ))}
        </div>
    )
}
