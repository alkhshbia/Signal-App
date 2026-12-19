# App Hub listing text

Paste these sections into the App Hub listing of **Signal management**. They answer the App Hub review of December 2026.

## Description

All-hazard, multisectoral signal management for DHIS2: intake, duplicate detection, triage, verification, QIRA risk assessment, early action, monitoring and closure, with a 7-1-7 timeliness dashboard, reports and email notifications. Signals are stored in a DHIS2 tracker program; configuration is stored in the app's own reserved dataStore namespace (`signal-mgmt`).

The app is generic. A new install has no built-in country, time zone or data set, English is the default language, and email templates are in English (French versions are included).

## Network access and external services

**Called directly from the browser:**

- the DHIS2 server the app is installed on;
- the map tile server, `tile.openstreetmap.org` by default. An administrator can change it or turn tiles off in Configuration › General.

PubMed, WHO Disease Outbreak News and all other sources are **not** called from the browser (they were in versions up to 2.1.x). They run through DHIS2 routes on the server.

**Optional services, through DHIS2 routes an administrator creates** (nothing is sent until the route exists; reporter details are never sent):

| Service | Used for |
| --- | --- |
| AI provider of the administrator's choice: DeepSeek, OpenAI, Anthropic, Google Gemini, Mistral, Azure OpenAI, OpenRouter, Groq, a local Ollama / LM Studio / vLLM server, or another OpenAI-compatible endpoint. None is selected by default. | Enrichment summaries and "Draft with AI" in Reports |
| PubMed (NCBI), Europe PMC | Literature search during enrichment |
| WHO Disease Outbreak News, WHO EMRO, WHO AFRO, ECDC | Official outbreak news during enrichment |
| Outbreak News Today, Bing News, GDELT | Media scan during enrichment |
| ReliefWeb (OCHA) | Humanitarian reports during enrichment |
| ProMED, GPHIN, WHO EIOS | Restricted sources, need the organisation's own credentials |

The DHIS2 server's own email settings send notifications. The optional EIOS connector and climate gateway run on a server, not in the browser.

## AI and data protection

AI is off by default. When a hosted AI provider is turned on, the app shows a notice in Configuration › AI, on the signal Enrichment tab and in Reports. Enrichment and "Draft with AI" share the same privacy settings: restricted and confidential signals are left out unless an administrator allows them, and signal titles are withheld unless an administrator allows them.

## Use of AI tools in development

AI coding assistants, mainly Anthropic's Claude (Claude Code), were used to write and refactor parts of the code, tests and documentation. The maintainers directed and reviewed that work, and every change goes through automated tests, lint, a production build and a human review before it is merged.

## Supported DHIS2 versions

See `minDHIS2Version` in `d2.config.js` and the test record in [docs/apphub/VERSION-TESTS.md](VERSION-TESTS.md).

## Screenshots

Screenshots are in `docs/apphub/screenshots/` (synthetic data only).
