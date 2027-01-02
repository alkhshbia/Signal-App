# Signal Management for DHIS2: user manual

This manual is for people who report, triage, verify and assess signals or manage the response. For installation and settings, see the [Configuration guide](configuration-guide.md).

Screenshots come from the Djibouti pilot instance; the signals shown are test data.

## Contents

1. [Roles](#1-roles)
2. [Finding your way around](#2-finding-your-way-around)
3. [Reporting a new signal](#3-reporting-a-new-signal)
4. [Working a signal through the workflow](#4-working-a-signal-through-the-workflow)
5. [7-1-7 for an event](#5-7-1-7-for-an-event)
6. [Enrichment, timeline and related signals](#6-enrichment-timeline-and-related-signals)
7. [Notifications](#7-notifications)
8. [Dashboards](#8-dashboards)
9. [Reports](#9-reports)
10. [Signals from other systems (IBS and EIOS)](#10-signals-from-other-systems-ibs-and-eios)
11. [Tips and troubleshooting](#11-tips-and-troubleshooting)

---

## 1. Roles

What you can do depends on the DHIS2 user groups you belong to. Your geography comes from your DHIS2 organisation units: you see signals in your area and below.

| User group | Can |
|---|---|
| Signal app - Signal reporters | Create signals, view dashboards |
| Signal app - Triage and verification | Create, triage, verify, assess, assign, notify, see confidential fields |
| Signal app - Risk assessors and response | Create, assess risk, record early response actions, add and assign tasks, close, notify, see confidential fields |
| Signal app - Signal managers | Everything above, plus reopen, admin close and run threshold scans |
| Signal app - Signal viewers | Read-only dashboards and reports |
| Signal app - Configuration admins | Configuration and setup |

Superusers can do everything.

## 2. Finding your way around

The top bar has **Signals**, **My actions**, **+ New signal**, **Dashboard**, **Reports**, **Configuration** and **Setup**. The language selector at the top right switches between English, French and Arabic.

### Signals list, board and map

**Signals** opens on the queues:

- **All open**
- **Awaiting triage**, **Awaiting verification**, **Awaiting risk assessment**
- **Early action**, **Monitoring**
- **Overdue**, **Assigned to me**, **Unassigned**
- **Possible duplicates**
- **Recently closed (30 days)**, **All signals**

The number on each chip is how many signals it holds.

**Filters:**
- search box, hazard group, hazard, stage and date range;
- **+ More filters** adds risk, detection method, source channel and **origin system** (Manual, EIOS, IBS…).

**Views:**
- **List:** a table sorted by date received.
- **Board:** one column per stage.
- **Map:** signals placed on their location.

**Export CSV** downloads the current list.

Each row or card shows:
- the signal key, title, hazard and location;
- a badge for where the signal came from (**EIOS**, **IBS**);
- the risk level;
- the time left before the stage target (green, then amber, then red when overdue).

![Signals list](screenshots/signals-list.jpg)

![Signals board](screenshots/signals-board.jpg)

![Signals map](screenshots/signals-map.jpg)

## 3. Reporting a new signal

Click **+ New signal**. Required fields are marked `*`.

- **Source**: the channel the information came from (health facility, community, hotline, media, EIOS…). **Source reliability** is optional.
- **Hazard group** and **Hazard**: choose *Unknown / under assessment* if it is not clear yet.
- **Title**: a short summary, for example "5 cases of watery diarrhoea in Balbala".
- **What happened?**: the report as received. It is kept read-only as the original report.
- **Signal definition** (optional): the community or event definition the signal meets.
- **Location**: pick the org unit. Add a village or site in **Village, site or place detail**.
- **Dates**: give the **Date of onset** or the **Date detected by source**, or both. These feed the 7-1-7 detection interval.
- **Counts**: cases, deaths, people affected, animals affected and animal deaths.
- **Sectors involved**, **Lead sector** (defaults from the hazard group) and **Confidentiality level**.
- **Reporter details** are confidential. They are stored separately and only the triage, risk assessment and manager groups can read them.
- **Confidentiality level Restricted or Confidential:** the title and report are stored the same way. Other users see only a placeholder title, such as "Confidential signal – Cholera", plus the hazard, place, dates and counts.

Click **Create signal**. The app gives the signal a key such as `SIG-DJ-20261210-LTTZ7` and places it in **Raw**. It checks for possible duplicates (same hazard and area within the duplicate window). If notification rules exist, it sends the "signal created" notifications.

![New signal form](screenshots/new-signal.jpg)

## 4. Working a signal through the workflow

Each signal goes through these stages:

| Stage | What happens |
|---|---|
| Raw | Received, not yet looked at |
| Triage | Does it meet a signal definition, is it a duplicate, or should it be discarded? |
| Verification | Is it true? |
| Risk assessment | QIRA or the basic tool gives a risk level and a decision |
| Early action | Tasks are assigned and the seven early response actions are recorded, in the **7-1-7** tab |
| Monitoring | Reviewed at an interval that depends on the risk |
| Closed | Closed with a reason |

The header of a signal shows its key, stage, hazard, location, risk, owner, time left (SLA), lead sector and date received. The **Next step** buttons offer only the actions that make sense for the current stage and your role, for example:
- Triage signal, Verify, Assess risk, Add early action, Reassess risk, Close signal;
- Reassign, Send notification, Link related signal.

The tabs below the header hold everything recorded for the signal.

![Signal overview](screenshots/signal-overview.jpg)

### Triage

Choose an outcome:
- **Advance to verification**
- **Duplicate** of another signal (give its key)
- **Not relevant**
- **Needs more information**, with a follow-up due date
- **Data error (IBS)**, for threshold signals caused by a data entry mistake

Add the signal definition met, a discard reason when relevant, and any notes.

![Triage record](screenshots/signal-triage.jpg)

### Verification

Answer the three verification questions:
1. Is the signal true?
2. Is the source credible?
3. Does it meet a signal definition?

Then choose an outcome and record the method used (phone call, field visit, laboratory, official confirmation, cross-sector confirmation, data check or other).

| Outcome | Next |
|---|---|
| **Verified – true** | The signal becomes an **event**, counts in the 7-1-7 indicators, and moves on to risk assessment |
| **Not true / false alarm** | The signal is discarded |
| **Insufficient information** | A follow-up date is set |

### Risk assessment

**Assess risk** opens the risk tool. **QIRA** follows the WHO flow, in four domains:

1. **Exposure:** is further exposure likely?
2. **Severity:** skipped automatically when further exposure is unlikely.
3. **Spread and scale.**
4. **Capacity.**

For each question:
- answer Yes, No or Unknown, and write a rationale;
- the guiding questions and the algorithm path are shown beside it.

**The result:**
- The app computes a risk level. You confirm it, or override it with a justification.
- Then record your confidence, the decision (early action, monitor or close), the participating sectors and whether to consider IHR notification.

Every assessment is kept as a version in the **Risk register**.

![QIRA risk assessment](screenshots/qira-form.jpg)

![Risk assessment history](screenshots/signal-risk-history.jpg)

### Early action

Everything about the early response is in the **7-1-7** tab: see [7-1-7 for an event](#5-7-1-7-for-an-event). Old links to the Early Actions tab open it.

When you assess the risk for the first time, fill in **Initial assessment completed on** only if the epidemiological analysis and the initial risk assessment are complete. That date records ERA2. Later assessments never change it.

### Monitoring and closure

- **Monitoring:** the next review date follows the risk level (see *Timeliness* in the configuration guide).
- **Closing:** close a signal with a reason: event controlled, no further risk, transferred to event or incident management, false alarm, duplicate, data error or historical signal. Managers can reopen it, or close it administratively at any stage.

## 5. 7-1-7 for an event

The **7-1-7** tab follows the 7-1-7 Alliance and RTSL guidance. The three targets are:
- **Detection**: within 7 days of emergence.
- **Notification**: within 1 day of detection.
- **Early response completed**: within 7 days of notification.

**The four cards** show the days, the target and the result. The early response card also shows the progress and the deadline, for example "3 of 5 applicable actions achieved · Due 30 Dec".

| Early response | Meaning |
|---|---|
| In progress | Not finished, up to day 7 after the notification |
| Overdue | Not finished, and day 7 has passed |
| Met / Missed | All seven actions are reviewed: finished by day 7, or later |
| Not applicable | All seven actions are not applicable |
| Notification date missing | The days cannot be counted |

Days are calendar days and the same day counts as 0. An early response finished before the notification shows *Completed by notification* and counts as 0. **Full 7-1-7** is met only when all three targets are met; it lists known misses and missing data.

### Early response checklist

Each of the seven early response actions (ERA 1–7) has a row with its status, achievement date, responsible people and open tasks. **Details** shows its tasks and the records behind it.

- **Pending review:** nobody has decided yet. The result is not final while a row is pending.
- **Applicable and open:** it is needed and not achieved yet.
- **Achieved:** click **Record achievement** and enter the day it really happened. You can link a task or an assessment, or add a note.
- **Not applicable:** needs a reason.

Finishing a task never marks an action as achieved. In particular, collecting a sample is not laboratory confirmation (ERA3). Changing or reopening a recorded action needs a reason, and every change is in the history.

### Tasks

**Add early action**, at the top or from a row, records the action type, description, the early response action it supports, the assignee, the due date, the team and the sector. The early response action is suggested from the type. Tasks with no link are listed under **Unlinked actions**.

- **Assignee:** one DHIS2 user. They get one email when the task is assigned to them, with a link to it. If the email cannot be sent, the assignment is kept and the reason shows on the task, with **Send again**.
- **Status:** Planned, In progress, Blocked (what blocks it and the next step) or Completed (the date and the outcome).
- **Reopening** a completed task needs a reason, from the signal owner or a manager.
- **Reminders** go to the assignee when a task is due soon and when it becomes overdue. The signal owner is told when a task becomes overdue or blocked.

**My actions** lists your open tasks across signals: overdue first, then due soon, then blocked. If you own signals, it also shows their tasks without an assignee and the ones that need follow-up.

### Milestones, bottlenecks and review

- The **milestones**: emergence (onset), detected, notified (district, regional or national) and early response completed. Each has a date, a narrative and the source of the date.
- **Bottlenecks** and **enablers**: a description, the interval they affected and a category from the Annex A taxonomy (mapped to JEE areas). One that affected the early response can be linked to an early response action and a task. Star the most important ones.
- **Corrective actions** for each bottleneck: immediate or long-term, responsible person and institution, dates, and status.
- The **early action review**: whether a review was held, and when.

Changes are written to the signal's audit log.

![7-1-7 tab](screenshots/signal-717.jpg)

## 6. Enrichment, timeline and related signals

### Enrichment

The **Enrichment** tab searches open sources for the signal's hazard and area: PubMed, WHO Disease Outbreak News, WHO regional feeds, ECDC, outbreak news and media. It can then ask the AI model to summarise what is relevant.

- **Search sources and summarise with AI** does both; **Search sources only** skips the AI.
- **What is shared** (open the 🔒 line to see the details):
  - only the hazard, place names, dates and counts;
  - the title only if the administrator allowed it;
  - confidential signals are never shared unless allowed.
- **The AI summary** has numbered citations to the sources found, plus context, considerations for QIRA, suggested actions, cross-border notes and a confidence level. **Always verify AI output before using it.**
- **Add as source** attaches a search result to the signal.

![Enrichment](screenshots/signal-enrichment.jpg)

### Timeline

The **Timeline** tab draws the 7-1-7 milestones on a day axis, with the target windows shaded. Below it is the activity feed, grouped by day. Filter it by workflow, risk, messages, enrichment, actions, 7-1-7, review or links.

![Timeline](screenshots/signal-timeline.jpg)

### Related signals

**Related** lists linked signals. To link one, type its key and choose **Related to** or **Duplicate of**.

**Similar signals** are found automatically: same hazard or hazard group, same area, detected within 7 days. Link them with one click.

![Related signals](screenshots/signal-related.jpg)

## 7. Notifications

**Send notification** opens a message editor:
- start from a template (placeholders such as `{{key}}`, `{{hazard}}` and `{{location}}` are filled in);
- format with bold, lists and links, and add images by URL or upload.

**Recipients** can be:
- DHIS2 user groups or registered users;
- manual contacts (people without a DHIS2 account);
- other email addresses.

Messages go by email (SMTP must be configured) and, optionally, to the DHIS2 inbox. Each message sent is recorded in the **Notifications** tab.

Automatic notifications are sent by the rules described in the configuration guide: signal created, signal enters a stage, risk decision taken, risk is high or very high, signal becomes overdue.

## 8. Dashboards

**Dashboard** has nine tabs. All share the filters:
- region, hazard group, hazard;
- verification status, status, and detection date range.

**PDF** exports the current tab, and **Reports** opens the report builder.

| Tab | Shows |
|---|---|
| Overview | Signals received, open, overdue, verified true, discarded; 7-1-7 timeliness; signals by stage, hazard group, source channel and origin system |
| 7-1-7 performance | Events, completeness, share meeting each target, medians, trends, KPI table |
| Bottlenecks & enablers | Totals by interval, categories, themes, JEE areas, report table |
| Corrective actions | Immediate and long-term actions by status, overdue, completion |
| Operational (PHEOC) | Open signals by stage, map, open high and very high risk signals |
| By hazard | Signals by hazard, 7-1-7 by hazard group, performance table |
| By location | Choropleth map by region or district for a chosen indicator, performance table |
| By people | Actions per user, median times, workload, performance by source channel |
| Risk register | Assessments by risk level, register of every assessment version with a report link |

Tables can be exported to CSV.

![Dashboard overview](screenshots/dashboard-overview.jpg)

![7-1-7 performance](screenshots/dashboard-717.jpg)

![Bottlenecks and enablers](screenshots/dashboard-bottlenecks.jpg)

![Corrective actions](screenshots/dashboard-corrective.jpg)

![Operational (PHEOC)](screenshots/dashboard-operational.jpg)

![By hazard](screenshots/dashboard-hazard.jpg)

![By location](screenshots/dashboard-location.jpg)

![By people](screenshots/dashboard-people.jpg)

![Risk register](screenshots/dashboard-risk-register.jpg)

## 9. Reports

**Reports** builds printable documents from the same filters. The templates are:

| Template | Content |
|---|---|
| Executive report | Key messages, headline numbers, 7-1-7 performance, map, top hazards and risks |
| Operational summary | Open signals by stage, overdue items, high-risk events and actions |
| 7-1-7 synthesis report | 7-1-7 synthesis for the incidents you select |
| Performance: hazard, location and people | 7-1-7 and benchmark indicators by hazard, location and people, with maps |
| Early action review | 7-1-7 review for one event |
| Signal report | Full record of one signal |
| QIRA report | One risk assessment |

**Output options:**
- **Print**, **PDF** or **Word** (.docx);
- **Booklet** combines several reports into one file;
- **Draft with AI** writes a first narrative from the figures, which you must check before sharing.

![Reports](screenshots/reports.jpg)

## 10. Signals from other systems (IBS and EIOS)

- **IBS threshold rules.** The app checks the weekly aggregate data (for example EWARN) against the threshold rules. It raises one signal per rule, org unit and week, with method *Indicator-based* and an **IBS** badge. Periods older than the historical window are marked *Historical*.
- **EIOS.** Articles pinned in EIOS are imported by the EIOS connector, which runs on a server. They arrive as **Raw** signals with an **EIOS** badge and keep:
  - the article link;
  - the EIOS boards it was pinned to, and the pin date;
  - the external ID `EIOS-<article id>`, which prevents the same article from being imported twice.

  Use **+ More filters → Origin system → EIOS**, or **Configuration → EIOS → View imported signals**, to list them.

Triage these signals the same way as any other.

## 11. Tips and troubleshooting

| Situation | What to do |
|---|---|
| A button is missing | Your user groups don't allow that action. Ask a configuration admin. |
| A signal shows a placeholder title and a 🔒 message | The signal is restricted, and your user groups can't read its details. |
| A signal you expect is not in the list | Check the filters and the selected queue, and that the signal is in your org units. |
| The 7-1-7 card says *Invalid* | A date is before the previous milestone. Correct it in **Edit milestones**. |
| Emails do not arrive | Ask the administrator to check **Setup → Email server configured** and send a test email. |
| The page looks out of date after an update | Reload with Ctrl+Shift+R (Cmd+Shift+R on Mac). |
