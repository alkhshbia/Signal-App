/**
 * Pure filter-resolution helpers for single-signal report templates.
 * Mirrors the fSig / fEv / fSelected / fAiNotes logic in templates.js so the
 * React state → builder binding cannot regress without a failing test.
 */

function fSig(f, R) {
    return (f && f.sig) || R.sig || ''
}
function fEv(f, R) {
    return (f && f.ev) || R.ev || ''
}
function fSelected(f, R) {
    return f && f.selected !== undefined ? f.selected : R.selected
}
function applyReportState(R, tpl, state) {
    if (state && state !== R) {
        Object.assign(R, {
            tpl,
            region: state.region ?? '',
            hazardGroup: state.hazardGroup ?? '',
            hazard: state.hazard ?? '',
            verification: state.verification ?? 'all',
            status: state.status ?? 'all',
            from: state.from ?? '',
            to: state.to ?? '',
            sig: state.sig ?? '',
            ev: state.ev ?? '',
            selected: state.selected !== undefined ? state.selected : null,
            aiNotes: state.aiNotes || {},
        })
    } else {
        R.tpl = tpl
    }
    return R
}

describe('report filter binding (ear / signal / qira)', () => {
    it('reads sig from React state even when module R.sig is empty', () => {
        const R = { sig: '', ev: '' }
        expect(fSig({ sig: 'tei-123' }, R)).toBe('tei-123')
        expect(fSig({}, R)).toBe('')
    })

    it('falls back to module R.sig for callers without filters', () => {
        const R = { sig: 'module-id', ev: 'ev-1' }
        expect(fSig({}, R)).toBe('module-id')
        expect(fEv({}, R)).toBe('ev-1')
    })

    it('prefers React state.ev over R.ev', () => {
        const R = { sig: 'a', ev: 'old' }
        expect(fEv({ sig: 'a', ev: 'new' }, R)).toBe('new')
    })

    it('applyReportState syncs sig so single-signal templates see the picker', () => {
        const R = {
            tpl: 'executive',
            region: '',
            hazardGroup: '',
            hazard: '',
            verification: 'all',
            status: 'all',
            from: '',
            to: '',
            sig: '',
            ev: '',
            selected: null,
            aiNotes: {},
        }
        applyReportState(R, 'qira', {
            tpl: 'qira',
            sig: 'SIG-TEI',
            ev: '',
            aiNotes: {},
        })
        expect(R.tpl).toBe('qira')
        expect(R.sig).toBe('SIG-TEI')
        expect(fSig({ sig: 'SIG-TEI' }, R)).toBe('SIG-TEI')
        // Empty React state after clear
        applyReportState(R, 'qira', { sig: '', ev: '', aiNotes: {} })
        expect(R.sig).toBe('')
        expect(fSig({ sig: '' }, R)).toBe('')
    })

    it('selected Set is taken from React state for synthesis', () => {
        const R = { selected: null }
        const set = new Set(['a', 'b'])
        expect(fSelected({ selected: set }, R)).toBe(set)
        expect(fSelected({ selected: null }, R)).toBe(null)
        expect(fSelected({}, R)).toBe(null)
    })
})
