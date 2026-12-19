# Signal management — technical specification (v2.1.5)

DHIS2 App Platform rewrite of the legacy Signal-management HTML/JS app. All-hazard, multisectoral signals: intake → triage → verification → QIRA risk assessment → early action → monitoring → closure, with 7-1-7 performance tracking.

| Field | Value |
| --- | --- |
| App name | `signal-management` |
| Title | Signal management |
| Version | **2.1.5** |
| Min DHIS2 | **2.40** |
| Data store | `signal-mgmt` |
| Author | WHO EMRO – Information Systems and Digital Health |
| License | BSD-3-Clause |
| Parity checklist | [`docs/PARITY-CHECKLIST.md`](./docs/PARITY-CHECKLIST.md) |
| Changelog | [`CHANGELOG.md`](./CHANGELOG.md) |

---

## Screens & routes

HashRouter (`#/…`). Main menu is always visible (CSS modules).

| Route | Screen | Notes |
| --- | --- | --- |
| `/` | Home redirect | → `/incoming` if program installed, else `/setup` |
| `/incoming` | Incoming reports | Reports that have not passed triage. EBS and IBS filters. New report. Raw and potential reports can be sent to triage |
| `/queues` | Signals | Reports that passed triage and are not yet verified. Open a signal to verify it |
| `/events` | Events | Verified signals. Risk assessment, monitoring, and the IHR decision |
| `/new` | New report | Intake form, duplicate modal, validation. Not a menu item. After save, Incoming reports shows the new record |
| `/raw` | Redirect | Opens Incoming reports |
| `/triage` | Redirect | Opens Incoming reports |
| `/triage-ibs` | Redirect | Opens Incoming reports |
| `/ihr` | Redirect | Opens Events. The IHR decision is recorded on the event |
| `/ibs` | IBS thresholds | Read-only IBS rules (threshold → Signal); Admin for edit/scan |
| `/reporting-sites` | Reporting sites | Enroll DHIS2 org units (tree / search / bulk level); weekly reported / zero / missing |
| `/signal/:id` | Signal detail | Header + lifecycle strip (Signal→Event→Alert) + ActionBar; 10 tabs |
| `/alerts` | Alerts | Public-health Alert phase queue (not SLA/IBS) |
| `/cases` | Cases | Registry + lab result chips; linked signal. Add case posts only when the site is assigned to the Cases program |
| `/daily-cases` | Daily cases | Suspected / probable / confirmed cases and deaths by org unit, with a data-as-of date |
| `/partners` | Partners | Contact list and ad-hoc feedback |
| `/comms` | Communications | Weekly newsletter and quarterly bulletin |
| `/products` | Products | Focal-point note, public outbreak note, situation report after risk assessment |
| `/system-me` | System M&E | System monitoring separate from event 7-1-7 |
| `/trends` | Trend Analysis | Last 12 epidemiological weeks by default: header figures, epidemic curve including zero weeks, comparison dates, place, hazard, IBS/EBS, alert outcome, deaths by place, person, interpretation, weekly line list |
| `/dashboard/:tab?` | Dashboard | Overview, **Conversion funnel**, 7-1-7, bottlenecks, …; filters; charts/maps; **PDF export** |
| `/reports` | Reports | Templates incl. **EWAR bulletin** draft; Print / PDF / Word / Booklet |
| `/admin/:tab?` | Configuration | 15 tabs; draft Save / Cancel |
| `/investigation` | Investigation | Outbreak investigation for a chosen alert; line list and lab result |
| `/setup` | Setup | Metadata install/update, OU assign, join groups, email test |
| `/help` | Help | In-app guide (Getting started → roles) |

### Signal detail tabs

Overview · Triage · Verification (checklist) · Risk assessment · Early actions · Control measures · 7-1-7 · Enrichment · Timeline · Related · Notifications

### Signal popup forms (FormModal)

Triage · Verify · Assess / Quick QIRA · Add/edit early action · Close · Reopen · Reassign · Notify · Link related

