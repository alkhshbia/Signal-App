# DHIS2 metadata

`signal-management-metadata.json` is the DHIS2 metadata package for the Signal management app, version 1.4.0. It's the same file the app installs from **Setup → Install / update metadata**, which is the file `src/metadata.json`.

## Contents

| Object | Count |
|---|---|
| Tracked entity type (*Signal*) | 1 |
| Tracker program *Signal app (all-hazard, 7-1-7)* (`qxyOBAhonfI`) | 1 |
| Program stages (including *Restricted details*) | 15 |
| Tracked entity attributes | 35 |
| Data elements | 137 |
| Option sets / options | 27 / 186 |
| Relationship types (*duplicate of*, *related to*) | 2 |
| User groups (Signal app – reporters, triage and verification, risk assessors and response, managers, viewers, configuration admins) | 6 |
| Program indicators (signals received, verified true, 7-1-7 detection, notification and response) | 8 |

Versions up to 1.3.0 used another program (`mmrtjwGq9pg`). This package shares no UID, code or name with it, so both can stay on one server.

All objects have fixed UIDs and codes, so importing again updates them in place.

The file contains:
- no users;
- no organisation units;
- no data.

Sharing is set by user group only, and public access is none:
- the program is shared with the six Signal app groups;
- each stage carries its own group access, and *Restricted details* is readable only by the triage, risk assessor and manager groups;
- only configuration admins can edit the metadata.

## How to import

**Recommended: from the app.** Install the app, open **Setup**, and click **Install / update metadata**. The app then also does the following:
- assigns the program to all organisation units;
- adds you to the managers and admins groups;
- saves the default configuration in the data store namespace `signal-app`.

**Manually: with the Import/Export app.**
1. Open **Import/Export → Metadata import** and upload the JSON file.
2. Set the identifier to *UID* and the strategy to *New and updates*.
3. Run a **dry run** first, then import.
4. Assign the program to your organisation units, either in the Maintenance app or with **Setup → Assign program to all org units** in the app.
5. Add users to the Signal app user groups.

## Regenerating

The metadata is generated from `tools/model.mjs`:

```bash
npm run metadata    # writes src/metadata.json, src/ids.js, src/old-ids.js and this package
```

`src/ids.js` must stay in step with the metadata, because the app and the EIOS connector use its UIDs.
