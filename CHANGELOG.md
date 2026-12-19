# Changelog

## 2.2.1 (access protections from 1.3.0)

### Added
- **Restricted details stage.** Reporter name and phone, and the real title and report of restricted or confidential signals, are stored only in a new "Restricted details" program stage. DHIS2 sharing lets the triage, risk assessment and manager groups read it; reporters can write but not read it; viewers have no access. The shared record of a restricted signal shows a placeholder title and report.
- **Data store and route sharing.** Setup → Install / update metadata sets the sharing of the `config`, `config-history`, `contacts`, `notify-state` and `eios-state` keys (only configuration admins can change the configuration) and of the `sig-*` routes (enrichment groups can run them, admins can change them).
- Notification logs are hidden from viewers; the duplicate and related-signal relationship types are no longer public.
- `SECURITY.md` documents the access model.

### Upgrade
- Run Setup → Install / update metadata once. It moves existing reporter details and restricted content into the new stage, masks the shared title and report, then applies the sharing. It is safe to run again.

## 2.2.0 (App Hub review)

### Fixed
- DHIS2 2.41: signal lists showed "Partial data" because Tracker reads sent both `ouMode` and `orgUnitMode`, which recent 2.41 patches refuse. Only `ouMode` is sent now (accepted by 2.40, 2.41 and 2.42).
- The New report title hint no longer names a pilot location.

### Changed
- **Contacts are private.** The contact list and addresses typed into notification rules move out of the shared `config` dataStore key into `signal-mgmt/contacts`. Each save limits that key to the SIG Triage, Assessors, Managers and Admins groups, with no public access. `config-history` no longer keeps them. Upgrade: open Configuration and press Save once.
- **AI:** no provider is selected by default, and AI cannot be turned on until one is chosen. When a hosted provider is on, Configuration › AI, the Enrichment tab and Reports show a notice that requests leave DHIS2.
- **Draft with AI** in Reports uses the enrichment privacy settings: restricted and confidential signals are left out and signal titles are withheld unless allowed in Configuration › AI.
- **Neutral defaults:** email templates are in English (French versions kept as `*_fr`); no built-in neighbouring countries or regional PubMed terms. Neighbouring countries can be set in Configuration › General.
- The app description, README and `docs/apphub/LISTING.md` list what the browser calls directly (DHIS2 and the map tile server) and every external service the app can connect to, and add a note on the use of AI tools in development.

## Unreleased (2.2.0 part 7)

### Added
- Every list (Incoming, Signals, Events, Alerts) can select rows, up to 100 across pages, then **Reassign** them to a new owner in one step (optional priority, a reason, a log entry per signal, the new owner notified) or **Export selection** to CSV. Closed signals and signals you may not reassign are skipped and counted.

## Unreleased (2.2.0 part 6)

### Changed
- A new install has no built-in country, time zone or aggregate data set: country code and time zone start empty (the browser time zone is used until one is set), the default language is English and the IBS data set is empty. Saved settings are unchanged.
- **Upgrade note:** a server that has no saved configuration yet (never opened Configuration, or no `config` in the dataStore) now starts with the neutral defaults above instead of Djibouti's, and its default IBS data set is empty. Set the country code, time zone and language in Configuration → General, and the aggregate data set in Configuration → IBS. A server with saved settings keeps them.
- Setup also checks the country code and time zone, the enrichment source routes and the server-side list paging field, and the README describes the first-run steps for any DHIS2 server.

## Unreleased (2.2.0 part 5)

### Changed
- Once an administrator has filled the list field, the app no longer waits for every signal at start-up. Incoming, Signals, Events and Alerts show their first page from the server; cross-stage queue counts, board, map and CSV fill in when the full set has loaded in the background. Dashboards, Trends, Reports, Cases, Alerts overview, Products, System and Configuration load every signal when first opened. Before the fill, everything works as before.
- The duplicate check (new report, triage), related-signal suggestions, linking by key and linked-signal details read what they need from the server instead of every signal. If that read fails they use the loaded signals.
- Possible-duplicate flags compare each signal only with those of the same hazard group and area (same result, fewer comparisons).

### Fixed
- Outbreak News Today and Bing came back garbled through a DHIS2 2.40 route: the route runner turns a compressed upstream reply into text, which cannot be undone. Source calls now send `Range: bytes=0-`, which makes those sites reply uncompressed (checked on 2.40.1). A reply that is still garbled, from a source or the AI route, gives a clear error instead of empty results.

## Unreleased (2.2.0 part 4)

### Added
- Lists can load one page at a time from the server, on DHIS2 2.40, 2.41 and later. This needs the updated metadata (new "SIG List" attribute) and a one-time "Fill list field" by an administrator in Configuration → General. Until then lists work as before.

## Unreleased (2.2.0 part 3)

### Changed
- Each action is saved in one request: linking, marking a duplicate, saving a risk assessment and saving an action now include their log, 7-1-7 and response changes. A signal cannot be linked to itself. If a delete fails, its log entry is removed again.
- All external sources, PubMed and WHO DON included, run through DHIS2 routes. Configuration no longer creates routes or asks for API keys: it shows what a DHIS2 administrator needs to create and checks it. The map tile server is configurable.