### Dashboard sub-tabs

Overview · **Conversion funnel** (Signal→Event→Alert→closed + source usefulness + hazard×geo) · 7-1-7 performance · Bottlenecks & enablers · Corrective actions · Operational (PHEOC) · By hazard · By location · By people · Risk register

### Configuration tabs

General · Hazards & sectors · Timeliness · Signal definitions · Threshold rules (IBS) · Risk tools · 7-1-7 · Contacts · Email templates · Notification rules · AI · Sources · EIOS · Users & roles · History

### Reports templates (v1.3.0)

`executive` · `operational` · `synthesis` · `performance` · `ear` · `signal` · `qira` · `bulletin`  
Exports: Print, PDF, Word, Booklet (executive+operational+synthesis+performance). Optional AI draft notes when AI is configured. EAR / signal / QIRA require a selected signal. `bulletin` is a staff EWAR narrative draft (not scheduled public automation).

---

## Data model

| Concern | Store | Detail |
| --- | --- | --- |
| Signals | Tracker | TEI + enrollment + program stages; UIDs in `src/domain/ids.js` (`IDS.program`, stages, attributes, DEs, user groups, relationship types) |
| Configuration | Data store `signal-mgmt` | Keys such as `config` (with revision history), notify state, EIOS state |
| Metadata bootstrap | `public/metadata.json` | Installed via Setup → **Install / update metadata** (`/metadata?importStrategy=CREATE_AND_UPDATE`) |
| Org units | DHIS2 hierarchy | Program must be assigned to OUs (Setup button / post-install) |
| Optional EIOS | Connector zip + DS | See `docs/eios-connector.md` |

Stages (workflow): `RAW` → `TRIAGE` → `VERIFICATION` → `RISK_ASSESSMENT` → `EARLY_ACTION` → `MONITORING` → `CLOSED` / `DISCARDED` / `DUPLICATE`.

---

## Authorities & roles

**Declared** in `d2.config.js` (`customAuthorities`):

`SIGNAL_MGMT_REPORTER` · `SIGNAL_MGMT_TRIAGE` · `SIGNAL_MGMT_ASSESSOR` · `SIGNAL_MGMT_MANAGER` · `SIGNAL_MGMT_VIEWER` · `SIGNAL_MGMT_ADMIN`

**Runtime** (`src/domain/store.js` `can()`):

- Prefer membership of Signal user-group UIDs (`IDS.userGroups`), with **display-name fallback** regexes.
- Map `SIGNAL_MGMT_*` authorities → role sets; `ALL` → superuser.
- Soft rules: before program install, `configure` / `create` allowed for bootstrap; managers may `configure`; Setup stays reachable so users can join groups.

| Action | Roles (any of) |
| --- | --- |
| create | reporters, triage, assessors, managers |
| triage / verify | triage, managers |
| assess | assessors, managers, triage |
| action / close | assessors, managers |
| reopen / adminClose | managers |
| assign | triage, managers |
| notify | triage, assessors, managers |
| configure / scan | admins (+ managers soft) |
| dashboard / view | reporters…admins, viewers |

Geography follows each user’s organisation units (tracker `orgUnitMode=ACCESSIBLE`).

---

## API endpoints (DHIS2)

All via App Runtime DataEngine / credentialed session (no custom backend).

