# dhis2-app-kit

Umbrella package that re-exports the focused **`dhis2-*`** workspace libraries.

For new apps, prefer importing the package you need (`dhis2-data`, `dhis2-scoring`, …).  
Existing `import { initApi, useToast, PageHeader } from 'dhis2-app-kit'` keeps working.

See [`docs/PACKAGES.md`](../../docs/PACKAGES.md) and [`docs/USING-PACKAGES.md`](../../docs/USING-PACKAGES.md).

## Packages

| Package | Role |
| --- | --- |
| `dhis2-data` | DataEngine REST + dataStore + time |
| `dhis2-tracker` | Tracker import + ID maps |
| `dhis2-rules` | Threshold / IBS evaluation |
| `dhis2-scoring` | 7-1-7, QIRA, basic risk |
| `dhis2-notify` | Email / inbox + rich text |
| `dhis2-report` | CSV, PDF, Word, print |
| `dhis2-i18n-kit` | en/fr/ar + RTL helpers |
| `dhis2-permissions` | Roles + `can()` |
| `dhis2-ui-kit` | PageHeader, EmptyState, hooks |

## Quick start

```jsx
import { initApi, get, dsGet, useToast, PageHeader } from 'dhis2-app-kit'
// or
import { initApi, get } from 'dhis2-data'
import { PageHeader, useToast } from 'dhis2-ui-kit'
```