## 2.2.0 parts 1 and 2 (merged in PR 15)

### Added
- Incoming reports, Signals, Events and Alerts share the same list tools: search, filters, sort, paging, List/Board/Map, SLA badges and CSV. Each list also offers Overdue, Assigned to me, Unassigned, Possible duplicates and Recently closed across all stages. The EIOS settings link to the imported reports.
- 7-1-7 tab: add, edit and delete bottlenecks, enablers and corrective actions. Each change writes a workflow log entry, and the dashboard reads the new records on the next refresh.
- Overdue reminders run when a coordinator opens the app. A lock in the dataStore makes sure two people opening the app at once send each reminder once.

### Changed
- Dates and 7-1-7 day counts use the configured time zone. The language follows the user's choice in the app, then the DHIS2 user language, then the configured default, then English.
- A verification marked "insufficient information" stays in Verification with a follow-up date. It no longer moves to Monitoring.
- Saving a new report opens the new record.
- Roles come from the SIGNAL_MGMT authorities and the SIG group UIDs only, not from group names. Only admins open Configuration. The menu hides pages the user cannot use; Setup and Help stay visible.
- If not every signal loads, the lists show what loaded with a "Partial data" notice and exports are refused.
- Response is complete when every one of the seven early response actions is done or not applicable. Reopening a completed action takes back the 7-1-7 action it set.
- Confidential signals send only the key and a link, and only to triage, assessor and manager groups. The notification log keeps counts and groups, not email addresses. Links use the DHIS2 server address.
- Case fatality counts verified signals only and is hidden below a minimum number of cases (default 10). "Received" excludes historical and duplicate signals on the funnel, the dashboard tile and chart, and the performance tables.
- Managers run the IBS scan from the IBS thresholds page. A saved QIRA rule that is not valid is kept as saved, and scoring uses the default rules until an admin fixes it.

### Fixed
- QIRA scoring rules are parsed, never run as code; a rule with any other token is refused on save.
- Configuration saves are validated and refused when someone else saved in between; stored keys like `__proto__` are ignored.
- Chart SVG text in reports is sanitised before display.
- Text like "Close / Complete" no longer shows as "Close &#x2F; Complete".

## 2.1.5 — 2026-12-16

### Changed
- The left menu follows one surveillance chain: Incoming reports, Signals, Events, and Alerts. Case records are Cases and Daily cases. Analysis and reports keeps Dashboard, Trend Analysis, Reports, and the other existing report items. Setup is Configuration, Setup, and Help.
- Incoming reports (`#/incoming`) is the queue of reports that have not passed triage. EBS and IBS are filters. New report opens the intake form. A report that passes triage becomes a signal.
- Signals (`#/queues`) lists only reports that passed triage and are not yet verified. Opening a signal is where verification is done. New signal is not a menu item.
- Events (`#/events`) lists verified signals. Risk assessment, monitoring, and the IHR decision are done on the event. The same record is not entered again.
- Alerts stays the list of events that need investigation, response, or communication. Investigation opens from an alert.
- Raw signals, EBS triage, IBS triage, and IHR leave the menu. `#/raw`, `#/triage`, and `#/triage-ibs` open Incoming reports. `#/ihr` opens Events. `#/new` still opens the intake form. Existing records are not deleted. Saved raw reports and IHR records stay visible and can move forward without being typed again.

## 2.1.4 — 2026-12-16

### Changed
- **Trend Analysis** opens on the last 12 epidemiological weeks ending today. The date filters stay. Reset returns to that 12-week window. A saved range shorter than 7 days is not reused as the opening window.
- Header cases and deaths, the weekly total, and the place total use the same records and the same period. A test checks that those totals match. A record with no organisation unit is counted under Place field missing, so it stays in the place total.
- The epidemic curve draws every week in the selected range, including weeks with zero cases.
- The comparison table names the dates of this period, the previous period, and the same period last year.
- The interpretation is a short brief with separate lines for period, counts, case fatality, place, hazard, threshold, comparison, and data limits.
- New tables show hazard, IBS versus EBS, alert outcome (verified, discarded, duplicate, risk level), and deaths by place. A missing hazard, method, stage, risk, or linked signal is named. No value is invented.
- Person still says the Cases program has no sex or age field when those fields are absent. Reporting completeness stays labeled when reporting-site data do not exist.
- Dummy records stay excluded by default, and the excluded count stays on the page.

## 2.1.3 — 2026-12-16

### Changed
- The left menu is grouped as Intake and triage, Alerts and response, Analysis and reports, and Setup. Every label opens a registered screen, and the page heading matches the menu label.
- Investigation (`#/investigation`) is on the menu. With no signal selected, the page lists current public-health alerts and opens that alert’s investigation.
- Products (`#/products`), System M&E (`#/system-me`), Configuration, Setup, and Help are on the menu. They were working screens that the live sidebar did not show.
- Titles marked `[DUMMY / NOT REAL]` stay in the tracker and are labeled Test data on Alerts, Signals, Investigation, the new-signal duplicate list, and the signal header. They are not presented as unlabeled live alerts. No tracker record is deleted.
- **Trend Analysis** is a weekly surveillance review. Header figures give cases, deaths, case fatality, signals, events, alerts, percent verified, and reporting completeness and timeliness when reporting-site data exist, each with its source. The epidemic curve draws cases and deaths on the left axis and signals on the right axis, with the alert threshold and the weeks it was crossed. A comparison table covers this period, the previous period, and the same period last year. Place is a named table and a map without overlapping labels; rates per 10,000 are used only where population exists. Person states that the Cases program has no sex or age field when those fields are absent, and does not draw an empty chart. The interpretation uses the numbers on the page and names the data limits. The weekly line list hides empty weeks, shows how many were hidden, and ends with a total. The monthly signal chart sits below these sections. Filters and Export CSV stay. CSV includes week, cases, deaths, case fatality, signals, alerts, and verified percent. Records marked dummy or not real are excluded by default, the excluded count is shown, and Include test data adds them back.

