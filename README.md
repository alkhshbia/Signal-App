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
  - milestones, and one checklist for the seven early response actions (ERA 1–7) with their tasks,
  - bottlenecks and enablers (Annex A taxonomy, JEE areas),
  - corrective actions and reviews.
- **Tasks:** one accountable DHIS2 user per task, an email when it is assigned, reminders, and a **My actions** page.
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

## External services

The browser calls only:

- the DHIS2 server;
- the map tile server, `tile.openstreetmap.org` by default. Change it or turn it off in **Configuration → General**.

Everything else is optional and runs through DHIS2 routes, which an administrator sets up in the app's **Configuration**. Nothing is sent until the route exists. Reporter details are never sent.

| Route | Used for | Host |
|---|---|---|
| `sga-ai` | AI summaries | The chosen provider: DeepSeek, OpenAI, Anthropic, Google Gemini, Mistral, Azure OpenAI, OpenRouter, Groq, a local server, or another OpenAI-compatible endpoint |
| `sga-src-pubmed`, `sga-src-europepmc` | Literature | `eutils.ncbi.nlm.nih.gov`, `www.ebi.ac.uk` |
| `sga-src-whodon`, `sga-src-emro`, `sga-src-afro`, `sga-src-ecdc` | Official outbreak news | `www.who.int`, `www.emro.who.int`, `www.afro.who.int`, `www.ecdc.europa.eu` |
| `sga-src-ont`, `sga-src-bing`, `sga-src-gdelt` | Media | `outbreaknewstoday.com`, `www.bing.com`, `api.gdeltproject.org` |
| `sga-src-reliefweb` | Humanitarian reports | `api.reliefweb.int` |
| `sga-src-promed`, `sga-src-gphin`, `sga-src-eios` | Restricted sources | Set by the administrator |

Notifications use the DHIS2 server's own email settings. The optional EIOS connector runs on a server, not in the browser, and calls `eios.who.int` and `login.microsoftonline.com`.

**AI** is off by default and no provider is chosen. When a hosted provider is on, the app shows a notice in **Configuration → AI** on the **Enrichment** tab and in **Reports**. In enrichment and in **Draft with AI** in Reports, restricted and confidential signals are left out, and signal titles are withheld, unless an administrator allows them. An API key typed in **Configuration → AI** is stored in the DHIS2 route and is never read back.

## Use of AI tools in development

AI coding assistants, mainly Anthropic's Claude (Claude Code), were used to write and refactor parts of the code, tests and documentation. The app itself contains no AI model.

## Requirements

- DHIS2 2.41 or later. Tested on 2.43.
- A superuser, or a user with metadata rights, to run the one-time metadata install from the app's **Setup** page. The install creates:
  - a tracked entity type, tracker program, option sets, user groups and program indicators;
  - the data store namespace `signal-app`.
- Email notifications need SMTP set up in **System Settings → Email**.

## Install

1. Build the zip with `npm run build` (it is written to `build/bundle/`), or download it from the DHIS2 App Hub.
2. Install it in **App Management → Manual install**.
3. Open the app, go to **Setup → Install / update metadata**, then **Configuration**.

See the [Configuration guide](docs/configuration-guide.md) for the full setup.

## Repository layout

| Path | Contents |
|---|---|
| `d2.config.js`, `package.json` | DHIS2 App Platform configuration (`@dhis2/cli-app-scripts`) |
| `src/App.jsx` | App Platform entry point: mounts the app's screens |
| `src/` | App code (plain ES modules), `styles.css`, and the generated `metadata.json` |
| `src/views/` | Screens (signals, dashboards, reports, configuration, setup) |
| `tools/model.mjs`, `tools/gen-metadata.mjs` | Metadata model and generator (`npm run metadata`) |
| `connector/` | EIOS → DHIS2 connector (Node.js 18+, runs on a server every minute) |
| `public/` | Static files served with the app: `vendor/` (jsPDF, html2canvas and Leaflet, with their licences), the app icon, and the connector package built into `public/connector/` |
| `metadata/` | DHIS2 metadata package (same as `src/metadata.json`) |
| `test/` | Automatic checks (`npm test`), and a browser run against a throwaway DHIS2 (`test/e2e/`) |
| `docs/` | User manual, configuration guide, presentation and screenshots |

## Development

```bash
npm install          # DHIS2 App Platform tooling (@dhis2/cli-app-scripts), React for the entry point
npm start            # development server against a DHIS2 instance (App Platform)
npm run build        # build/bundle/Signal-management-<version>.zip, with the connector package
npm test             # rules: 7-1-7 calculation, tasks, emails, reminders and the copy of earlier signals
npm run check        # quick bundle check: catches import and syntax errors
npm run metadata     # regenerate src/metadata.json, src/ids.js and the metadata package from tools/model.mjs
```

The app is built with the DHIS2 App Platform. Its screens are plain DOM modules; it does not use the DHIS2 UI library.

## Licence

BSD-3-Clause; see [LICENSE](LICENSE). Bundled libraries are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Security

The access model enforced by DHIS2, and its known limitations, are in [SECURITY.md](SECURITY.md). Changes per version are in [CHANGELOG.md](CHANGELOG.md).


- Never commit credentials. AI keys and source credentials are stored in DHIS2 route authentication.
- The EIOS connector's secrets live only in `connector/.env` on the server, which is ignored by git.
