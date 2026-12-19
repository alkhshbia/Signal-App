# dhis2-data

Reusable **DataEngine** REST helpers and **dataStore** layer for any DHIS2 App Platform app.

## Install

```json
"dependencies": { "dhis2-data": "1.0.0" }
```

Peer: `@dhis2/app-runtime`, `@dhis2/d2-i18n`.

## Usage

```js
import { useEffect } from 'react'
import { useConfig, useDataEngine } from '@dhis2/app-runtime'
import { initApi, get, dsGet, dsSet, newUid } from 'dhis2-data'

function Boot({ children }) {
  const dataEngine = useDataEngine()
  const config = useConfig()
  useEffect(() => {
    initApi({ dataEngine, config, namespace: 'my-app' })
  }, [dataEngine, config])
  return children
}

// later
await dsSet('settings', { theme: 'light' })
const me = await get('/me?fields=id,username')
const id = newUid()
```

## API

| Export | Purpose |
| --- | --- |
| `initApi({ dataEngine, config, namespace })` | Wire session + dataStore namespace |
| `get` / `post` / `put` / `del` / `patch` | REST via DataEngine / raw fetch |
| `dsGet` / `dsSet` | Namespaced dataStore CRUD |
| `findById` / `exists` | Quiet filter probes (`?filter=id:eq:…`) — no `/id` 404 noise |
| `getOrNull` | `get` that returns fallback on 404/409 |
| `rawRequest` | Credentialed fetch for form/patch |
| `newUid` / `isoNow` | Tracker helpers |
| time utils | `parseUtc`, `fmtDate`, `fmtDateTime`, `setTimeZone`, … |

### Quiet readiness probes

```js
import { exists, findById } from 'dhis2-data'

const ok = await exists('dataSets', configuredDataSetId)
const program = await findById('programs', programId, { fields: 'id,name' })
```

## Design

- No hardcoded credentials — uses the DHIS2 browser session.
- Call `initApi` once in the app shell; each host chooses its own `namespace`.
