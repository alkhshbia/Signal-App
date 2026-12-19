# dhis2-tracker

Tracker **import** helpers and ID-map utilities for DHIS2 App Platform apps.

Depends on `dhis2-data` (`initApi` must already have run).

## Usage

```js
import { trackerImport, toSignal, attachEvents, invertIdMap } from 'dhis2-tracker'

await trackerImport({
  events: [{ event: '...', program: '...', /* … */ }],
})

const ATTR_KEY = invertIdMap(IDS.attributes)
const sig = toSignal(teiPayload, { program: IDS.program, attributes: IDS.attributes })
attachEvents(sig, teiPayload, { program: IDS.program, stages: IDS.stages, des: IDS.des })
```

## API

| Export | Purpose |
| --- | --- |
| `trackerImport(payload, { strategy })` | `/tracker` import with validation errors as `ApiError` |
| `invertIdMap` | `{ key: uid }` → `{ uid: key }` |
| `toSignal(te, ids)` | Flatten TEI + enrollment attributes |
| `attachEvents(sig, te, ids)` | Attach stage-keyed events + DEs |
| `attrList` / `dvList` | Build tracker attribute / dataValue arrays |
| `resolveTrackerOuScope({ me, superuser })` | DHIS2 2.40+ OU scope (`ouMode`/`orgUnitMode`); ALL for superusers; skip when no OUs |
| `withTrackerOuScope(path, opts)` | Append OU query params to a tracker GET path |

### Org unit scope (DHIS2 2.40)

```js
import { withTrackerOuScope } from 'dhis2-tracker'

const { path, scope } = withTrackerOuScope(
  '/tracker/trackedEntities?program=PROG',
  { me, superuser }
)
if (!path) {
  // scope.reason === 'NO_ORG_UNITS' — prompt user to assign OUs / Setup
} else {
  await get(path)
}
```