| Use | Method / path |
| --- | --- |
| Session | `GET /me?fields=…userGroups…authorities…organisationUnits…` |
| Program probe | `GET /programs/{IDS.program}` |
| Org units | `GET /organisationUnits?fields=…&paging=false` |
| List signals | `GET /tracker/trackedEntities?program=…&orgUnitMode=ACCESSIBLE&…` |
| One signal | `GET /tracker/trackedEntities/{id}?program=…&fields=…events…relationships…` |
| Create / update | `POST /tracker?async=false&importStrategy=…&atomicMode=ALL` (`trackerImport`) |
| Metadata install | `POST /metadata?importStrategy=CREATE_AND_UPDATE&atomicMode=ALL&identifier=UID` |
| Assign OUs | `PATCH /programs/{id}` JSON Patch `/organisationUnits` |
| Join groups | `POST /userGroups/{id}/users/{userId}` |
| Data store | `GET/PUT …/dataStore/signal-mgmt/{key}` (`dsGet` / `dsSet`) |
| Email | System SMTP + message conversations / send endpoints via `domain/notify.js` |
| IBS / aggregates | Data value / data set queries as used by `domain/ibs.js` |

Odd content types (form-urlencoded, JSON Patch) use kit `rawRequest` / `patch`.

---

## i18n

- Platform i18n: reviewed source catalogs `i18n/en.pot`, `i18n/fr.po`, and `i18n/ar.po`, generated to runtime catalogs with supported App Platform commands. Startup and build restore the source catalog bytes after CLI execution.
- Runtime: `i18n.t('English msgid')` with `{{var}}` interpolation.
- Layout language selector sets `i18n.changeLanguage`, `document.documentElement.lang` / `dir` (**RTL for Arabic**).
- `d2.config.js` `direction: 'auto'`.

---

## Build / install

```bash
corepack enable pnpm
pnpm install --frozen-lockfile
pnpm start                    # optional: --proxy https://YOUR_DHIS2
pnpm test --watchAll=false
pnpm lint
pnpm build --force
# → build/bundle/signal-management-1.9.0.zip
```

DHIS2: **App Management → Upload app** → open app → **Setup** → Install / update metadata → Assign org units → Add me to managers/admins/alerts → reload.

Packaging deliverables (docs store): installable zip, `signal-management-source.zip`, packages zip, this SPEC, CHANGELOG, parity checklist, `UI-REFRESH-DESIGN.md`.

### Signal vs Event vs Alert (WHO authoritative + product strip)

**Authoritative sources:**
- WHO, *Early Warning Alert and Response in Emergencies: an operational guide* (2022) — glossary + §8.1 Signal–Event–Alert (IRIS / Google Books copies in store `internal/ref-screens/`).
- WHO brochure *Detect earlier to better protect* (2015) — flowchart Detection→Triage→Signal→Verification→Event→RA→Alert→Response.

WHO EWAR chain on that brochure:

| Step | WHO intent |
| --- | --- |
| **Detection** | Raw data & information from **IBS** (structured, regular) and **EBS** (unstructured, multi-source). Detect all threats. |
| **Triage** | Sort relevant vs not → **capture only relevant threats** → yields a **Signal**. |
| **Verification** | Confirm reality / characteristics of the signal → **target only genuine events** → yields an **Event**. |
| **Risk assessment** | Hazard + exposure + context → potential impact → yields an **Alert** when response is needed. |
| **Alert → Response** | Timely tailored response (investigate, control measures, adapted local→international). |
| **Communication** | Partners + public (risk communication), alongside response. |
| **Monitoring–evaluation–optimization** | Cross-cutting system M&E (brochure footer) — not the same as “event under observation”. |

**App object definitions (must match WHO):**

| Term | WHO meaning in this app | Tracker stages |
| --- | --- | --- |
| **Signal** | Triaged, relevant threat information (not raw noise; not yet verified). | RAW, TRIAGE, VERIFICATION |
| **Event** | A **verified** signal (genuine). Then risk-assessed; may be observed without alerting. | RISK_ASSESSMENT, MONITORING |
| **Alert** | An event that, after risk assessment, **requires response** (and communication). Distinct from Signal. | EARLY_ACTION (+ notified / response fields) |

**Product lifecycle strip** (MoH UX, mapped onto WHO):

