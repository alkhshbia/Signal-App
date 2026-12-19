# Parity checklist — Signal management (legacy → DHIS2 App Platform)

Source of truth: `/cursor/stores/self/uploads/Signal-management.tar.gz`  
App version: **1.3.0**

Legend: ✅ present in 1.3.0 · ⚠️ partial · ❌ missing · 🧪 needs live DHIS2 verify

## Navigation & shell
| Item | Status | Notes |
|------|--------|-------|
| Signals / New / Dashboard / Reports / Configuration / Setup | ✅ | Layout always shows menu |
| Help | ✅ | New `#/help` |
| Language en / fr / ar + RTL | ✅ | Layout sets `dir=rtl` for ar; i18n regenerated |
| Sticky header / brand | ✅ | CSS modules |

## Setup
| Item | Status | Notes |
|------|--------|-------|
| Setup and readiness / Readiness check | ✅ | |
| Install / update metadata | ✅ | Button enabled; imports `metadata.json` |
| Assign program to all org units | ✅ | |
| Add me to managers/admins groups | ✅ | Reloads session |
| Send a test email | ✅ | |
| EIOS connector download | ✅ | |
| Live install on play instance | 🧪 | Not completed this run |

## Queues
| Item | Status | Notes |
|------|--------|-------|
| Queue chips (all open → everything) | ✅ | Styled chips |
| List / Board / Map | ✅ | |
| Filters, search, pagination, CSV | ✅ | |
| Leaflet map popups | ✅ | |

## Intake
| Item | Status | Notes |
|------|--------|-------|
| New signal form + validation | ✅ | |
| Duplicate modal | ✅ | |
| Role gate for create | ⚠️ | Needs Signal group (Setup) |

## Signal detail
| Item | Status | Notes |
|------|--------|-------|
| Tabs: overview…notifications | ✅ | 10 tabs |
| ActionBar + FormModal forms | ✅ | triage/verify/risk/action/close/reopen/assign/notify/link |
| 7-1-7 tab modals | ✅ | Signal717Tab |
| Enrichment tab | ✅ | |
| Timeline / related | ✅ | |

## Dashboard
| Item | Status | Notes |
|------|--------|-------|
| 9 sub-tabs | ✅ | |
| Filters | ✅ | |
| Charts / maps / tables | ✅ | |
| PDF export | ✅ | New |
| CSV exports per tab | ⚠️ | Some tables; not every legacy CSV button audited |

## Reports
| Item | Status | Notes |
|------|--------|-------|
| Template: executive | ✅ | |
| Template: operational | ✅ | |
| Template: synthesis | ✅ | |
| Template: performance | ✅ | |
| Template: EAR | ✅ | Needs signal pick |
| Template: signal | ✅ | Needs signal pick |
| Template: QIRA | ✅ | Needs signal pick |
| Print / PDF / Word / Booklet | ✅ | |
| AI draft notes | ✅ | When AI configured |
| Live data render | 🧪 | |

## Configuration
| Item | Status | Notes |
|------|--------|-------|
| 15 tabs (general…history) | ✅ | Users & roles label |
| Save / cancel / dirty | ✅ | |
| IBS scan preview modal | ✅ | IbsTab |
| Add hazard / source modals | ⚠️ | Inline add; legacy modal UX may differ |
| Role gate configure | ⚠️ | Admins/managers via `can()` |

## Roles / i18n / polish
| Item | Status | Notes |
|------|--------|-------|
| User-group + authority roles | ✅ | store.js |
| en/fr/ar PO (~976) | ✅ | From legacy dicts |
| Empty / loading / error | ✅ | EmptyState + loaders |
| Responsive / focus rings | ✅ | App.module.css |
| Accessibility (full WCAG audit) | ⚠️ | Focus rings + roles; not audited by a11y tooling |
| Audit trail | ⚠️ | History config tab + signal timeline/log events; no separate audit page |

## Build
| Item | Status |
|------|--------|
| lint / test / build | ✅ |
| Installable zip 1.3.0 | ✅ |
| Source zip | ✅ |
