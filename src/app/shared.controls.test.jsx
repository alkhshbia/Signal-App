import { InputField, TextAreaField } from '@dhis2/ui'
import {
    CountField,
    Pager,
    ResourceFields,
    selectOptions,
    userOptions,
} from './shared.jsx'

describe('shared select options', () => {
    it('maps value/label items and users to keyed options', () => {
        const [opt] = selectOptions([{ value: 'A', label: 'Alpha' }])
        expect(opt.key).toBe('A')
        expect(opt.props).toEqual({ value: 'A', label: 'Alpha' })
        const [user] = userOptions([{ username: 'u1', displayName: 'Ana' }])
        expect(user.key).toBe('u1')
        expect(user.props).toEqual({ value: 'u1', label: 'Ana (u1)' })
    })
})

describe('shared controls', () => {
    it('CountField renders a non-negative number input and passes the raw value', () => {
        const onChange = jest.fn()
        const el = CountField({ label: 'Cases', value: 3, onChange })
        expect(el.type).toBe(InputField)
        expect(el.props).toMatchObject({ type: 'number', min: '0', value: '3' })
        el.props.onChange({ value: '7' })
        expect(onChange).toHaveBeenCalledWith('7')
    })

    it('ResourceFields preserves the doc keys it edits', () => {
        const setDoc = jest.fn()
        const doc = { staff: 'x', other: 1 }
        const [inputs, notes] = ResourceFields({
            doc,
            setDoc,
            coordinationLabel: 'Coordination',
            notesLabel: 'Notes',
        }).props.children
        expect(inputs.map((i) => i.key)).toEqual([
            'staff',
            'coordination',
            'budget',
            'dataSystem',
        ])
        expect(inputs[1].props.label).toBe('Coordination')
        expect(inputs[0].props.value).toBe('x')
        expect(notes.type).toBe(TextAreaField)
        inputs[2].props.onChange({ value: '10' })
        expect(setDoc).toHaveBeenCalledWith({ ...doc, budget: '10' })
    })

    it('Pager hides paging controls for a single page', () => {
        const props = { shown: 2, total: 2, page: 1, setPage: jest.fn() }
        expect(Pager({ ...props, pages: 1 }).props.children[1]).toBeNull()
        expect(Pager({ ...props, pages: 3 }).props.children[1]).not.toBeNull()
    })
})