## 2.1.2 — 2026-12-16

### Changed
- **Trend Analysis** is an epidemiology page. The epidemiological curve by week shows cases, deaths, and signals, with the alert threshold when an absolute rule exists. The page compares the selected period with the previous period and the same period last year, and states the percent change in words. Place shows attack rate per 10,000 when population is available; otherwise it says population is unavailable and shows counts. Person counts come from Cases when sex and age exist; missing fields are named. A short interpretation names the hazard, place, direction, and threshold weeks. A weekly table lists cases, deaths, case fatality, signals, alerts, and verified percent. Map labels on this page are spaced so place names can be read. The previous signal charts, Export CSV, and filters stay.

## 2.1.1 — 2026-12-16

### Fixed
- **Setup org units:** Assign program to all org units adds every organisation unit to Signal program `mmrtjwGq9pg` and Cases program `KYk3OLY4a7r` by id. Other programs keep their org units. A rejected assign shows the DHIS2 error on Setup. After a successful assign, readiness recounts and leaves 0/N. Add case still refuses a facility that is not on the Cases program.

## 2.1.0 — 2026-12-16

### Added (WHO three sources — every “not in the app” item)
- Raw signals and triangulation (`#/raw`) from event-based, indicator, animal health, IHR consultation and notification.
- Indicator-based triage (`#/triage-ibs`) and event-based triage with duplicate hints (`#/triage`).
- IHR notification recorded as an event (`#/ihr`).
- Verification checklist on the signal Verify form.
- Control measures, response level, and resources on the signal **Control measures** tab.
- Partner contacts and ad-hoc feedback (`#/partners`); weekly newsletter and quarterly bulletin (`#/comms`).
- System monitoring and evaluation, separate from event 7-1-7 (`#/system-me`).
- Audience products after assessment (`#/products`): focal-point note, public outbreak note, situation report. Verified events without assessment are listed.
- Daily case table by org unit (`#/daily-cases`).
- Reports → bulletin assembles the Cox’s Bazar weekly pack (epi week, coverage, completeness/timeliness this week and YTD, alert performance, three sources, partner table including zero reports, maps, disease annex).

### Fixed
- **Add case:** before Tracker POST, the facility must be assigned to Cases program `KYk3OLY4a7r`. If it is not, nothing is posted and the message names the facility and says Setup must assign that org unit to the Cases program. Save posts once. Enrollment and event use the same org unit. Site and linked signal each appear once.
- Missing dataStore keys (including `investigations`) load as empty without a 404 GET.

### Unchanged
- DHIS2 2.40.1 · WHO blue · org-unit reporting sites · Cases in Tracker · offline out of scope · existing screens kept.

## 2.0.2 — 2026-12-16

### Changed
- **Reporting sites** enroll DHIS2 organisation units (tree + search). Free-text “New site name” removed. Sites store org unit id + name. Bulk enroll of a level under a parent (e.g. facilities under a district). Weekly reported / zero / missing keyed by org unit. Coverage and timeliness KPIs use those org units. Legacy free-text sites are dropped on load.

### Unchanged
- WHO blue theme (`#0093D5`).

### Verified
- Unit tests (OU enrollment, descendants, KPI by org unit id), eslint, `yarn build`.

## 2.0.1 — 2026-12-16

### Added (R6 remaining)
- **Hazard choropleth** on Dashboard → By hazard, Conversion funnel, By location (Map metric = Hazard count), and Trend Analysis — when org-unit polygon geometry exists.
- **Attack-rate choropleth** (cases / population × 100,000 when OU population attributes exist; otherwise cases) on Dashboard → By location and Trend Analysis.
- **Table / bar fallback only when geometry is missing** (point-only or empty polygons).

### Unchanged
- WHO blue theme (`#0093D5`); Timeline Option 1.

### Verified
- Unit tests (map series + geoHasPolygons), eslint, `yarn build`.

## 2.0.0 — 2026-12-16