- **Signal:** Detection (raw) → Reporting → Triage → Verification *(WHO: Signal is formalized at triage; verification converts it to Event)*
- **Event:** Risk Assessment → Monitoring *(product Monitoring = event under observation without Alert; distinct from WHO system M&E bar)*
- **Alert:** Alert Issued → Response → Complete → AAR *(Alert Issued = WHO Alert; Response/Complete/AAR = operational follow-through; Communication is part of response/notify flows)*

**Alerts module** (`#/alerts`) lists only Alert-phase records. SLA overdue and IBS threshold breaches stay on **Signals** — they are detection/signal material, not WHO Alerts.

**Note:** IDSR may call an “alert” a threshold breach; this app follows WHO EWAR (signal → event → alert), not that IDSR synonym.

Further reading (non-authoritative vs the brochure above): EWAR operational guide (emergencies); PHI / QIRA manuals; 7-1-7 milestone guide (timeliness); PHEOC frameworks.

### Operable WHO flow (v1.7.3)
End-to-end on signal detail:
1. **Detection / Reporting** — intake (`detectedAt`, enrollment).
2. **Triage → Signal** — Triage form (ADVANCE → VERIFICATION). `notifiedAt` is **not** set here.
3. **Verification → Event** — Verify TRUE → RISK_ASSESSMENT.
4. **Risk assessment** — MONITOR → Event monitoring; **EARLY_ACTION → Alert Issued** (sets decision + stage; `notifiedAt` at alert time for 7-1-7).
5. **Response** — early actions; sets `responseStartAt` / `responseDoneAt`.
6. **Complete / AAR** — mark complete, 7-1-7 tab, then close.

Lifecycle **strip** and **Timeline** milestones are clickable (same gate rules: open forms / history tabs / quick complete; locked steps disabled). ActionBar labels follow the same chain. **Alerts** page = Alert-phase only (`decision`/`stage` EARLY_ACTION or response dates) — not SLA/IBS, not bare `notifiedAt`.

### UI system (v1.9.0 — WHO blue + EWAR screens)
- WHO blue header + left sidebar: Signals, New, **EBS triage**, Alerts, Cases, Dashboard, Trend Analysis, Reports, **IBS thresholds**, Configuration, Setup, Help.
- Alerts / Cases / Trends / EBS triage / IBS library; Cases TEIs also appear in DHIS2 Tracker Capture (program **Signal cases**).
- Signal detail: operable Signal → Event → Alert lifecycle strip; Timeline Option 1 craft.

### Cases tracker UIDs (v1.7.0)
| Object | UID |
| --- | --- |
| Program | `KYk3OLY4a7r` |
| Tracked entity type | `cijBMJlezI2` |
| Program stage (Case registration) | `Hy059osA8dE` |
| Attr Case ID | `Cqy4nr2ojeZ` |
| Attr Linked signal key / TEI | `POJlxIQ8e9B` / `s9N3rlEILSF` |
| Attr Hazard / Onset / Location | `YPmZcNlhS9d` / `AQAIvgyMlYj` / `XPbYiryNGz9` |
| DE Classification / Outcome / Lab | `hm8N46ymNPe` / `CQHeuMTEU7E` / `tRy1NUFH57d` |
| Relationship Case→Signal | `CO5SxG1MHYQ` |
| User group Alerts operators | `Xh7Eh4LWmcK` |

Signal program remains `mmrtjwGq9pg`. Alerts status overrides: dataStore `signal-mgmt/alerts`. Trend filter prefs: `signal-mgmt/trends-prefs`.

---

## `dhis2-app-kit` API

Workspace lib `packages/dhis2-app-kit` (`type: 'lib'`). App-agnostic; host passes `namespace`.

| Export | Purpose |
| --- | --- |
| `initApi({ dataEngine, config, namespace })` | Bind DataEngine + dataStore namespace |
| `get` / `post` / `put` / `del` / `patch` | REST helpers |
| `dsGet` / `dsSet` | DataStore CRUD |
| `rawRequest` | Credentialed fetch for special content types |
| `newUid` / `isoNow` | Tracker helpers |
| `useToast` / `useBootQuery` | Hooks |
| `PageHeader` / `LoadingMask` | UI chrome |
| time utils | `parseUtc`, `fmtDate`, `fmtDateTime`, … |

