# dhis2-report

**CSV**, **PDF** (html2canvas + jsPDF via `public/vendor`), **Word** (OOXML), and **print** helpers.

## Usage

```js
import { downloadCsv, buildDocx, elementToPdf, printPage } from 'dhis2-report'

downloadCsv('signals', [headerRow, ...bodyRows])
printPage()

const blob = buildDocx(model, { rtl: false, lang: 'en' })
await elementToPdf(dashboardEl, 'dashboard.pdf', { title: 'Dashboard' })
```

PDF loads vendored scripts on first use from `public/vendor`. The reviewed assets, licenses, archive origins and per-file SHA-256 checksums are listed in [`public/vendor/vendor-manifest.json`](../../public/vendor/vendor-manifest.json). PDF export rejects empty reports and reports missing or invalid vendor assets to its caller.
