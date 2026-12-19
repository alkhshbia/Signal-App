import i18n from '@dhis2/d2-i18n'
import {
    Button,
    Checkbox,
    NoticeBox,
    SingleSelectField,
    SingleSelectOption,
} from '@dhis2/ui'
import { useEffect, useState } from 'react'
import { ResourceFields } from '../../../app/shared.jsx'
import {
    CONTROL_MEASURES,
    RESPONSE_LEVELS,
    loadEventControl,
    saveEventControl,
} from '../../../domain/ewarStore.js'

export function ResponseTab({ sig, toast }) {
    const [doc, setDoc] = useState(null)

    useEffect(() => {
        loadEventControl(sig.id)
            .then(setDoc)
            .catch(() =>
                setDoc({
                    measures: [],
                    responseLevel: '',
                    staff: '',
                    coordination: '',
                    budget: '',
                    dataSystem: '',
                    notes: '',
                })
            )
    }, [sig.id])

    if (!doc) {
        return <p>{i18n.t('Loading…')}</p>
    }

    const toggle = (id, checked) => {
        const measures = checked
            ? [...new Set([...(doc.measures || []), id])]
            : (doc.measures || []).filter((m) => m !== id)
        setDoc({ ...doc, measures })
    }

    const save = async () => {
        setDoc(await saveEventControl(sig.id, doc))
        toast(i18n.t('Saved.'), { success: true })
    }

    return (
        <>
            <NoticeBox title={i18n.t('Control measures')}>
                {i18n.t(
                    'Record the named measures, the response level, and the resources used for this event.'
                )}
            </NoticeBox>
            {CONTROL_MEASURES.map((m) => (
                <Checkbox
                    key={m.id}
                    label={i18n.t(m.label)}
                    checked={(doc.measures || []).includes(m.id)}
                    onChange={({ checked }) => toggle(m.id, checked)}
                />
            ))}
            <SingleSelectField
                label={i18n.t('Response level')}
                selected={doc.responseLevel || '—'}
                onChange={({ selected }) =>
                    setDoc({
                        ...doc,
                        responseLevel: selected === '—' ? '' : selected,
                    })
                }
            >
                <SingleSelectOption value="—" label="—" />
                {RESPONSE_LEVELS.map((lv) => (
                    <SingleSelectOption
                        key={lv}
                        value={lv}
                        label={lv.charAt(0) + lv.slice(1).toLowerCase()}
                    />
                ))}
            </SingleSelectField>
            <h3>{i18n.t('Resources')}</h3>
            <ResourceFields
                doc={doc}
                setDoc={setDoc}
                coordinationLabel={i18n.t('Coordination')}
                notesLabel={i18n.t('Notes')}
            />
            <Button primary onClick={save}>
                {i18n.t('Save')}
            </Button>
        </>
    )
}
