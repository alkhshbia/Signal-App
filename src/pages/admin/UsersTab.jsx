import i18n from '@dhis2/d2-i18n'
import {
    Button,
    CircularLoader,
    InputField,
    NoticeBox,
} from '@dhis2/ui'
import { useCallback, useEffect, useState } from 'react'
import classes from '../../App.module.css'
import { get, post, del } from '../../domain/api.js'
import { IDS } from '../../domain/ids.js'
import { userGroups as UG_NAMES } from '../../domain/ugnames.js'

export function UsersTab({ toast }) {
    const [cards, setCards] = useState(null)
    const [usernames, setUsernames] = useState({})

    const load = useCallback(async () => {
        const out = []
        for (const [k, id] of Object.entries(IDS.userGroups)) {
            try {
                const g = await get(
                    `/userGroups/${id}?fields=id,name,users[id,username,displayName,email]`
                )
                out.push({ key: k, ...g })
            } catch {
                /* group may not exist yet */
            }
        }
        setCards(out)
    }, [])

    useEffect(() => {
        load()
    }, [load])

    if (!cards) {
        return (
            <div className={classes.loading}>
                <CircularLoader />
            </div>
        )
    }

    return (
        <div className={classes.stack}>
            <NoticeBox title={i18n.t('Users & roles')}>
                {i18n.t(
                    'Membership in SIG user groups controls what each person can do in the app.'
                )}
            </NoticeBox>
            {cards.length ? (
                cards.map((g) => (
                    <div key={g.id} className={classes.section}>
                        <h2 className={classes.sectionTitle}>
                            {g.name || UG_NAMES[g.key]}
                        </h2>
                        <ul>
                            {(g.users || []).map((u) => (
                                <li key={u.id}>
                                    {u.displayName} ({u.username})
                                    {u.email ? (
                                        <span className={classes.muted}>
                                            {' '}
                                            · {u.email}
                                        </span>
                                    ) : (
                                        <span className={classes.muted}>
                                            {' '}
                                            · {i18n.t('no email')}
                                        </span>
                                    )}{' '}
                                    <Button
                                        small
                                        destructive
                                        secondary
                                        onClick={async () => {
                                            await del(
                                                `/userGroups/${g.id}/users/${u.id}`
                                            )
                                            toast(i18n.t('Saved'), {
                                                success: true,
                                            })
                                            load()
                                        }}
                                    >
                                        {i18n.t('Remove')}
                                    </Button>
                                </li>
                            ))}
                        </ul>
                        <div className={classes.row}>
                            <InputField
                                placeholder={i18n.t('Username')}
                                value={usernames[g.key] || ''}
                                onChange={({ value }) =>
                                    setUsernames((m) => ({
                                        ...m,
                                        [g.key]: value || '',
                                    }))
                                }
                                dense
                            />
                            <Button
                                small
                                onClick={async () => {
                                    const name = (usernames[g.key] || '').trim()
                                    const r = await get(
                                        `/users?filter=username:eq:${encodeURIComponent(name)}&fields=id`
                                    )
                                    const u = (r.users || [])[0]
                                    if (!u) {
                                        toast(i18n.t('User not found'), {
                                            critical: true,
                                        })
                                        return
                                    }
                                    await post(
                                        `/userGroups/${g.id}/users/${u.id}`
                                    )
                                    toast(i18n.t('Saved'), { success: true })
                                    setUsernames((m) => ({
                                        ...m,
                                        [g.key]: '',
                                    }))
                                    load()
                                }}
                            >
                                {i18n.t('Add member')}
                            </Button>
                        </div>
                    </div>
                ))
            ) : (
                <NoticeBox>{i18n.t('Program / groups not installed')}</NoticeBox>
            )}
        </div>
    )
}