### Added (WHO EWAR gaps R1–R7 — see SPEC-WHO-GAPS-v2.0)
- **R1 Reporting-site KPIs:** enrolled sites + weekly reported/zero/missing; Dashboard → Reporting; `#/reporting-sites`.
- **R2 Full signal log:** deaths by age-sex; monitor/re-evaluate + re-verification date; Overview shows Table 17 fields.
- **R3 Three-pillar RA:** Hazard / Exposure / Context → overall characterization; Alert still needs intervention ack.
- **R4 Investigation + line list:** `#/investigation?signal=` from Alerts; Box 18 checklist, team, case-definition versions, line list + lab confirm; investigation ≤72h + lab ≤72h KPIs on Operational.
- **R5 Weekly epi bulletin pack:** Reports → bulletin includes site KPIs, alerts/outcomes, narrative slots (Table 24).
- **R6 Threshold epi curves:** Trends overlay of IBS absolute threshold; map choropleth kept where geometry exists.
- **R7 Definition libraries:** `#/definitions` case + EBS definitions + linked IBS rules.

### Out of scope
- **R8 Offline** — cancelled / not shipped (platform PWA deferred).
- Full Table 29 evaluation toolkit · contact-tracing product · scheduled public dissemination · MFA/encryption.

### Unchanged
- WHO blue theme; Timeline Option 1 craft.

### Verified
- Unit tests (site KPIs, investigation timers, pillars), eslint, `yarn build`.

## 1.9.1 — 2026-12-16

### Fixed (Timeline Option 1)
- **Calendar axis:** ticks show dates (`6 Dec`, `20 Dec`, `3 Jan`); `D+` kept as secondary line under each tick / in tooltips.
- **Scale:** axis spans emergence → today (or last ERA), including multi-month signals (no longer clamped to ~D0–D16 / 60d).
- **Taller chart** with left-gutter window labels — short Notification ≤1 day bars no longer clip title text inside the pill.
- **Collision-safe milestones:** up to 3 staggered rows; tip-only dots when markers are &lt; ~40px apart.

### Unchanged
- WHO blue theme; Option 1 craft (windows above spine, dots on line, ERA grouping).

### Verified
- Unit tests (axis dates, 2-month scale, tip-only layout), eslint, `yarn build`.

## 1.9.0 — 2026-12-16

### Added (P2)
- **Conversion funnel** Dashboard tab: Signal → verified Event → Alert → Response closed KPIs, rates, bar funnel; exits (monitoring / discarded).
- **Source usefulness** and **hazard × geography** tables on the funnel tab (alert yield by source; top-40 hazard×OU heat counts).
- **EBS triage inbox** (`#/triage`) — first-class RAW/TRIAGE screen for event-based (non-IBS) signals.
- **IBS threshold library** (`#/ibs`) — first-class read of IBS rules (threshold → Signal, not Alert) with link to Admin edit/scan and IBS-origin queues.
- **Cases lab chips** — filter registry by PENDING / POSITIVE / NEGATIVE / INCONCLUSIVE.
- **EWAR bulletin** report template (`bulletin`) — staff narrative draft (not public automation).
- Queues deep-links: `?origin=IBS`, `?queue=qTriage`.

### Unchanged
- WHO blue theme; Timeline Option 1 craft (no visual change unless a bugfix was needed — none this release).

### Deferred
- Offline sync; full bulletin automation/scheduling; map-based hazard×geo choropleth; deeper lab program linkage beyond registry chips; Cases↔signal bi-directional enrichment beyond current link field.

### Verified
- Unit tests (funnel + source usefulness), eslint, `yarn build`.

## 1.8.0 — 2026-12-16

### Changed
- **Theme:** WHO institutional blue chrome (`#0093D5` header / sidebar accents); white surfaces; dark slate text; semantic red/amber/green for risk & SLA (replaces MoH green).
- **Timeline Option 1:** Clean 7-1-7 chart — human window labels only (never hex), two-row staggered labels under dots, same-day ERAs grouped (`ERA 1–3`), dashed Today, hover/click; milestone table secondary/collapsed.
- **P0 WHO gates:** Alert only with intervention acknowledgement + ≥1 action; discard/monitor vocabulary on triage/verify/risk decisions; Signal→Event→Alert copy aligned.
- **P1:** WHO signal-log fields on verify + Overview (start/end, age-sex counts, exposures, rationale, alert decision); Dashboard Operational KPI strip (% verified ≤48h, risk assessed ≤48h after verification, investigations ≤72h); weekly epi summary CSV export.

### Deferred (P2 / later)
- Conversion funnel screen, IBS threshold library as first-class UI, EBS triage inbox, bulletin automation, offline sync, deeper Cases/lab linkage.

### Verified
- Unit tests (717 craft, WHO KPIs), eslint, `yarn build`.

## 1.7.9 — 2026-12-16

### Changed
- **Timeline**: replaced pill calendar with approved **7-1-7 idea** chart — D0…Dn ticks every 2 days, thin gray spine, stacked translucent Detection (rose) / Notification (amber) / Response (lavender) windows above the line, colored dots on the spine with staggered labels below (Emergence gray, Detected red, Notified orange, same-day ERAs grouped purple), dashed blue today marker. Hover detail; click → 7-1-7 / Notify / Early actions. Compact milestone table kept above the chart.

### Verified
- Unit tests (ERA grouping, window lanes), eslint, `yarn build`.

## 1.7.8 — 2026-12-16

### Changed
- **Timeline vs reference**: Datetime / Checkpoint Name table headers + Timeline title; Today label left of red line; Risk Assessment tone orange (green/blue/orange match).

### Verified
- Unit tests, eslint, `yarn build`.

## 1.7.7 — 2026-12-16

