# Changelog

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
