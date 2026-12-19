# Reusable packages overview

pnpm workspaces under `packages/*`. Each package is standalone (own `package.json`, README, unit tests) and safe to copy into another DHIS2 App Platform app or publish to a registry.

| Package | Version | Purpose |
| --- | --- | --- |
| [`dhis2-data`](../packages/dhis2-data/) | 1.0.0 | DataEngine REST, dataStore, UID/time helpers |
| [`dhis2-tracker`](../packages/dhis2-tracker/) | 1.0.0 | Tracker import, ID maps, TEI → signal mapping |
| [`dhis2-rules`](../packages/dhis2-rules/) | 1.0.0 | Threshold / IBS evaluation + ISO weeks |
| [`dhis2-scoring`](../packages/dhis2-scoring/) | 1.0.0 | 7-1-7, QIRA, basic risk (pure) |
| [`dhis2-notify`](../packages/dhis2-notify/) | 1.0.0 | Email / inbox, templates, rich text |
| [`dhis2-report`](../packages/dhis2-report/) | 1.0.0 | CSV, PDF, Word, print |
| [`dhis2-i18n-kit`](../packages/dhis2-i18n-kit/) | 1.0.0 | en/fr/ar helpers + RTL document direction |
| [`dhis2-permissions`](../packages/dhis2-permissions/) | 1.0.0 | Role resolution + `can()` gates |
| [`dhis2-ui-kit`](../packages/dhis2-ui-kit/) | 1.0.0 | PageHeader, LoadingMask, EmptyState, toast hooks |
| [`dhis2-app-kit`](../packages/dhis2-app-kit/) | 1.1.0 | Umbrella re-export (backward compatible) |

## Boundaries

- **Pure / portable** logic lives in packages (scoring, rules evaluate, CSV/DOCX, role math).
- **Signal-management domain** (program UIDs, config schema, workflow stages, report templates) stays in `src/domain/`.
- App modules re-export or wrap packages so screens keep the same imports where practical.

## Tests

```bash
# Package unit tests (node:test)
pnpm --filter dhis2-data test
# or all focused packages
pnpm run test:packages

# App Jest suite
pnpm test
```

## See also

- [Using packages in a new DHIS2 app](./USING-PACKAGES.md)
- App [SPEC.md](../SPEC.md) · [CHANGELOG.md](../CHANGELOG.md)
