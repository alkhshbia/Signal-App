# dhis2-rules

Pure **threshold / IBS** evaluation engine (absolute, mean+SD, % increase) plus ISO-week helpers.

No DHIS2 network calls — host apps fetch aggregate data and create signals.

## Usage

```js
import { evaluate, isoWeek, lastWeeks, seedRulesFromNames } from 'dhis2-rules'

const hit = evaluate({ type: 'ABSOLUTE', value: 3, min: 1 }, [0, 1, 4])
// → { observed: 4, threshold: 3 } or null

const weeks = lastWeeks(8)
```

## API

| Export | Purpose |
| --- | --- |
| `evaluate(rule, series)` | Threshold hit or `null` |
| `isoWeek` / `weekStart` / `weekEnd` / `lastWeeks` | ISO week math |
| `seedRulesFromNames(des, seeds)` | Build rules from DE display names |
