# Signal Management for DHIS2: configuration guide

This guide is for DHIS2 administrators and the people who set up the app for a country. It covers:

- installing the app and its metadata;
- giving users their roles;
- every tab of **Configuration**;
- the optional AI, open-source and EIOS integrations.

For day-to-day use, see the [User manual](user-manual.md).

## Contents

1. [Before you start](#1-before-you-start)
2. [Install the app and metadata](#2-install-the-app-and-metadata)
3. [Users and roles](#3-users-and-roles)
4. [Configuration, tab by tab](#4-configuration-tab-by-tab)
5. [AI enrichment and open sources](#5-ai-enrichment-and-open-sources)
6. [EIOS connector](#6-eios-connector)
7. [Go-live checklist](#7-go-live-checklist)
8. [Backup, history and troubleshooting](#8-backup-history-and-troubleshooting)

---

## 1. Before you start

| Requirement | Why |
|---|---|
| DHIS2 2.41 or later (tested on 2.43) | Tracker API, data store and routes |
| A superuser, or a user with metadata import rights | One-time metadata install |
| An organisation unit hierarchy with boundaries (coordinates) | Location picker, maps and duplicate detection |
| SMTP configured in **System Settings → Email** | Email notifications |
| An aggregate weekly data set (optional) | IBS threshold rules, for example EWARN |
| A server that can run Node.js 18+ (optional) | EIOS connector |

Decide these before configuring:
- the country code used in signal keys (e.g. `DJ`);
- which org unit level counts as the "same area" for duplicates;
- the user groups for each person;
- who receives which notifications.

## 2. Install the app and metadata

1. **Install the app.**
   - From the DHIS2 App Hub: **App Management → App Hub → Signal management**.
   - Or install the zip manually: **App Management → Manual install**. Build the zip with `npm run build`, or download it from the repository releases.
2. **Open the app and go to Setup.**
3. **Click Install / update metadata.** This imports `src/metadata.json`; the same file is in [`metadata/`](../metadata/). The import:
   - uses the fixed UIDs in the file;
   - assigns the program to all organisation units;
   - adds you to the managers and admins groups;
   - saves the default configuration and seeds IBS rules from the data set.

   It is safe to run again after an upgrade: it updates in place and keeps data.

   It also applies the access rules: data store and route sharing. When upgrading from 1.2.x, it first moves reporter details and the content of restricted signals into the **Restricted details** stage.
4. **Check the Readiness check.** Every line should show **OK**:
   - program installed;
   - configuration saved;
   - program assigned to org units;
   - you belong to a signal user group;
   - email server configured;
   - aggregate data for threshold rules found;
   - IBS rules present.
5. **Send a test email** from **Setup** to check SMTP.

**Other Setup buttons:**
- **Assign program to all org units:** use it after adding new org units.
- **Apply access rules:** re-applies the data store and route sharing, for example after the EIOS connector user has run for the first time.
- **Add me to the managers and admins groups.**

![Setup and readiness](screenshots/setup.jpg)

### Coming from version 1.3.0

Since version 1.4.0 the app uses its own program, user groups, settings and connections. The earlier ones stay as they are, and another app can keep using them. After installing:

1. Run **Setup → Install / update metadata**, then **Assign program to all org units**.
2. Add the users to the **Signal app - …** groups. Membership of the earlier SIG groups does not carry over.
3. Optional: **Setup → Copy signals from the earlier program**. **Check what would be copied** changes nothing and shows the numbers. The copy only reads the earlier program, and running it again skips the signals already copied. It can copy the settings too; automatic notifications and the EIOS import are then off until you turn them on.
4. Review what the copy could not decide: tasks listed under **Unlinked actions**, and early response dates that an earlier version had set automatically. Those rows wait for review, with the saved date shown.
5. Set up the AI and open-source connections again: each app has its own, and the keys cannot be read back.
6. Update the EIOS connector if you use it (see its README).

### What the metadata creates

| Object | Count | Notes |
|---|---|---|
| Tracked entity type | 1 | *Signal* |
| Tracker program | 1 | *Signal app (all-hazard, 7-1-7)*, UID `qxyOBAhonfI` |
| Program stages | 15 | Intake, Source report, **Restricted details**, IBS trigger, Triage, Verification, Risk assessment, Early action, Closure, Workflow log, 7-1-7 record, 7-1-7 bottleneck / enabler, 7-1-7 corrective action, Open-source enrichment, Notification log |
| Tracked entity attributes | 35 | Key, title, stage, hazard, risk, owner, dates, origin system, external ID (unique)… |
| Data elements | 137 | Stage data |
| Option sets / options | 27 / 186 | Hazards, stages, outcomes, 7-1-7 statuses… |
| Relationship types | 2 | *is duplicate of*, *is related to* |
| User groups | 6 | See [Users and roles](#3-users-and-roles) |
| Program indicators | 8 | Signals received, verified true, 7-1-7 detection, notification and response (with dates / met) |

The app also uses the data store namespace **`signal-app`**:

| Key | Holds |
|---|---|
| `config` | All settings on the Configuration page |
| `contacts` | Contacts, and addresses typed into notification rules; closed to reporters and viewers |
| `config-history` | Previous versions of `config`, which can be restored |
| `notify-state` | Which overdue and task reminders were already sent |
| `ibs-state` | Result of the last threshold scan |
| `eios-state` | EIOS connector status and run history |

Each key has its own DHIS2 sharing: only **Signal app - Configuration admins** can change the configuration. The full access model, which DHIS2 enforces, is in [SECURITY.md](../SECURITY.md).

## 3. Users and roles

Roles come from membership of the six DHIS2 user groups. Each user's geography comes from their **data capture** and **search** organisation units.

| Group | Role in the app |
|---|---|
| Signal app - Signal reporters | Create signals; view dashboards |
| Signal app - Triage and verification | Triage, verify, assess, assign, notify; see confidential fields |
| Signal app - Risk assessors and response | Assess risk, record early response actions, add and assign tasks, close, notify; see confidential fields |
| Signal app - Signal managers | All of the above, plus reopen, admin close and threshold scans |
| Signal app - Signal viewers | Dashboards and reports only |
| Signal app - Configuration admins | Configuration and Setup |

**Where to manage members:**
- in **Configuration → Users**: type a username and click **Add user to group**, or **Remove**;
- or in the DHIS2 **Users** app.

These roles are enforced by DHIS2 sharing on the program stages, data store entries and routes, not only by the app; see [SECURITY.md](../SECURITY.md). In particular:
- reporter details, and the title and report of restricted or confidential signals, are readable only by the triage, risk assessor and manager groups;
- only configuration admins can save the configuration or change user group membership.

Each user also needs:
- to assign tasks by email: the DHIS2 authorities `F_SEND_EMAIL` and `F_USER_VIEW`. Without them the assignment is kept and the person gets a DHIS2 message instead;
- an email address in their DHIS2 profile to receive email (the Users tab shows *no email* when it is missing);
- the **Signal management** app in a user role.

**Service account for the EIOS connector.** Give it only what it needs: the reporter group, plus read and write on the `signal-app` data store namespace and access to the **Signal management** app in a user role. Use the national org unit for data capture.

![Users](screenshots/config-users.jpg)

## 4. Configuration, tab by tab

Open **Configuration**. Changes are kept in a draft until you click **Save** at the top right. **Cancel** discards them. Every save is recorded in **History**.

### General

| Setting | Meaning | Example |
|---|---|---|
| Country code (for signal keys) | Prefix of every key: `SIG-<code>-<date>-<random>` | `DJ` |
| Display time zone | Time zone for dates on screen and in reports | `Africa/Djibouti` |
| Neighbouring countries | Used to look for cross-border events during enrichment | `Ethiopia, Somalia` |
| Map tile server | Background map called by the browser; empty shows only the boundaries | OpenStreetMap |
| Default language | English, French or Arabic | English |
| Official channels | Channels where the receipt time counts as the 7-1-7 *notification* time | Health facility, Hotline, EIOS |
| Historical window (weeks) | IBS periods older than this are marked *historical* and excluded from timeliness | 4 |
| Duplicate window (days) | How far back to look for possible duplicates | 7 |
| Duplicate area | Org unit level that counts as "same area" | Level 2 (region) |
| Also compare description text | Adds text similarity to the duplicate check | On |
| Send automatic notifications | Master switch for the notification rules | On |
| Organisation name on reports / Email footer | Printed on reports and at the bottom of emails | Ministry of Health |

![General](screenshots/config-general.jpg)

### Hazards & sectors

- **Default lead sector per hazard group.** It fills the lead sector when a signal is created, for example Biological → Human health and Chemical → Environment.
- **Hazards.** Enable or disable each hazard in the built-in list (biological, chemical, radiological / nuclear, natural, technological, societal), or **+ Add hazard** with a code, group and label. Disabled hazards stay on old signals but can't be chosen for new ones.

![Hazards and sectors](screenshots/config-hazards.jpg)

### Timeliness

| Setting | Default | Used for |
|---|---|---|
| Emergence → detection (days) | 7 | 7-1-7 detection target |
| Detection → notification (hours) | 24 | 7-1-7 notification target |
| Notification → early response completed (days) | 7 | 7-1-7 response target |
| Receipt → triage (hours) | 24 | Stage clock in Raw |
| Triage → verification (hours) | 24 | Stage clock in Triage |
| Verification → risk assessment (hours) | 24 | Stage clock in Verification |
| Warn at (% of target) | 75 | When the clock turns amber |
| Default monitoring review (days) by risk | Low 7 · Moderate 3 · High 2 · Very high 1 | Next review date in Monitoring |

Keep the three 7-1-7 targets at 7, 24 h and 7 unless your country has adopted different ones.

![Timeliness](screenshots/config-timeliness.jpg)

### Signal definitions

These are the community and event definitions offered when reporting and triaging. Each has a code, a sector, and its text in English and French. Use **+ Add** and **Remove**, and edit the text in place. Keep the codes stable, because signals store the code.

![Signal definitions](screenshots/config-definitions.jpg)

### Threshold rules (IBS)

Rules raise signals from weekly aggregate data. The app creates **one signal per rule, org unit and week**; running a scan again updates that signal instead of creating another.

| Column | Meaning |
|---|---|
| Enabled | Include the rule in scans |
| Rule name | Shown in the signal title |
| Data element | Aggregate data element to watch (the weekly suspected-case element) |
| Hazard | Hazard given to the signal |
| Threshold type | **Absolute count (≥ value)**, **Mean + n × SD of previous weeks**, or **% increase vs previous weeks average** |
| Value | The count, the number of SDs (n), or the % increase |
| Minimum cases | Weeks with fewer cases are ignored, which avoids alerts on very small numbers |
| Baseline weeks | Number of previous weeks used for the mean, SD or average (at least 3 for Mean + SD) |
| Org unit level | Level at which the data is checked (usually health facility or district) |

**Buttons:**
- **Defaults from dataset:** proposes rules from data element names (cholera, AWD, measles, meningitis…).
- **Weeks to scan:** how many recent weeks each scan checks.
- **Close historical periods automatically:** closes signals for weeks older than the historical window.
- **Preview (no changes):** shows what would be raised, without saving anything.
- **Run threshold scan now:** creates or updates signals.

Scans run when a manager or admin clicks **Run**. DHIS2 apps have no server timer, so agree a routine, for example every Monday after the data entry deadline.

**Suggested starting points:**
- **Absolute count ≥ 1** for immediately notifiable diseases: cholera, VHF, AFP, plague, diphtheria, rabies.
- **Mean + 2 SD over 8 weeks, minimum 5 cases** for endemic conditions: AWD, malaria, dengue, bloody diarrhoea.

![Threshold rules](screenshots/config-ibs.jpg)

### Risk tools

- **Tool (default):** **QIRA** (WHO quick initial risk assessment) or the **Basic 3-question** tool.
- **QIRA – Edit as JSON:** domains and questions in EN, FR and AR, with guiding questions, algorithm paths, skip logic, scoring rules and the predefined actions for each risk level.

  The shipped content follows the WHO QIRA flow but is marked **draft**. Check the scoring rules and actions against the WHO QIRA user manual before operational use.

  Edit carefully: the JSON must stay valid, and the question codes (Q1, Q2, S31…) are used by the scoring rules.

![Risk tools](screenshots/config-risk.jpg)

### 7-1-7

- **Related signals:** the look-back window in days, and the org unit level that counts as the same area for the **Similar signals** list.
- **Bottleneck and enabler taxonomy:** the 7-1-7 Alliance Annex A categories, each with a code, theme, bottleneck text, enabler text and JEE area.
  - Use **+ Add national category** for country-specific categories.
  - Map each national category to an Annex A category so results stay comparable across countries.
  - **Reset Annex A categories** restores the default list.

![7-1-7 settings](screenshots/config-717.jpg)

### Contacts

Contacts are people who receive notifications but have no DHIS2 account: other ministries, partners, focal points.

- Columns: name, email, phone, organisation, sector, level, role, language.
- **Import CSV / Export CSV:**
  - the columns are `name, email, phone, organisation, sector, level, role, language`;
  - existing contacts are matched by email;
  - sector uses codes (HUMAN, ANIMAL…) or labels.
- **Download a CSV template** gives an empty file with the right headers.

![Contacts](screenshots/config-contacts.jpg)

### Email templates

Templates have a name, a language, a subject and a rich-text HTML body. You can use bold, headings, lists, links and images by URL or upload, or edit the HTML source directly. **Insert field** adds placeholders:

`{{key}}` `{{hazard}}` `{{location}}` `{{stage}}` `{{risk}}` `{{decision}}` `{{owner}}` `{{title}}` `{{onset}}` `{{detected}}` `{{cases}}` `{{deaths}}` `{{reason}}` `{{user}}` `{{date}}` `{{link}}` `{{sectors}}`

`{{link}}` opens the signal in the app. Values are escaped, and HTML is sanitised: scripts and `javascript:` links are removed.

![Email templates](screenshots/config-templates.jpg)

### Notification rules

Each rule decides **when** to send **which template** to **whom**.

| Field | Options |
|---|---|
| When | Signal created · Signal enters stage (choose the stage) · Risk decision taken · Risk is high or very high · Signal becomes overdue |
| Template | One of the email templates |
| Recipients | User groups, manual contacts, registered users (usernames), other email addresses, and optionally the signal owner |
| Filters | Only some hazard groups; minimum risk |
| Also send to DHIS2 inbox | Copies the message to the DHIS2 messaging inbox |

**Default rules:**

| Trigger | Sent to |
|---|---|
| New signal | Triage and managers |
| Enters risk assessment | Assessors and managers |
| High risk | Managers and assessors |
| Overdue | Owner |

Overdue reminders are checked when a coordinator opens the app, again because DHIS2 apps have no server timer. Each signal is reminded once per stage.

![Notification rules](screenshots/config-notification-rules.jpg)

### AI, Sources and EIOS

These tabs are optional. They are described in sections [5](#5-ai-enrichment-and-open-sources) and [6](#6-eios-connector).

### Users

Manage membership of the six SIG user groups. See [section 3](#3-users-and-roles).

### History

This tab lists every saved configuration, with its date and user. **Restore** brings back an older version as a draft; click **Save** to apply it.

![History](screenshots/config-history.jpg)

## 5. AI enrichment and open sources

### AI (Configuration → AI)

AI summarises open-source results for a signal and drafts report narratives. All calls go through a **DHIS2 route**, so the browser never sees the API key.

1. Tick **Enable AI features**.
2. Choose a **Provider** and **Model**: DeepSeek, OpenAI, Anthropic Claude, Google Gemini, Mistral AI, Azure OpenAI, OpenRouter, Groq, Local – Ollama, Local – LM Studio / vLLM, or Other OpenAI-compatible. The endpoint URL fills in automatically; change it for Azure, local or custom servers.
3. Paste the **API key** and click **Save connection**.
   - The key is sent once to DHIS2 and stored in the route's authentication. It is never shown again and never saved in the app configuration.
   - Leave the field empty to keep the current key.
4. Click **Test**.

**Privacy options:**
- **Also share the signal title** (free text may contain names).
- **Allow enrichment of restricted / confidential signals.**
- **Run enrichment automatically when a signal is advanced at triage.**

By default the model only receives the hazard, place names, dates and counts.

**Route code (advanced)** points the app at an existing DHIS2 route. The default is `sig-ai`.

> **Important:** in DHIS2, updating a route without its secret erases the stored secret. Always change keys from this tab, which keeps them, and not by editing the route through the API.

For a local model, run Ollama or LM Studio on a server the DHIS2 server can reach, then choose that provider and set the endpoint URL.

![AI](screenshots/config-ai.jpg)

### Sources (Configuration → Sources)

These are the open sources searched during enrichment.

- **All sources** are reached server-side through DHIS2 routes; the browser never calls them: PubMed, WHO Disease Outbreak News, WHO EMRO and AFRO feeds, ECDC, Outbreak News Today, Bing News, Europe PMC, ReliefWeb, GDELT.

**After adding or changing sources**, click **Create / update connections**.

- **+ Add source:** any RSS feed, or a search URL with `{q}` for the query.
- **Restricted sources** (GPHIN, ProMED, EIOS search): set the API URL, then click **Credential** to store the account details in the route.
- **ReliefWeb** needs an approved `appname`.

![Sources](screenshots/config-sources.jpg)

## 6. EIOS connector

The connector imports articles pinned in EIOS as **Raw** signals, flagged **EIOS**.

- **Where it runs:** on a server (for example the HISP server), as a small Node.js script started every minute by cron or a systemd timer.
- **What it reads:** its settings (frequency, community, boards, org unit) from DHIS2, so they are changed in the app and never on the server.
- **No duplicates:** each signal stores `EIOS-<article id>` in the **External ID** attribute, which DHIS2 keeps unique. An article is never imported twice, even if two runs overlap.

### In the app (Configuration → EIOS)

| Setting | Meaning |
|---|---|
| Import pinned EIOS articles as signals | Turns the import on |
| Pause import | Stops imports without losing settings |
| EIOS environment | Sandbox (testing) or Production |
| Refresh frequency | 5 min to 6 h, or *Manual only* (only **Sync now**) |
| EIOS community | Only articles pinned to boards of this community, e.g. `egypt_16` |
| Board IDs (optional) | Comma-separated; blank = every board of the community |
| Org unit for imported signals | Blank = national level |
| Hazard when not recognised | Used when EIOS categories and the title don't match a hazard |
| First import: days back | How far back the very first run reads |
| Re-check window (hours) | Each run re-reads this period before the last run, to catch late pins |
| Max new signals per run | Safety limit |
| Skip articles EIOS marks as duplicates | Skips EIOS duplicates of an article already imported |

**The status panel shows:**
- whether the connector is **Online**, with its last-seen time and version;
- the last and next run, and the total signals imported;
- a table of recent runs: pinned articles read, new signals, already imported, other community, EIOS duplicates, failed, and duration.

**Sync now** asks the connector to run within a minute. **View imported signals** opens the list filtered to EIOS.

![EIOS status](screenshots/config-eios-status.jpg)

![EIOS settings](screenshots/config-eios-settings.jpg)

### On the server

The full steps are in [`connector/README.md`](../connector/README.md). In short:

1. **Create the DHIS2 service user** (e.g. `eios-connector`), see [section 3](#3-users-and-roles), and generate a **Personal Access Token** for it.
2. **Install the connector.** Download `eios-connector.zip` from the EIOS tab (or build it with `npm run connector`) and unzip it into `/opt/eios-connector`. It needs Node.js 18 or later.
3. **Fill in the settings file:**
   - run `cp env.example .env`;
   - fill `DHIS2_URL`, `DHIS2_PAT`, `EIOS_TENANT_ID`, `EIOS_CLIENT_ID`, `EIOS_CLIENT_SECRET` and `EIOS_SCOPE`;
   - run `chmod 600 .env`.
4. **Test:**
   - `node eios-connector.mjs --check` tests the credentials;
   - `node eios-connector.mjs --dry-run --force` previews the import and writes nothing.
5. **Schedule it every minute**, by cron or systemd. The frequency set in the app decides when it actually imports.

   ```
   * * * * * cd /opt/eios-connector && /usr/bin/node eios-connector.mjs >> /var/log/eios-connector.log 2>&1
   ```

6. **Enable it in the app:** keep **Sandbox** first, check the imported signals, then switch to **Production** and **Save**.

> **Secrets:** the EIOS client secret and the DHIS2 token stay in `.env` on the server. They are never stored in DHIS2 or in this repository. If a secret is exposed, create a new one in Azure and delete the old one.

## 7. Go-live checklist

- [ ] Metadata installed; every **Setup** readiness line shows OK
- [ ] Country code, time zone, language and official channels set (**General**)
- [ ] Hazard list and lead sectors reviewed (**Hazards & sectors**)
- [ ] Timeliness targets confirmed (**Timeliness**)
- [ ] Signal definitions translated and validated (**Signal definitions**)
- [ ] IBS rules reviewed, previewed and run once (**Threshold rules**)
- [ ] QIRA scoring and actions checked against the WHO manual (**Risk tools**)
- [ ] National bottleneck categories mapped to Annex A (**7-1-7**)
- [ ] Contacts imported, templates translated, notification rules tested (**Contacts**, **Email templates**, **Notification rules**)
- [ ] Test email received (**Setup**)
- [ ] Users added to the Signal app groups, each with an email address (**Users**)
- [ ] Optional: AI connection tested, sources created, EIOS connector online
- [ ] Training signals created and removed, or marked with "TEST"

## 8. Backup, history and troubleshooting

**Backup:**
- Configuration lives in the data store `signal-app`. Export it with the **Data Store Manager** app before big changes.
- **Configuration → History** can restore any saved version.
- Signal data is ordinary tracker data. Back it up with your normal DHIS2 database backups.

| Problem | Check |
|---|---|
| "Program not installed" or empty app | Run **Setup → Install / update metadata** |
| Users can't see signals | User in a Signal app group, and the signal's org unit within the user's capture or search org units; program assigned to the org units |
| No emails | SMTP in System Settings; test email in Setup; the user has an email address; **Send automatic notifications** is on; the rule is enabled |
| A task shows *Not emailed* or *could not be sent* | The reason is on the task. Fix it, then click **Send again**; the assignment itself is already saved |
| Reminders arrive late | They are checked when someone in the triage, risk assessment or manager groups opens the app |
| IBS scan finds nothing | Data set and data element chosen, data entered for the week, minimum cases and baseline weeks not too strict; try **Preview** |
| AI test returns 401 | The key is wrong or was erased; paste it again in **Configuration → AI** and click **Save connection** |
| AI test returns 500 or times out | The provider is slow; the route timeout is set to 60 s when the connection is saved from this tab |
| EIOS shows *Not seen recently* | The cron or systemd timer isn't running on the server, or the server can't reach DHIS2; check the connector log |
| EIOS runs but imports nothing | The community or board IDs don't match, nothing was pinned since the last run, or the import is paused |
| Changes don't show after an app update | Reload the page with Ctrl+Shift+R |