Signal domain stays in `src/domain/*` (`api.js` re-exports kit + pins `NS` + `trackerImport`). Full kit docs: `packages/dhis2-app-kit/README.md`.

---

## Architecture notes

- Entry: `src/App.jsx` — CssReset, CssVariables, HashRouter, BootGate, Layout outlet.
- Shell: `AppProvider` boots session / config / OUs / signals; bumps `version` for re-render.
- Domain: workflow transitions, QIRA, IBS scan, charts/maps, 7-1-7 engine, enrich, notify, report templates (`domain/report/templates.js` + `ReportPreview`).
- Static and styles: application styles in `src/styles.css`; public metadata and the EIOS connector archive remain under `public/`.

---



## Workspace packages (v1.4.9)

Reusable libraries under `packages/*` (see [`docs/PACKAGES.md`](./docs/PACKAGES.md), [`docs/USING-PACKAGES.md`](./docs/USING-PACKAGES.md)):

| Package | Role |
| --- | --- |
| `dhis2-data` | DataEngine + dataStore + time |
| `dhis2-tracker` | Tracker import + ID maps |
| `dhis2-rules` | Threshold / IBS evaluation |
| `dhis2-scoring` | 7-1-7, QIRA, basic risk |
| `dhis2-notify` | Email / inbox + rich text |
| `dhis2-report` | CSV, PDF, Word, print |
| `dhis2-i18n-kit` | en/fr/ar + RTL |
| `dhis2-permissions` | Roles + `can()` |
| `dhis2-ui-kit` | PageHeader, EmptyState, hooks |
| `dhis2-app-kit` | Umbrella re-export |

Signal-specific UIDs, config, workflow, and report templates remain in `src/domain/`.

## Open items

1. **QIRA scoring** remains draft — align with WHO QIRA user manual before operational use.
2. **Live DHIS2 E2E** of v1.3.0 (App Management upload + full click-through) not completed in the last agent run; re-verify after upload.
3. Some Configuration add flows use inline tables vs legacy modal chrome (behaviour present; UX may differ) — see parity checklist ⚠️ rows.
4. Full WCAG tooling pass not run; focus rings + landmark roles added.
5. No separate “audit log” page beyond Configuration → History and signal timeline / log events.
6. Optional EIOS connector still a **separate** HISP-server deploy (`docs/eios-connector.md`).
7. `SIGNAL_MGMT_*` authorities are declared; many instances still rely on user-group UIDs until authorities are assigned in DHIS2.

---

## What’s new in 2.0.2

- Reporting sites use the DHIS2 organisation unit tree (no free-text site names). Weekly status and coverage/timeliness KPIs are keyed by org unit.

## What’s new in 2.0.1

- R6 maps: hazard choropleth and attack-rate choropleth when OU polygon geometry exists; table/bar fallback only if geometry is missing.

## What’s new in 2.0.0

- WHO gaps R1–R7: reporting-site KPIs; full Table 17 log; three-pillar RA; investigation + line list + lab 72h; bulletin pack; IBS threshold epi overlay; definition libraries. Offline (R8) out of scope. See `docs/SPEC-WHO-GAPS-v2.0.md`.

## What’s new in 1.9.1

- Timeline Option 1: calendar-date axis (D+ secondary), multi-month scale emergence→today, taller chart, window labels in left gutter (no clip in short Notification bar), collision-safe / tip-only milestone labels.

## What’s new in 1.9.0

- P2: Conversion funnel Dashboard tab; EBS triage inbox; IBS threshold library; source usefulness + hazard×geo tables; Cases lab chips; EWAR bulletin report template. WHO blue + Timeline Option 1 unchanged.

## What’s new in 1.8.0

- WHO blue theme; Timeline Option 1 craft; WHO Alert gates; Table 17 log fields; 48h/72h KPI strip + weekly epi CSV.

