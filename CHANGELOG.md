# Changelog

## 2.3.0

This version continues the 1.x app. Versions 2.2.0 and 2.2.1 were a separate app under the same listing; 2.3.0 does not use their program or settings. It includes everything in 1.4.0 below, and these changes for the App Hub review:

- **Contacts are private.** The contact list and the addresses typed into notification rules are kept in their own data store key, `signal-app/contacts`, which reporters and viewers cannot read. The configuration history no longer holds them. Notifications triggered by someone without access go only to DHIS2 users and groups.
- **Reserved data store:** only users with access to the app can read or write the `signal-app` namespace.
- **AI:** no provider is chosen by default, and AI cannot be turned on until one is. A notice shows when requests go to a hosted provider. **Draft with AI** in Reports now leaves out restricted and confidential signals and withholds titles, unless an administrator allows them, as enrichment does.
- **External services:** the browser calls only the DHIS2 server and the map tile server, which can be changed or turned off. PubMed and WHO Disease Outbreak News now run through DHIS2 routes, like the other sources.
- **Neutral defaults:** no built-in country, time zone, neighbouring countries or data set. English is the default language, with English email templates and French copies.
- **Upgrading from 1.4.0:** run **Setup → Install / update metadata** or **Apply access rules** once to move the contacts, and **Configuration → Open sources → Create connections** for PubMed and WHO Disease Outbreak News. Saved settings are kept. The user of the EIOS connector needs access to the app.

## 1.4.0

- **One 7-1-7 tab.** Early Actions is merged into it. Old links open the checklist.
- **Early response checklist:** each of the seven actions is pending review, open, achieved (with the date it really happened) or not applicable (with a reason). Finishing a task, saving a draft or reassessing the risk never sets or changes a date. ERA2 is set only by the completion date stated in the first full assessment.
- **Early response result:** in progress, overdue, met, missed, not applicable, or notification date missing. The signal, dashboards, reports and exports use one calculation. Reports show open-overdue apart from completed-late.
- **Tasks:** a named DHIS2 assignee, a link to an early response action, blocked and completed details, reopening with a reason. The "Mandatory for early response" box is gone.
- **My actions**, one email per assignment, and reminders for tasks that are due soon, overdue or blocked.
- **Bottlenecks** can be linked to an early response action and a task.
- **Its own DHIS2 program**, user groups (`Signal app - …`), data store (`signal-app`) and routes (`sga-*`). The program of version 1.3.0 is never changed. Twelve repeated or unused fields are left out: 35 attributes and 137 data elements in all.
- **Setup → Copy signals from the earlier program** (optional, safe to run again). Dates that an earlier version set automatically wait for review.
- **EIOS connector:** must be updated to feed the new program.
- **Automatic checks:** `npm test`, and a browser run in `test/e2e/`.

## 1.3.0

Changes requested by the DHIS2 App Hub review.

- **Licence:** the app is now released under the BSD-3-Clause licence (`LICENSE`). The bundled libraries are listed in `THIRD_PARTY_NOTICES.md`; Leaflet's licence file was added.
- **Reporter details and restricted signals** are protected by DHIS2, not only hidden by the app:
  - a new **Restricted details** program stage holds them, readable only by the triage, risk assessment and manager groups;
  - reporters can write to it but not read it, and viewers have no access;
  - restricted and confidential signals keep only a placeholder title and report in the shared record.
- **Configuration** can now be changed only by **SIG - Configuration admins**, enforced by DHIS2 sharing on the data store entries:
  - the configuration history, reminder state, scan state and EIOS state each have their own rules;
  - the threshold-scan result moved out of the configuration into its own entry (`ibs-state`).
- **AI and open-source connections** (DHIS2 routes) can be used only by the triage, risk assessment and manager groups, and changed only by configuration admins.
- **Metadata sharing tightened:**
  - only configuration admins can edit the program, stages, relationship types and user groups;
  - signal managers can no longer change group membership;
  - the notification log is no longer readable by viewers.
- **Setup:**
  - **Install / update metadata** migrates existing signals and applies the access rules;
  - a new **Apply access rules** button re-applies only the sharing;
  - two new readiness checks report whether the protections are in place.
- **Saving without permission:** the app now shows a clear message when DHIS2 refuses a configuration save.
- **DHIS2 App Platform:** the app is now built with `@dhis2/cli-app-scripts` (`npm run build`), as the review recommended. The screens are unchanged and still don't use the DHIS2 UI library. Static files moved to `public/`.
- **EIOS connector:** unchanged. Version 1.2.x keeps working with this release.

See `SECURITY.md` for the full access model and its known limitations.

## 1.2.0

- EIOS connector: pinned articles imported as signals, with an origin flag and duplicate protection by article ID.

## 1.1.x

- AI enrichment and open sources, visual timeline, 7-1-7 module aligned with the RTSL guidance, performance dashboards, Word and PDF reports, CSV contacts, rich HTML messages, related signals.

## 1.0.0

- First version: event-based workflow, IBS threshold signals, dashboard, configuration, email notifications.