### Changed
- **Timeline tab**: replaced overlapping 7-1-7 dot chart with reference UX — chronological checkpoint list (datetime + colored status dot) above a calendar **TIMELINE** of stacked colored pills, weekly date axis, red Today line, dashed connectors. Click row/pill → matching EWAR step or history.
- Removed redundant crowded EWAR chip rail + dense activity stack from Timeline (chart + checkpoint list only).

### Verified
- Unit tests (checkpoint model / same-day stack), eslint 0 errors, `yarn build`.

## 1.7.6 — 2026-12-16

### Changed
- **7-1-7 chart**: collision-aware milestone labels (stagger above/below; tooltip-only when too tight); short ticks; window labels only in legend.
- **Lifecycle strip**: wider steps, wrapping labels, no label/dot overlap on Complete.
- **Timeline density**: EWAR steps collapsed to compact chips under the chart (not a second full list).

### Verified
- Unit tests (label layout), eslint 0 errors, `yarn build`.

## 1.7.5 — 2026-12-15

### Changed
- **Timeline tab**: interactive **7-1-7 timeline chart** (day axis D0…Dn, shaded Detection/Notification/Response windows, milestone dots, today marker) as the centerpiece; hover tooltips; click dots → 7-1-7 / Early actions / Notify. EWAR milestone list kept secondary.

### Verified
- Unit tests (chart model), eslint 0 errors, `yarn build`.

## 1.7.4 — 2026-12-15

### Changed
- **Timeline tab interactive**: WHO EWAR milestone list (done / current / ready / locked) uses the same lifecycle action rules as the strip; completed steps open history tabs; activity rows jump to the matching form or tab when allowed.

### Verified
- Unit tests, eslint 0 errors, `yarn build`.

## 1.7.3 — 2026-12-15

### Changed
- **Operable WHO EWAR workflow** on signal detail: clickable lifecycle strip + Next-step actions for Detection→Triage→Signal→Verification→Event→Risk assessment→Alert→Response→Complete/AAR.
- **Alert phase** keyed to EARLY_ACTION (not bare `notifiedAt`); triage no longer sets `notifiedAt`; Issue Alert sets it at RA→EARLY_ACTION.
- Response actions update `responseStartAt` / `responseDoneAt`; Mark complete + Record AAR on ActionBar.
- Alerts page unchanged rule: Alert-phase records only.

### Verified
- Unit tests (lifecycle actions), eslint 0 errors, `yarn build`.

## 1.7.2 — 2026-12-15

### Changed
- **Authoritative WHO brochure** (*Detect earlier to better protect*, 2015) cited in SPEC; definitions corrected:
  Detection (raw IBS/EBS) → Triage → **Signal** → Verification → **Event** → Risk assessment → **Alert** → Response (+ Communication).
- Clarifies product **Monitoring** (event under observation) ≠ WHO system M&E bar; Complete/AAR = operational close.
- Lifecycle strip tooltips carry WHO step intent; Help / Alerts copy updated.

### Verified
- Unit tests, eslint 0 errors, `yarn build`.

## 1.7.1 — 2026-12-15

### Changed
- **Signal / Event / Alert** aligned to WHO EWAR & PHI: Signal (detection→verification) → Event (risk assessment, monitoring) → Alert (issued→response→complete→AAR). Alert is not a synonym for Signal.
- **Alerts** page now lists public-health Alert-phase records only (early action / notified). SLA overdue and IBS thresholds stay on Signals queues.
- Signal detail: **lifecycle strip** matching the MoH timeline (Signal / Event / Alert brackets).
- Alert statuses: Issued, Acknowledged, Escalated, Response, Complete, AAR, Dismissed.
- SPEC: brief WHO citations (EWAR operational guide, EWR/EBS, QIRA/PHI, 7-1-7, PHEOC).

### Verified
- Unit tests (alerts + lifecycle), eslint, `yarn build`.

## 1.7.0 — 2026-12-15

### Added
- **Alerts** page (`#/alerts`): derived from SLA overdue + IBS signals; acknowledge / escalate / resolve via dataStore `alerts` overrides. Requires **SIG - Alerts operators** (`Xh7Eh4LWmcK`) or managers/admins/triage (`can('alerts')`).
- **Trend Analysis** page (`#/trends`): signals over time, by hazard group, by region (map or bars); filter prefs in dataStore `trends-prefs`.
- **Cases** tracker program **Signal cases** + Cases page (`#/cases`): TEIs usable from Tracker Capture and the app. Sync from signal case counts; link via attributes + relationship.

### Metadata (Install / update)
| Object | UID |
| --- | --- |
| Cases program | `KYk3OLY4a7r` |
| Cases TET | `cijBMJlezI2` |
| Case registration stage | `Hy059osA8dE` |
| Attr Case ID | `Cqy4nr2ojeZ` |
| Attr Linked signal key | `POJlxIQ8e9B` |
| Attr Linked signal TEI | `s9N3rlEILSF` |
| Attr Case hazard | `YPmZcNlhS9d` |
| Attr Case onset | `AQAIvgyMlYj` |
| Attr Case location | `XPbYiryNGz9` |
| DE Case classification | `hm8N46ymNPe` |
| DE Case outcome | `CQHeuMTEU7E` |
| DE Lab result | `tRy1NUFH57d` |
| Rel Case → Signal | `CO5SxG1MHYQ` |
| UG Alerts operators | `Xh7Eh4LWmcK` |

