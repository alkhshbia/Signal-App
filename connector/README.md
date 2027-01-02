# EIOS → DHIS2 Signal Management connector

This connector imports articles pinned in EIOS, for one community (`egypt_16` by default), as **Raw** signals in the DHIS2 Signal management app. Each imported signal is flagged with origin **EIOS**.

## How it works

- Cron or systemd runs the script **every minute**. On each run it reads its settings from DHIS2 (data store `signal-app/config`, block `eios`). Those settings are edited in the app under **Configuration → EIOS**.
- It only imports when the interval you set has passed (for example every 10 minutes), or when someone has pressed **Sync now** in the app. Otherwise it exits in under a second.
- **No duplicates.** Each signal stores `EIOS-<articleId>` in the **External ID** attribute, which DHIS2 keeps unique. The connector skips articles that are already there. If two runs overlap, DHIS2 itself rejects the second copy (error E1064), and the connector counts it as "already imported".
- Each run re-reads the 24 hours before its previous run, to catch articles that were pinned late. Already-imported articles are skipped.
- After each run it writes its status and history to `signal-app/eios-state`, which the app shows on the **Configuration → EIOS** tab.
- **What gets mapped:**

  | EIOS article | Signal field |
  |---|---|
  | Title | Title |
  | Summary, source, link, categories, countries and pinned boards | Original report |
  | Pin date | Detected at |
    | Categories and title | Hazard (guessed; triage can correct it) |

  Method is set to *Connector* and source channel to *EIOS*. The org unit is national level unless you choose another one in the app.

## Updating from 1.3.0

The app has, since version 1.4.0, its own program and the data store namespace `signal-app`. A connector installed with an earlier version keeps writing to the earlier program. To feed this app, install the connector package from this version, then give its user access to the new program and namespace.

## Requirements

- Node.js 18 or later (`node -v`). No npm packages are needed.
- Outbound HTTPS from the server to:
  - `login.microsoftonline.com`
  - `eios.who.int`
  - your DHIS2 instance
- A DHIS2 user for the connector (for example `eios-connector`), with:
  - data capture access to the *Signal management* program and its org units (national level is enough),
  - read and write access to the `signal-app` data store namespace,
  - access to the *Signal management* app in a user role, because the namespace is reserved for the app,
  - a **Personal Access Token** (Profile → Personal access tokens).

## Install

```bash
sudo mkdir -p /opt/eios-connector && cd /opt/eios-connector
sudo unzip /path/to/eios-connector.zip
sudo cp env.example .env && sudo chmod 600 .env && sudo nano .env   # fill DHIS2_URL, DHIS2_PAT, EIOS_* values
node eios-connector.mjs --check              # tests DHIS2 + EIOS credentials, writes nothing
node eios-connector.mjs --dry-run --force    # shows what would be imported, writes nothing
```

Then enable the import in the app (**Configuration → EIOS → Import pinned EIOS articles**, then **Save**) and schedule it in one of these two ways.

**cron** (`crontab -e` as the service user):

```
* * * * * cd /opt/eios-connector && /usr/bin/node eios-connector.mjs >> /var/log/eios-connector.log 2>&1
```

**or systemd:** copy `eios-connector.service` and `eios-connector.timer` to `/etc/systemd/system/`, then run:

```bash
sudo systemctl daemon-reload && sudo systemctl enable --now eios-connector.timer
journalctl -u eios-connector -f
```

## Options

| Command | Effect |
|---|---|
| `node eios-connector.mjs` | Normal run: imports only if due |
| `--force` | Import now, whatever the interval |
| `--dry-run` | Fetch and plan, then print a JSON preview. Writes nothing |
| `--check` | Test the DHIS2 token, the EIOS token and EIOS access |
| `--verbose` | Also log "not due" runs |

`.env` settings:

- `EIOS_AUTH=entra` (Microsoft Entra ID app registration) or `eios` (EIOS API client).
- `EIOS_ENVIRONMENT=sandbox|production` overrides the setting in the app.

## Switching from sandbox to production

1. Test with **Sandbox** first.
2. In the app, set **EIOS environment → Production** and press **Save**.
3. The next run reads the production API. External IDs stay unique, so articles already imported are never imported again.

## Security

- The EIOS client secret and the DHIS2 token live only in `.env` on this server. Keep it `chmod 600` and owned by the service user, and never commit it.
- If a secret is ever exposed (sent by email or chat, pasted in a ticket), create a new one in Azure (App registrations → Certificates & secrets), put it in `.env`, and delete the old one.
