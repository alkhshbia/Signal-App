// B-08 / MASTER-SPEC DATA-02: exports of signal data are refused while the signal list is a partial read.
import i18n from '@dhis2/d2-i18n'
import * as report from 'dhis2-report'
import { isPartialData } from './store.js'

export class PartialDataError extends Error {
    constructor() {
        super(i18n.t('Export is disabled: not every signal could be loaded. Reload the page and try again.'))
        this.name = 'PartialDataError'
    }
}

function guard(fn) {
    return (...args) => {
        if (isPartialData()) {
            const e = new PartialDataError()
            // Pages call exports from click handlers; surface the reason instead of failing silently.
            if (typeof globalThis.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
                globalThis.dispatchEvent(new CustomEvent('signal-mgmt:export-blocked', { detail: e.message }))
            }
            throw e
        }
        return fn(...args)
    }
}

export const downloadCsv = guard(report.downloadCsv)
export const downloadCsvText = guard(report.downloadCsvText)
export const blocksToPdf = guard(report.blocksToPdf)
export const downloadBlob = guard(report.downloadBlob)
