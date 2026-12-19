# DHIS2 version tests (19 December 2026)

Build: `signal-management-2.2.0-dev.8` (released as 2.2.0) from branch `claude/apphub-review-fixes`. Synthetic data only (titles marked `[DUMMY / NOT REAL]`).

| Server | Version | Install | Setup: metadata import | New signal through the app | Pages opened without errors |
| --- | --- | --- | --- | --- | --- |
| play.im.dhis2.org/dev-2-41 | 2.41.12-SNAPSHOT | ✓ | ✓ | ✓ (3 signals) | Incoming, Signals, Events, Alerts, Cases, Dashboard, Trends, Reports, Definitions, Communications, Products, System M&E, Configuration, Contacts, Help |
| play.im.dhis2.org/dev-2-42 | 2.42.9-SNAPSHOT | ✓ | ✓ | ✓ (3 signals) | Incoming, Signals, Events, Alerts, Cases, Dashboard, Trends, Reports |
| Pilot server | 2.40.1 | ✓ (earlier releases) | ✓ | ✓ | earlier live checks |

**Found and fixed on 2.41:** Tracker reads sent both `ouMode` and `orgUnitMode`. DHIS2 2.41.12 rejects that combination (E1003), so every signal list showed "Partial data". The app now sends only `ouMode`, which 2.40, 2.41 and 2.42 accept (checked with the API on 2.41.12 and 2.42.9).

`minDHIS2Version` stays at 2.40.
