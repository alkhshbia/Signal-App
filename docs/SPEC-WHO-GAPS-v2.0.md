# SPEC — WHO EWAR remaining gaps (v2.0)

**App:** Signal Management DHIS2 · target **v2.0.0**  
**Baseline:** v1.9.1  
**Authority:** [WHO-CONSOLIDATED-GAPS.md](./WHO-CONSOLIDATED-GAPS.md) · WHO EWAR 2022  
**Theme:** Keep WHO blue (`#0093D5`).

---

## Goal

Close consolidated **must-have** gaps #1–8. **Offline (#9) is explicitly out of scope** (user decision 2026-12-16).

---

## Functional requirements

### R1 — Reporting-site KPIs (#1)
- Config: enrolled reporting sites (org units or site list in dataStore).
- Weekly submission record: reported / zero-report / missing / on-time flag.
- Dashboard strip: coverage %, completeness %, timeliness %, zero-report compliance.
- Routes: `#/dashboard/reporting` or Operational sub-section.

### R2 — Full signal log Table 17 (#2)
- Fields: reporter contact; cases/deaths by age-sex; verification start/end; outcome + rationale; discard / monitor / re-evaluate; anticipated re-verification date.
- Visible on Overview + Verification; editable by alert managers.

### R3 — Three-pillar risk assessment (#3)
- Hazard / Exposure / Context assessments + overall characterization.
- Gate: Alert still requires intervention decision after RA.

### R4 — Outbreak investigation + line list (#4–5)
- Alert-linked Investigation entity: 10-step checklist (WHO Box 18), team roster, outbreak case definition + version history.
- Line list linked to Cases TEIs / local rows; lab result + confirm timestamp.
- Persist `investigationStartedAt` → Operational KPI “Investigations ≤72h”.
- Lab confirm ≤72h KPI (monthly-capable).

### R5 — Weekly epi bulletin pack (#6)
- One export (CSV/HTML/PDF-lite): site KPIs + trends snapshot + alerts/outcomes + narrative slots (Table 24).
- Reports → “EWAR weekly bulletin”.

### R6 — Threshold epi curves + maps (#7)
- Trends: case counts vs IBS alert threshold overlay.
- Dashboard/map: attack-rate or hazard choropleth where OU geometry exists; else keep table fallback.

### R7 — Definition libraries (#8)
- `#/definitions`: surveillance case definitions + EBS event definitions (Annex-style), linkable to IBS rules and triage.

### R8 — Offline (#9) — **CANCELLED**
- Do not implement offline capture/sync in v2.0.

---

## Non-functional

- WHO terminology unchanged (Signal ≠ Alert).
- i18n keys for new strings; tests for KPI math and investigation timers.
- No hex-as-label UI bugs; Timeline craft unchanged unless regression.

---

## Acceptance

1. Site KPI cards compute from weekly submissions including zero reports.  
2. Signal detail shows Table 17 fields; RA shows three pillars.  
3. From an Alert, user can open Investigation, start clock, add line-list rows, record lab confirm.  
4. Operational shows non-zero investigation/lab KPIs when data exists.  
5. Bulletin pack downloadable.  
6. Definitions screens usable; IBS/EBS can reference them.  
7. Zip `signal-management-2.0.0.zip` + CHANGELOG + this SPEC referenced.

## Out of scope (v2.0)

**Offline capture/sync** · Full Table 29 evaluation toolkit · contact-tracing product · scheduled public dissemination · MFA/encryption (platform).
