# dhis2-scoring

Pure **7-1-7**, **QIRA**, and **basic risk** scoring for public-health apps. No DHIS2 I/O.

## Usage

```js
import {
  compute717,
  computeQira,
  computeBasic,
  riskAtLeast,
  ERAS,
} from 'dhis2-scoring'
import { localDateInput } from 'dhis2-data'

const result = compute717(signal, recordValues, {
  sla: { detectionD: 7, notificationH: 24, responseD: 7 },
  localDateInput,
})

const qira = computeQira(answers, qiraConfigFromApp)
```

## API

### Risk
`computeQira`, `qiraSkipped`, `BASIC`, `computeBasic`, `riskAtLeast(r, min, order)`

### 7-1-7
`ERAS`, `ACTION_TO_ERA`, `DEFAULT_TAXONOMY`, `JEE_AREAS`, `eraLabel`, `dayOf`, `daysBetween`, `compute717`, `validateMilestones`, `kpis`, `median`, `isEvent`, `CELL_CLASS`, `yearOf`, `periodKey`