Setup assigns both Signal + Cases programs to all OUs and can join the Alerts operators group.

### Verified
- Unit tests, eslint 0 errors, `yarn build`.

### Not verified live
- play.hispmena.org/nut after metadata install.

## 1.6.3 — 2026-12-15

### Changed
- **MoH layout chrome**: green in-app header + left sidebar nav (Signals, New signal, Dashboard, Reports, Configuration, Setup, Help). Matches Saudi MoH Signal Surveillance pattern inside the DHIS2 app.
- **Simpler Signals filters**: primary row is Search / Stage / Risk / From / To + Clear; Hazard group, Region and other fields under More filters. Quiet queue strip below filters.
- **Calmer table/board**: stage/risk/SLA as coloured text (no pill fills); List rows airier; Board wider columns, plain stage labels, fewer badges on cards.
- Behaviour/APIs unchanged from 1.5.0.

### Verified
- Unit tests, eslint 0 errors, `yarn build`.

### Not verified live
- play.hispmena.org/nut visual QA after upload.

## 1.6.2 — 2026-12-15

### Changed
- **Calm Signals UI** (MoH / modern chat-UI clarity): larger page title, more whitespace, softer surfaces and borders; quieter queue chips (underline selected, not solid teal fill); roomier List rows; Board columns with softer grey wells and airier cards.
- **Less badge noise**: stage/risk/SLA use light tints + coloured text (Very high/High as text weight, not solid fills); List key tags reduced to Possible duplicate / Historical only; SLA icon only when overdue.
- Light Dashboard/Reports chrome alignment (softer cards, filter padding, KPI spacing). Keeps DHIS2 teal; no purple gradients / glass / fashion fonts. Behaviour unchanged from 1.5.0.

### Verified
- Unit tests, eslint 0 errors, `yarn build`.

### Not verified live
- play.hispmena.org/nut visual QA after upload.

## 1.6.1 — 2026-12-15

### Changed
- **DHIS2 polished UI (mood C)**: moved away from the 1.6.0 fashion/SaaS skin (IBM Plex, soft gradients, glass, motion flourishes) back to native DHIS2 chrome — flat grey100 shell, solid white header, teal `#147e77` accents, 3px radii aligned with `@dhis2/ui`.
- Kept useful 1.6.0 structure: secondary queue chips under **More**, Board overdue-first + risk left stripes, Map legend panel, clearer filter card, stronger badge/SLA/risk contrast on dense List/Board tables.
- Spacing and chip density tightened for scanability without changing tracker/API behaviour from 1.5.0.

### Verified
- Unit tests, eslint 0 errors, `yarn build`.

### Not verified live
- play.hispmena.org/nut visual QA after upload.

## 1.6.0 — 2026-12-15

### Changed
- Whole-app UI refresh experiment (operations console / fashion skin). Superseded visually by **1.6.1** DHIS2 polished direction; structural Signals improvements retained.

## 1.5.0 — 2026-12-15

### Fixed
- **Reports → QIRA / EAR / signal summary**: selected Signal now drives the preview. Builders were still reading the unused module-level `R.sig` while React passed filter state as `f` — preview stayed on “Select a signal above.” `buildReport` syncs state into `R`, and ear / signal / qira / synthesis / AI notes read from the passed filters.
- **Operational / Risk badges**: SLA pills use duration / red **Overdue …** (never bare “ok”); stage and risk keep coloured legacy pills; Risk register Open/Closed use `status-open` / `status-closed`; risk row left stripes thickened via inset shadow; `legacy-styles.css` bundled from `App.jsx` so badges do not depend on async `public/styles.css` injection. Queues board/table use `SlaBadge` too.
- **Signals → Map**: missing CSS module rules left the Leaflet canvas at 0 height and concatenated the stage legend into one string (`RawTriageVerification…`). Map canvas is 560px with a flex legend; Leaflet `invalidateSize` after layout.
- **Signals → Board / List**: board Kanban layout + stage-coloured card stripes; List key column shows EIOS/IBS origin chips, Possible duplicate, and Historical badges; stage icons + coloured risk/SLA pills; Very high risk pill uses solid red/white for scanability.

### Verified
- Unit tests (incl. report filter binding), eslint 0 errors, `yarn build`.

### Not verified live
- play.hispmena.org/nut after redeploy.

## 1.4.9 — 2026-12-15

### Fixed
- **Dashboard → 7-1-7 performance**: legacy parity — coloured Total events / complete 7-1-7 data / EAR review tiles; Detection/Notification/Response/All-targets met cards + % bar chart + medians line; Trends in 7-1-7 performance; KPI indicator table (complete data, full target, EAR, corrective, YoY) with CSV; Event timeliness grid (Occurred, Detect, Notify, ERA1–7, Respond) with green/orange/red/grey/purple cells, legend, and Events/Bottlenecks/Enablers/Corrective export buttons.

### Verified
- Unit tests, eslint 0 errors, `yarn build`.

### Not verified live
- play.hispmena.org/nut after redeploy.

