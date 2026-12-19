# Using the packages in a new DHIS2 app

Short guide for reusing these libraries outside Signal management.

## 1. Add packages

### pnpm workspace (recommended)

```text
your-repo/
  packages/
    dhis2-data/
    dhis2-ui-kit/
    … (copy the folders you need)
  apps/
    my-app/
```

Root `package.json`:

```json
{
  "private": true,
  "packageManager": "pnpm@10.32.1"
}
```

Root `pnpm-workspace.yaml`:

```yaml
packages:
  - "packages/*"
  - "apps/*"
```

In the app:

```json
"dependencies": {
  "dhis2-data": "workspace:*",
  "dhis2-ui-kit": "workspace:*"
}
```

### `file:` dependency

```bash
pnpm add file:../signal-management/packages/dhis2-data
pnpm add file:../signal-management/packages/dhis2-ui-kit
```

### Publish (private registry)

Each package has `"files": ["src", "README.md"]` and `"main": "src/index.js"` (source ESM, App Platform Vite resolves it).

```bash
cd packages/dhis2-data
pnpm publish --access restricted   # or your Verdaccio / GitLab package registry
```

Then `pnpm add dhis2-data` in the consumer.

`dhis2-app-kit` still uses `d2.config.js` with `type: 'lib'` if you want `d2-app-scripts` packaging later.

## 2. Boot DataEngine once

```jsx
import { useEffect } from 'react'
import { useConfig, useDataEngine } from '@dhis2/app-runtime'
import { initApi, dsGet } from 'dhis2-data'
import { PageHeader, useToast } from 'dhis2-ui-kit'

function Boot({ children }) {
  const dataEngine = useDataEngine()
  const config = useConfig()
  useEffect(() => {
    initApi({ dataEngine, config, namespace: 'my-app' }) // match d2.config.js
  }, [dataEngine, config])
  return children
}
```

## 3. Vite alias (App Platform)

```ts
resolve: {
  alias: {
    'dhis2-data': path.resolve(__dirname, 'packages/dhis2-data/src/index.js'),
    'dhis2-ui-kit': path.resolve(__dirname, 'packages/dhis2-ui-kit/src/index.js'),
  },
},
```

## 4. Pick the right package

| Need | Package |
| --- | --- |
| REST + dataStore | `dhis2-data` |
| Tracker import | `dhis2-tracker` |
| Threshold math | `dhis2-rules` |
| 7-1-7 / QIRA | `dhis2-scoring` |
| Email / inbox | `dhis2-notify` |
| CSV / PDF / Word | `dhis2-report` |
| RTL / lang switch | `dhis2-i18n-kit` |
| Roles | `dhis2-permissions` |
| UI chrome | `dhis2-ui-kit` |
| Everything (compat) | `dhis2-app-kit` |

## 5. Peer dependencies

Host apps must provide: `@dhis2/app-runtime`, `@dhis2/ui`, `@dhis2/d2-i18n`, `react` ^18, `prop-types`.

## 6. What not to copy blindly

Signal-specific UIDs (`src/domain/ids.js`), config schema, workflow transitions, and report *templates* are not in these packages — rebuild those for your program.
