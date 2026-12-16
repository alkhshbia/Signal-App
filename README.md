# Signal Management for DHIS2

This is an all-hazard, multisectoral **event-based surveillance signal management** app for DHIS2. It covers a signal from the first report to the early response. It was developed by the WHO Regional Office for the Eastern Mediterranean (EMRO), Information Systems and Digital Health unit, and piloted on the Djibouti DHIS2 instance.

## Documentation

- [User manual](docs/user-manual.md)
- [Configuration guide](docs/configuration-guide.md)
- [EIOS connector](connector/README.md)
- [DHIS2 metadata](metadata/README.md)
- [Presentation (PDF)](docs/presentation/Signal-management-on-DHIS2.pdf)
- [Screenshots](docs/screenshots/)

![Signals board](docs/screenshots/signals-board.jpg)

## Features

- **Workflow.** Every signal goes through the same stages:

  | Stage | Then |
  |---|---|
  | Raw | Triage |
  | Triage | Verification |
  | Verification | Risk assessment (QIRA) |
  | Risk assessment | Early action |
  | Early action | Monitoring |
  | Monitoring | Closed |

  Each stage has a time target. Signals can be viewed as a Board, a List or a Map.
- **Duplicates and related signals.** Signals linked by key, or with the same hazard and place within 7 days, are suggested.
- **7-1-7.** Aligned with the 7-1-7 Alliance and RTSL guidance:
  - milestones and early response actions (ERA 1–7),
  - bottlenecks and enablers (Annex A taxonomy, JEE areas),
  - corrective actions and reviews.
- **Dashboards:**
  - overview and 7-1-7 performance,
  - bottlenecks and corrective actions,
  - operational (PHEOC),
  - by hazard, by location (maps) and by people,
  - risk register.
- **Reports** in Word and PDF: executive, operational, 7-1-7 performance, early action review, signal and QIRA reports.
- **IBS threshold rules** that raise signals from aggregate data.
- **Notifications:** email with rich-text templates, and contacts with CSV import and export.
- **AI enrichment (optional):**
  - searches PubMed, WHO Disease Outbreak News and regional sources;
  - works with DeepSeek, OpenAI, Anthropic, Gemini, Mistral, Azure, OpenRouter, Groq, Ollama, LM Studio or a custom endpoint;
  - calls go through DHIS2 routes, so API keys stay on the server;
  - only the hazard, place names, dates and counts are shared.
- **EIOS connector (optional):** articles pinned in EIOS are imported as signals on a schedule. A unique article ID prevents duplicates (see [`connector/`](connector/)).
- **Languages:** English, French and Arabic (partial).

## Requirements

- DHIS2 2.41 or later. Tested on 2.43.
- A superuser, or a user with metadata rights, to run the one-time metadata install from the app's **Setup** page. The install creates:
  - a tracked entity type, tracker program, option sets, user groups and program indicators;
  - the data store namespace `signal-mgmt`.
- Email notifications need SMTP set up in **System Settings → Email**.

## Install

1. Build the zip with `npm run zip`, or download it from the DHIS2 App Hub.
2. Install it in **App Management → Manual install**.
3. Open the app, go to **Setup → Install / update metadata**, then **Configuration**.

See the [Configuration guide](docs/configuration-guide.md) for the full setup.

## Repository layout

| Path | Contents |
|---|---|
| `manifest.webapp`, `index.html`, `styles.css`, `icon.svg` | App shell |
| `src/` | App code (plain ES modules, no build step), and the generated `metadata.json` |
| `src/views/` | Screens (signals, dashboards, reports, configuration, setup) |
| `tools/model.mjs`, `tools/gen-metadata.mjs` | Metadata model and generator (`npm run metadata`) |
| `connector/` | EIOS → DHIS2 connector (Node.js 18+, runs on a server every minute) |
| `vendor/` | jsPDF, html2canvas and Leaflet, with their licences |
| `metadata/` | DHIS2 metadata package (same as `src/metadata.json`) |
| `docs/` | User manual, configuration guide, presentation and screenshots |

## Development

```bash
npm install          # esbuild (bundle check only) and leaflet
npm run check        # bundle check: catches import and syntax errors
npm run metadata     # regenerate src/metadata.json and src/ids.js from tools/model.mjs
npm run zip          # build the connector package and signal-management.zip
```

## Licence

BSD-3-Clause; see [LICENSE](LICENSE). Bundled libraries are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Security

The access model enforced by DHIS2, and its known limitations, are in [SECURITY.md](SECURITY.md). Changes per version are in [CHANGELOG.md](CHANGELOG.md).


- Never commit credentials. AI keys and source credentials are stored in DHIS2 route authentication.
- The EIOS connector's secrets live only in `connector/.env` on the server, which is ignored by git.