## 1.4.8 — 2026-12-15

### Fixed
- **Dashboard tab routing**: replaced DHIS2 `TabBar` with URL-driven `NavLink` tabs so the underlined tab always matches the rendered panel (Risk register no longer shows Operational body). Unknown tab ids redirect to Overview; panel remounts with `key={tab}`.
- **SLA badges**: new `SlaBadge(sig)` matches legacy duration / red **Overdue …** labels and never renders bare “ok”; `stageClock` ignores invalid dates (NaN remaining).

### Verified
- Unit tests (incl. `resolveDashboardTab`), eslint 0 errors, `yarn build`.

### Not verified live
- play.hispmena.org/nut after redeploy.

## 1.4.7 — 2026-12-15

### Fixed
- **Maps**: `loadGeo` no longer treats Point-only `organisationUnits.geometry` as success (that skipped `/geoFeatures` and left choropleths empty). Only Polygon/MultiPolygon count; empty message no longer says “Try Map level = Region” when already on Region; `polygonsForLevel` falls back to any polygon level.
- **By hazard**: “Signals by hazard” lists only hazards with signals (sorted); “Full 7-1-7 met by hazard group” draws coloured bars for groups with events even when `full.n` is still 0.
- **Operational / Overview badges**: stage and risk use legacy coloured `.badge` pills; SLA shows duration / red **Overdue …** (not bare “ok”) via `slaClockLabel`.
- **Overview overdue table**: stage chips, owner, and overdue SLA badges match expected layout.

### Verified
- Unit tests (map polygons, tabHelpers), eslint, `yarn build`.

### Not verified live
- play.hispmena.org/nut after redeploy (map still needs instance polygon geometry or geoFeatures).

## 1.4.6 — 2026-12-15

### Fixed
- **Visual parity (screenshot pairs)**: Operational incomplete-ERA table always shows headers + ERA chips / overdue day colouring; KPI cards use stage top-border accents; high-risk / upcoming reviews use coloured risk chips; filter blanks use visible `—` sentinels (Dashboard + Reports).
- **Maps**: `mapSvg` falls back to another OU level when the requested level has no polygons; empty maps still draw a colour-legend stub; Location shows the same empty-geometry help as Operational.
- Risk register rows keep left risk stripe + coloured risk chips; By hazard / Corrective / Bottlenecks structure from 1.4.5 retained.

### Verified
- Unit tests (incl. map level fallback), eslint 0 errors, `yarn build`.

### Not verified live
- play.hispmena.org/nut after redeploy (maps still need instance geometry / geoFeatures).

## 1.4.5 — 2026-12-15

### Fixed
- **Dashboard → By hazard**: “Signals by hazard” lists every hazard (zero-filled), sorted; “Full 7-1-7 met by hazard group” coloured bars when 7-1-7 data exists; PerfTables keep full columns with RAG percentage colouring; green CSV with full 13-column export.
- **Dashboard → Operational (PHEOC)**: 7 KPI cards (stages + Overdue now); open-signals map always shows risk legend (+ empty-geometry hint); high-risk / incomplete ERA / overdue CA rows use incident (hazard · region) cells, ERA chips, SLA/status badges.
- **Dashboard → Corrective actions**: coloured Immediate / Long-term summary panels (status counts + %, top priority, overdue); completed % and by-status charts; full immediate/long-term tables (interval chip, bottleneck, responsible, dates, status chip, ★) with green CSV.
- **Dashboard → Bottlenecks & enablers**: coloured total panels with per-interval counts; category charts; bottleneck themes donut; JEE bars; report tables (Created, Detected, Region, Interval chip, Category, JEE, ★) with green CSV.
- **Filter bar**: Refresh keeps ↻ icon; Reset; `—` blank options; Implementation status / 7-1-7 interval extras unchanged.

### Verified
- Package + app unit tests (incl. tabHelpers), eslint 0 errors, `yarn build`.

### Not verified live
- play.hispmena.org/nut screenshots after redeploy (expected UUID asset files were not present under `/home/ubuntu/.cursor/projects/agent/assets/`; parity driven from legacy `performance.js` + available By-hazard expected shot).

## 1.4.4 — 2026-12-15

### Fixed
- **Dashboard → People**: Closed column, median assessed time, workload chart, performance-by-source table, and CSV export (parity with legacy).
- **Dashboard filters**: `caStatus` is applied inside `scoped()` so corrective-action KPIs and lists respect Implementation status everywhere.
- **Dashboard → Overview / Operational**: excludes-historical note, incomplete ERA table columns, risk map legend, SLA tags on high-risk/upcoming reviews, overdue corrective section.
- **Admin**: confirmed 15 Configuration tabs match legacy (General → History).
- **Arabic i18n**: `ar-fill.js` (~481 keys) wired into `gen-i18n.mjs`; remaining English placeholders for sparse AR/AR2 keys filled so UI no longer falls back to English for those strings.

### Verified
- Package + app unit tests (incl. `scoped` caStatus), eslint, `yarn build`.

### Not verified live
- play.hispmena.org/nut after redeploy.

## 1.4.3 — 2026-12-15