## What’s new in 1.7.9

- Timeline: approved 7-1-7 idea chart (windows above, dots on spine, grouped ERAs, blue today).

## What’s new in 1.7.8

- Timeline polished to reference: table headers, Today left of line, Risk orange.

## What’s new in 1.7.7

- Timeline tab: checkpoint list + calendar pill TIMELINE (weekly axis, Today line, stacked pills); clickable to EWAR steps.

## What’s new in 1.7.6

- 7-1-7 chart label collision fix; quieter Timeline (compact EWAR chips); lifecycle strip spacing.

## What’s new in 1.7.5

- Timeline: interactive 7-1-7 visual chart (windows + clickable dots) leading the Timeline tab; EWAR list secondary.

## What’s new in 1.7.4

- Timeline tab: interactive WHO EWAR milestones (same gate rules as lifecycle strip) + clickable activity rows.

## What’s new in 1.7.3

- **Operable WHO EWAR flow** on signal detail: strip + Next-step actions drive Triage→Verify→RA→Issue Alert→Response→Complete/AAR.
- Alert phase no longer triggered by `notifiedAt` alone (7-1-7 ≠ WHO Alert); Issue Alert sets decision EARLY_ACTION.
- Response actions write `responseStartAt` / `responseDoneAt`; Alerts page remains Alert-phase only.

## What’s new in 1.7.2

- **Authoritative WHO brochure** (*Detect earlier to better protect*, 2015) drives Signal / Event / Alert definitions in SPEC and UI copy.
- Clarifies: Detection = raw IBS/EBS data; Signal after triage; Event after verification; Alert after risk assessment → response (+ communication).
- Product Monitoring ≠ WHO system M&E bar; Complete/AAR = operational close after Alert/Response.

## What’s new in 1.7.1

- **Terminology**: Signal ≠ Event ≠ Alert (WHO EWAR/PHI). Lifecycle strip on signal detail.
- **Alerts module** rewritten for public-health Alert phase (Issued → Response → Complete → AAR); SLA/IBS no longer create Alerts rows.
- SPEC cites EWAR, EWR/EBS, QIRA/PHI, 7-1-7, PHEOC briefly (superseded as primary by 1.7.2 brochure).

## What’s new in 1.7.0

- Alerts, Trend Analysis, Cases pages in MoH sidebar.
- Cases tracker program + TEI metadata; Alerts operators user group; Setup installs/assigns both programs.
- Signal workflow behaviour from 1.5.0–1.6.3 preserved.

## What’s new in 1.6.3

- MoH layout: green header + left sidebar; simpler Signals filters; calm text-style stage/risk/SLA; airier Board.
- Behaviour/APIs unchanged from 1.5.0.

## What’s new in 1.6.2

- Calm Signals List/Board (MoH-inspired): whitespace, soft filters, quieter badges, roomier table/board.
- Behaviour/APIs unchanged from 1.5.0.

## What’s new in 1.6.1

- DHIS2 polished UI: native teal chrome; dropped 1.6.0 SaaS/fashion skin.
- Retains Signals chip collapse, Board overdue-first/risk stripes, Map legend.
- Behaviour/APIs unchanged from 1.5.0.

## What’s new in 1.6.0

- Operations-console visual experiment (later corrected in 1.6.1).
- Signals: collapsed secondary queue chips; Board overdue-first + risk stripes; Map legend panel.

## What’s new in 1.3.0

- Full Reports suite (seven templates + Print/PDF/Word/Booklet/AI draft).
- Help & user guide (`#/help`).
- Dashboard PDF export.
- Regenerated en/fr/ar dictionaries from the legacy archive.
- Empty/error polish, responsive/focus styles; Setup Install / update metadata parity retained.
- See [`docs/PARITY-CHECKLIST.md`](./docs/PARITY-CHECKLIST.md) for screen-by-screen legacy parity status.
