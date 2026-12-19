# Signal management (DHIS2 app)

[App Hub listing notes](docs/apphub/LISTING.md) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md) · [1.x documents](docs/v1/)

Standard [DHIS2 App Platform](https://developers.dhis2.org/docs/app-platform/) application for all-hazard, multisectoral signal management (intake → triage → verification → QIRA → early action → 7-1-7).

Built with `@dhis2/cli-app-scripts`, `@dhis2/app-runtime`, `@dhis2/ui`, platform i18n (`en` / `fr` / `ar`), and a **reusable local library** [`dhis2-app-kit`](./packages/dhis2-app-kit) for any future DHIS2 app.

## Structure (DHIS2 guidelines)

```
d2.config.js                 # app metadata, dataStoreNamespace, customAuthorities, minDHIS2Version
i18n/                        # en.pot + fr.po + ar.po (platform i18n)
packages/dhis2-app-kit/      # reusable lib (type: lib) — DataEngine helpers, hooks, UI primitives
public/                      # static assets (styles, vendor, metadata.json, connector zip)
src/
  App.jsx                    # entry: CssReset, routes, BootGate
  app/                       # AppProvider, Layout, shared tags
  domain/                    # Signal-specific domain logic (tracker workflow, QIRA, IBS, …)
  pages/                     # Queues, Intake, Signal, Dashboard, Reports, Admin, Setup, Help
  pages/admin/               # Admin tabs (split modules)
  pages/signal/              # Signal detail tabs + forms
docs/eios-connector.md       # Separate deploy docs for the optional EIOS connector
```

Conventions followed:

- HeaderBar comes from the App Platform shell (do not re-implement).
- Use `@dhis2/ui` for controls; CSS modules / design tokens (`--spacers-*`, `--colors-*`).
- Data access via `@dhis2/app-runtime` (DataEngine) through `dhis2-app-kit` + `src/domain/api.js`.
- No custom auth; no secrets in the zip.
- i18n via `i18n.t('English msgid')` + `i18n/*.po`.

## Decisions (defaults)

| Topic | Choice |
| --- | --- |
| UI | Full React + `@dhis2/ui` screens (no legacy DOM bootstrap) |
| Authorities | `customAuthorities` in `d2.config.js` (runtime roles still map from user-group UIDs in `src/domain/ids.js`) |
| Min DHIS2 | **2.40** |
| EIOS connector | Optional zip in `public/connector/` + deploy guide [`docs/eios-connector.md`](./docs/eios-connector.md) |
| QIRA scoring | Left **draft** — align with WHO QIRA before operational use |

## Data model

| Concern | Store |
| --- | --- |
| Signals | Tracker program (TEI + stages) — UIDs in `src/domain/ids.js` |
| Config / notify / EIOS state | Data store namespace `signal-mgmt` |
| Metadata install | `public/metadata.json` via Setup |

## Develop / build / install

Use Node from `.nvmrc` and pnpm 10.32.1 via Corepack. The ten local
packages use exact `workspace:` links. The hoisted layout supports DHIS2
tooling. Run the Python inventory and security checks with PyYAML 6.0.3.

`i18n/en.pot`, `i18n/fr.po`, and `i18n/ar.po` are the reviewed source catalogs.
`pnpm start` and `pnpm build` generate runtime catalogs with the supported App
Platform commands and preserve the exact source catalog bytes, including when
startup or build fails. The application uses the DHIS2 translation catalog
directly; no legacy dictionary or installed CLI patch is needed. To update
translations, run `pnpm i18n:extract`, review the catalog changes, then run
`pnpm i18n:catalogs`.

```bash
nvm use
corepack enable pnpm
pnpm install --frozen-lockfile
pnpm start
# optional: pnpm start --proxy https://YOUR_DHIS2_INSTANCE

pnpm test
pnpm lint
pnpm build
# → build/bundle/signal-management-<version>.zip
```

In DHIS2: **App Management → Upload app** → open **Signal management** → **Setup** to install metadata.

## First-run setup on a new server

The app is generic: nothing in it is tied to one country or server. After installing the app zip on any DHIS2 2.40 or later (including 2.41 and newer), open **Setup**, which checks each step and links to the fix:

1. **Install the metadata** (Setup → Install / update metadata, or import `public/metadata.json`). This creates the Signal program, its option sets, the SIG user groups and the "SIG List" attribute. It creates fixed UIDs, so every server gets the same ones.
2. **Choose organisation units** (Setup → Preview and select organisation units, with counts and a confirm step). Nothing is assigned to every org unit automatically.
3. **Add users to the SIG user groups** (or give the SIGNAL_MGMT authorities).
4. **Configuration → General:** country code, time zone (until set, the browser's is used) and default language.
5. **Routes** for external sources and AI: see the table below. Optional; the app works without them and shows what is missing.
6. **Server-side list paging** (optional, for large servers): see below.
7. **IBS thresholds** (optional): point Configuration → IBS at an aggregate data set on that server.

## External services and routes

**Called directly from the browser:** only the DHIS2 server itself and the map tile server (default `tile.openstreetmap.org`, configurable or off). Since 2.2.0, PubMed, WHO Disease Outbreak News and every other source no longer go from the browser to the internet: they run through DHIS2 routes on the server. Versions up to 2.1.x called PubMed and WHO Disease Outbreak News directly from the browser.

**External services the app can connect to** (all optional, all off until an administrator creates the route; none receives reporter details): an AI provider of the administrator's choice (DeepSeek, OpenAI, Anthropic, Google Gemini, Mistral, Azure OpenAI, OpenRouter, Groq, a local Ollama / LM Studio / vLLM server or another OpenAI-compatible endpoint), PubMed (NCBI), WHO Disease Outbreak News, WHO EMRO and WHO AFRO feeds, ECDC, Outbreak News Today, Bing News, Europe PMC, ReliefWeb, GDELT, ProMED, GPHIN and WHO EIOS (through the separate EIOS connector), the map tile server, the DHIS2 server's own email (SMTP) settings for notifications, and the optional climate gateway (Google Earth Engine / CHIRPS) run by the deployment.

The browser talks only to the DHIS2 server, plus one declared map tile server (default `tile.openstreetmap.org`, set in Configuration → General; leave it empty to turn tiles off). Every other external call runs through a DHIS2 route that a system administrator creates in the Route Manager app or with `/api/routes`. The app lists and runs routes; it never creates or edits them and never asks for an API key.

| Route code | Used for | Upstream host |
| --- | --- | --- |
| `sig-ai` | AI summaries (optional) | the chosen provider, e.g. `api.deepseek.com`, `api.openai.com`, a local server |
| `sig-src-pubmed` | PubMed search | `eutils.ncbi.nlm.nih.gov` |
| `sig-src-whodon` | WHO Disease Outbreak News | `www.who.int` |
| `sig-src-emro`, `sig-src-afro` | WHO regional feeds | `www.emro.who.int`, `www.afro.who.int` |
| `sig-src-ecdc` | ECDC threats feed | `www.ecdc.europa.eu` |
| `sig-src-ont` | Outbreak News Today | `outbreaknewstoday.com` |
| `sig-src-bing` | Media scan | `www.bing.com` |
| `sig-src-europepmc`, `sig-src-reliefweb`, `sig-src-gdelt` | Optional sources (off by default) | `www.ebi.ac.uk`, `api.reliefweb.int`, `api.gdeltproject.org` |
| `sig-src-promed`, `sig-src-gphin`, `sig-src-eios` | Restricted sources (need credentials in the route) | set by the administrator |

On DHIS2 2.40 the route runner turns a compressed upstream reply (br, zstd, gzip) into text, which destroys it; a route's own `Accept-Encoding` header does not change that (checked on 2.40.1 with Outbreak News Today and Bing). The app therefore sends `Range: bytes=0-` on every source call, which makes those sites reply uncompressed. A reply that still comes back garbled gives a clear error.

Configuration → Sources and Configuration → AI show the exact code and URL for each route and check whether it exists. The EIOS connector runs on a server, not in the browser, and calls `eios.who.int` and `login.microsoftonline.com`.

## Privacy of the configuration

See [SECURITY.md](SECURITY.md) for the full access model (Restricted details stage, data store and route sharing).


The app reserves the dataStore namespace `signal-mgmt` (`dataStoreNamespace` in `d2.config.js`), so only users with access to the app (and superusers) can read or write it. The shared `config` key holds no personal data: the contact list and any addresses typed into notification rules are kept in a separate key, `signal-mgmt/contacts`. Each save from Configuration sets that key's sharing to no public access and read/write for the SIG Triage, Assessors, Managers and Admins user groups. Users outside those groups do not see contacts, and notifications they trigger go only to DHIS2 users and groups.

**Upgrade note:** on a server that already has contacts in `config`, open Configuration once and press Save. The contacts then move to the restricted key and are removed from `config` and its history.

## AI features and data protection

AI is off by default and no provider is selected. An administrator chooses a provider in Configuration › AI and creates the `sig-ai` route that holds the key. When a hosted (external) provider is on, Configuration › AI, the signal Enrichment tab and Reports show a notice that requests leave the DHIS2 server. Enrichment and "Draft with AI" in Reports share the same settings: restricted and confidential signals are left out unless "Allow confidential signals" is on, and signal titles are withheld unless "Share signal title with AI" is on. Reporter details are never sent.

## Use of AI tools in development

AI coding assistants, mainly Anthropic's Claude (Claude Code), were used to write and refactor parts of the code, tests and documentation of this app. The maintainers directed and reviewed that work. Every change goes through automated tests, lint, a production build and a human review before it is merged. The app itself contains no AI model; its optional AI features call a provider only if an administrator sets one up.

## Server-side list paging

Version 2.2.0 adds a "SIG List" attribute (`SIG_ATTR_LIST`) to the metadata. After importing the updated `metadata.json`, an administrator opens Configuration → General → "Server-side list paging" and clicks "Fill list field" once. Lists then load one page at a time. This works on DHIS2 2.40, 2.41 and later.

## Reusable library: `dhis2-app-kit`

Workspace package at [`packages/dhis2-app-kit`](./packages/dhis2-app-kit) — **app-agnostic** helpers (DataEngine REST, dataStore, toasts, page chrome, time utils) for this app **or any future DHIS2 App Platform app**.

```js
import { initApi, get, dsGet, useToast, PageHeader, LoadingMask } from 'dhis2-app-kit'

initApi({ dataEngine, config, namespace: 'my-app' }) // your dataStore namespace
```

Share it by copying the folder, adding a pnpm workspace / `file:` dependency, or publishing the `type: 'lib'` package later. Full install options and API: [`packages/dhis2-app-kit/README.md`](./packages/dhis2-app-kit/README.md).

## License

BSD-3-Clause, see [LICENSE](./LICENSE). Bundled third-party code: [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md). Original product content © WHO EMRO – Information Systems and Digital Health where applicable.

## Changelog

See [CHANGELOG.md](./CHANGELOG.md). Parity vs legacy: [docs/PARITY-CHECKLIST.md](./docs/PARITY-CHECKLIST.md).


## Reusable packages

See [`docs/PACKAGES.md`](./docs/PACKAGES.md) and [`docs/USING-PACKAGES.md`](./docs/USING-PACKAGES.md).