### Fixed
- **Reports i18n**: regenerated en/fr/ar catalogs with **key-based** msgids (`tpl_executive`, `msgReceived`, …) so executive narrative, template names, filter labels (`verificationF`/`statusF`/`detectedFrom`), and **Draft with AI** resolve to real sentences instead of raw keys.
- **Dashboard → By location**: Indicator dropdown matches legacy metrics; default Region level; choropleth tries `organisationUnits.geometry` then `/geoFeatures`; clearer empty-map reason; full PerfTable + CSV; `—` blank filter options.
- **Dashboard → Risk register**: “Assessments by risk level” coloured bars; Register KPIs include Open; “Event risk assessment register” with version badges, hazard/location line, tool/decision labels, Open/Closed badges, QIRA report links, risk left-border stripes.
- Catalog coverage test fails when key-like `t()` calls lack a translated `en.pot` entry.

### Not verified live
- play.hispmena.org/nut map geometry / geoFeatures and full UI screenshots after redeploy.

## 1.4.2 — 2026-12-15

### Fixed
- Quiet metadata existence probes via `findById` / `exists` (`?filter=id:eq:UID`) so Setup readiness no longer 404s on the optional IBS dataset (`SD5Z07SJjxX`) or a missing program — DataEngine console noise removed.
- `loadSession` program check, Setup dataset check, IBS seed/admin load, and optional route credential reads updated.
- IBS aggregate dataset remains **optional** (instance-specific); readiness shows Problem until Configuration → IBS points at a real dataset — not shipped in app metadata.

### Verified
- Package + app tests, eslint (0 errors), `yarn build`.

### Not verified live
- Redeploy on play.hispmena.org/nut console after install.

## 1.4.1 — 2026-12-15

### Fixed
- DHIS2 **2.40** tracker GETs now send `ouMode` (and `orgUnitMode` for compatibility). `orgUnitMode` alone was ignored on 2.40.1 and caused `409 At least one organisation unit must be specified` after Install metadata.
- Shared `resolveTrackerOuScope` / `withTrackerOuScope` in `dhis2-tracker`: ACCESSIBLE when the user has search/capture OUs; `ALL` for superusers with none; skip + clear Setup guidance otherwise.
- Startup no longer hard-fails on tracker/OU errors — Setup and Help stay reachable; warning banner links to Setup → assign program / OUs.
- `loadSignals` / `loadSignal` / `loadStageEvents` / EIOS existing-query paths updated.

### Notes
- `logo_banner` 404 is **not** referenced by this app (instance branding / DHIS2 shell); no app asset to ship.

### Verified
- Package + app unit tests, eslint (0 errors), `yarn build`.

### Not verified live
- Click-through on play.hispmena.org/nut after redeploy.

## 1.4.0 — 2026-12-15

### Added
- Multi-package yarn workspace under `packages/*`: `dhis2-data`, `dhis2-tracker`, `dhis2-rules`, `dhis2-scoring`, `dhis2-notify`, `dhis2-report`, `dhis2-i18n-kit`, `dhis2-permissions`, `dhis2-ui-kit`, with `dhis2-app-kit` as umbrella re-export (v1.1.0).
- Each package has its own `package.json`, README (API + examples), and unit tests.
- Docs: [`docs/PACKAGES.md`](./docs/PACKAGES.md) overview and [`docs/USING-PACKAGES.md`](./docs/USING-PACKAGES.md) for new apps / publishing.
- Signal management app consumes packages via thin domain wrappers (no intentional behavior change).

### Changed
- App version **1.4.0**; kit umbrella **1.1.0**.

### Verified
- Package `node:test` suites, app Jest, eslint (touched), `yarn build`.

### Not verified live
- End-to-end click-through on a DHIS2 instance; publishing packages to a registry.

## 1.3.0 — 2026-12-15

### Added
- Full **Reports** suite matching legacy templates: executive, operational, synthesis, performance, EAR, signal summary, QIRA — with Print / PDF / Word / Booklet and optional AI draft notes.
- **Help & user guide** page (`#/help`) linked from the main menu.
- Shared **EmptyState** helper for empty/error/warning panels.
- Dashboard **PDF** export control.
- `peopleStats` / `metricValues` performance helpers in `domain/perf.js`.
- Regenerated platform i18n from legacy en/fr/ar dictionaries (~976 msgids).
- Unit tests for report catalogue and EmptyState.

### Fixed
- Setup **Install / update metadata** copy and enabled install action (parity with legacy).
- Queue chip styles, config/dashboard sub-tabs, signal popup form reachability from tabs/ActionBar.
- Role soft-gates so Setup remains reachable to join Signal groups.

### Verified
- `yarn eslint` (touched files), `yarn test`, `yarn build` green.
- Built zip embeds Setup + Reports + Help strings.

### Not verified live
- End-to-end click-through on a DHIS2 instance (Playwright login to play.im.dhis2.org succeeded; App Management upload timed out / was not completed in this run).
- Full Report template rasterization against real signal data on a server.

## 1.2.2
- Setup Install / update metadata parity; menu/tab/popup wiring; managers configure soft-role.

## 1.2.1
- Main menu via CSS modules; configuration sub-tab labels.

## 1.2.0
- Initial DHIS2 App Platform React rewrite with `dhis2-app-kit` workspace library.
