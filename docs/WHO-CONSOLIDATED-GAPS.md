# WHO EWAR — consolidated gaps vs Signal Management v1.9.1

**Sources:** WHO EWAR operational guide 2022 (full 208 pp.; deep pass Modules 8–10, 12, 14) · prior app proposals P0–P2.  
**Already in app (not gaps):** SEA workflow gates · EBS triage · IBS thresholds · conversion funnel · Operational 48h verify/RA KPIs · Timeline Option 1 · WHO blue theme · Cases (light) · bulletin draft · hazard×place / source tables.

---

## Must-have gaps (build next)

| # | Gap | WHO ref | Why it matters |
|---|-----|---------|----------------|
| 1 | **Reporting-site KPIs** — enrolled sites, weekly completeness, **zero reporting**, on-time % | Tables 22 & 28 · §10.2.4 · §14.1 | Core EWAR monitoring; app only tracks signal latency |
| 2 | **Full signal log (Table 17)** — reporter contact, age/sex cases–deaths, verify start/end + rationale, discard/monitor/re-check date | §8.2 | Incomplete alert-management record |
| 3 | **Risk assessment pillars** — hazard / exposure / context → characterization | §8.4–8.5 | Overall risk alone is not WHO RA |
| 4 | **Outbreak investigation module** — Alert-linked 10-step tracker, team, outbreak case definition versions, **line list**, contacts | Module 12 · Box 18 · Table 25 | Explains empty “Investigations ≤72h” KPI |
| 5 | **Lab confirm ≤72h** queue + investigation start timestamp | Table 28 | Monthly/weekly M&E incomplete |
| 6 | **Weekly epi bulletin pack (Table 24)** — site KPIs + trends + alerts/outcomes + narrative in one export | §10.2 · Table 24 · Module 15 | Draft template ≠ WHO bulletin |
| 7 | **Epi curves with alert-threshold overlay** + attack-rate / choropleth maps | §10 · Figs 11–12 | Trends/map today are weaker |
| 8 | **Case + EBS event definition libraries** | Modules 6–7 · Annexes 2–4 | Thresholds alone are not enough |
| 9 | **Offline capture + sync** | §9.2 minimum | Field EWAR requirement |

---

## Should-have gaps

| # | Gap | WHO ref |
|---|-----|---------|
| 10 | EBS reported ≤48h after detection KPI | Table 28 |
| 11 | Rumour / media / community EBS channels with triage SOPs | Modules 7, 15 |
| 12 | Feedback to reporting sites (verified/discarded) | Modules 14–15 |
| 13 | Supportive supervision visits tracking | Table 28 · Annex 5 · Module 13 |
| 14 | Stronger Alerts-operator roles + local→national escalation path | §8.1 · §9.2 |
| 15 | Contact tracing linked to investigation | Module 12 · §9.1 |
| 16 | Aberration detection beyond fixed thresholds | §9.2 desirable |
| 17 | CFR (incl. adjusted) in analysis | Table 23 |

---

## Later / mostly process

| # | Gap | WHO ref |
|---|-----|---------|
| 18 | Evaluation toolkit (Table 29 attributes + community ownership) | §14.2 |
| 19 | Preparedness / rapid assessment / transition checklists | Modules 2–3, 16 |
| 20 | Platform encryption / MFA | §9.2 / DHIS2 |

---

## Recommended build order

1. **Site KPIs + zero reporting** (#1)  
2. **Signal log + three-pillar RA** (#2–3)  
3. **Investigation + line list + lab 72h** (#4–5)  
4. **Bulletin pack + threshold epi curves / maps** (#6–7)  
5. **Definition libraries** (#8)  
6. **Offline** (#9) — largest effort  

Historical reference titles (their source documents are unavailable in this checkout): “Remaining gaps” (`WHO-EWAR-REMAINING-GAPS.md`); “Modules 10·12·14 deep dive” (`WHO-MODULES-10-12-14-DEEP-DIVE.md`); “Enhancement proposal” (`WHO-EWAR-ENHANCEMENT-PROPOSAL.md`).
