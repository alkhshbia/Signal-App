/**
 * CSV encode / download / parse helpers (browser).
 */

const FORMULA_PREFIX = /^[=+\-@\t\r]/

export function escapeCsvCell(v) {
    let s = String(v ?? '')
    if (FORMULA_PREFIX.test(s)) {
        s = `'${s}`
    }
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** @param {(string|number|null|undefined)[][]} rows */
export function rowsToCsv(rows) {
    return rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n')
}

export function downloadBlob(filename, blob) {
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    try {
        link.href = url
        link.download = filename
        document.body.appendChild(link)
        link.click()
    } finally {
        link.remove()
        URL.revokeObjectURL(url)
    }
}

export function downloadCsvText(filename, text) {
    downloadBlob(filename, new Blob([text], { type: 'text/csv;charset=utf-8' }))
}

/** Append the UTC export date to the base filename. */
export function downloadCsv(name, rows) {
    downloadCsvText(`${name}-${new Date().toISOString().slice(0, 10)}.csv`, rowsToCsv(rows))
}

export function parseCsv(input, { autoDelimiter = false } = {}) {
    const text = String(input ?? '').replace(/^\uFEFF/, '')
    const rows = []
    let row = []
    let cur = ''
    let q = false
    const first = autoDelimiter ? text.split(/\r?\n/, 1)[0] : ''
    const sep =
        autoDelimiter && (first.match(/;/g) || []).length > (first.match(/,/g) || []).length
            ? ';'
            : ','
    for (let i = 0; i < text.length; i++) {
        const c = text[i]
        if (q) {
            if (c === '"') {
                if (text[i + 1] === '"') {
                    cur += '"'
                    i++
                } else {q = false}
            } else {cur += c}
        } else if (c === '"') {q = true}
        else if (c === sep) {
            row.push(cur)
            cur = ''
        } else if (c === '\n' || c === '\r') {
            if (c === '\r' && text[i + 1] === '\n') {i++}
            row.push(cur)
            rows.push(row)
            row = []
            cur = ''
        } else {cur += c}
    }
    if (cur || row.length) {
        row.push(cur)
        rows.push(row)
    }
    return rows.filter((r) =>
        autoDelimiter ? r.some((x) => x.trim()) : r.length > 1 || r[0].trim()
    )
}

export function printPage() {
    if (typeof window !== 'undefined') {window.print()}
}
