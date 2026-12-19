import i18n from '@dhis2/d2-i18n'
import { Button, InputField, SingleSelectField } from '@dhis2/ui'
import { parseCsv, downloadCsv } from 'dhis2-report'
import { optionItems, selectOptions } from '../../app/shared.jsx'
import classes from '../../App.module.css'
import { newUid } from '../../domain/api.js'

export function ContactsTab({ draft, update, mark, toast }) {
    const list = draft.contacts || []
    const COLS = [
        'name',
        'email',
        'phone',
        'organisation',
        'sector',
        'level',
        'role',
        'language',
    ]
    return (
        <div className={classes.section}>
            <div className={classes.row}>
                <Button
                    small
                    onClick={() =>
                        update((d) => {
                            d.contacts.push({
                                id: newUid(),
                                name: '',
                                email: '',
                                organisation: '',
                                sector: '',
                            })
                        })
                    }
                >
                    + {i18n.t('Add contact')}
                </Button>
                <Button
                    small
                    secondary
                    onClick={() =>
                        downloadCsv('signal-contacts', [
                            COLS,
                            ...list.map((c) => COLS.map((k) => c[k] || '')),
                        ])
                    }
                    disabled={!list.length}
                >
                    {i18n.t('Export CSV')}
                </Button>
                <input
                    type="file"
                    accept=".csv,text/csv"
                    id="contacts-csv"
                    style={{ display: 'none' }}
                    onChange={async (e) => {
                        const f = e.target.files?.[0]
                        if (!f) {return}
                        const text = await f.text()
                        const rows = parseCsv(text, { autoDelimiter: true })
                        if (rows.length < 2) {
                            toast(i18n.t('CSV empty'), { warning: true })
                            return
                        }
                        const head = rows[0].map((x) =>
                            x.trim().toLowerCase()
                        )
                        const idx = Object.fromEntries(
                            COLS.map((k) => [k, head.indexOf(k)])
                        )
                        if (idx.email < 0 || idx.name < 0) {
                            toast(
                                i18n.t('CSV needs name and email columns'),
                                { critical: true }
                            )
                            return
                        }
                        update((d) => {
                            for (const r of rows.slice(1)) {
                                const rec = Object.fromEntries(
                                    COLS.map((k) => [
                                        k,
                                        idx[k] > -1
                                            ? (r[idx[k]] || '').trim()
                                            : '',
                                    ])
                                )
                                if (!rec.email) {continue}
                                const ex = d.contacts.find(
                                    (c) =>
                                        (c.email || '').toLowerCase() ===
                                        rec.email.toLowerCase()
                                )
                                if (ex) {Object.assign(ex, rec)}
                                else
                                    {d.contacts.push({
                                        id: newUid(),
                                        ...rec,
                                    })}
                            }
                        })
                        e.target.value = ''
                        toast(i18n.t('CSV imported'), { success: true })
                    }}
                />
                <Button
                    small
                    secondary
                    onClick={() =>
                        document.getElementById('contacts-csv')?.click()
                    }
                >
                    {i18n.t('Import CSV')}
                </Button>
            </div>
            <div className={classes.tableWrap} style={{ marginTop: 12 }}>
                <table className={classes.dataTable}>
                    <thead>
                        <tr>
                            <th>{i18n.t('Name')}</th>
                            <th>{i18n.t('Email')}</th>
                            <th>{i18n.t('Organisation')}</th>
                            <th>{i18n.t('Sector')}</th>
                            <th />
                        </tr>
                    </thead>
                    <tbody>
                        {list.map((c, i) => (
                            <tr key={c.id || i}>
                                <td>
                                    <InputField
                                        value={c.name || ''}
                                        onChange={({ value }) =>
                                            mark(`contacts.${i}.name`, value)
                                        }
                                        dense
                                    />
                                </td>
                                <td>
                                    <InputField
                                        type="email"
                                        value={c.email || ''}
                                        onChange={({ value }) =>
                                            mark(`contacts.${i}.email`, value)
                                        }
                                        dense
                                    />
                                </td>
                                <td>
                                    <InputField
                                        value={c.organisation || ''}
                                        onChange={({ value }) =>
                                            mark(
                                                `contacts.${i}.organisation`,
                                                value
                                            )
                                        }
                                        dense
                                    />
                                </td>
                                <td>
                                    <SingleSelectField
                                        selected={c.sector || ''}
                                        clearable
                                        onChange={({ selected }) =>
                                            mark(
                                                `contacts.${i}.sector`,
                                                selected || ''
                                            )
                                        }
                                        dense
                                    >
                                        {selectOptions(optionItems('sector'))}
                                    </SingleSelectField>
                                </td>
                                <td>
                                    <Button
                                        small
                                        destructive
                                        secondary
                                        onClick={() =>
                                            update((d) => {
                                                d.contacts.splice(i, 1)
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
