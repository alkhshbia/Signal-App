# Access model and security

Since version 2.2.1 (and in 1.3.x before it), every restriction the app applies is also enforced by DHIS2 sharing. A user who calls the DHIS2 API directly gets no more than the app shows them. DHIS2 superusers bypass sharing and see everything.

The `signal-mgmt` data store namespace is reserved for the app (`dataStoreNamespace` in `d2.config.js`): users without access to the app cannot read or write it at all.

## Who can read and write what

| Data | Where it is stored | Reporters | Triage and verification | Risk assessors and response | Managers | Viewers | Configuration admins |
|---|---|---|---|---|---|---|---|
| Signal record (key, hazard, place, stage, dates, counts) | Program attributes; Intake stage | Read, write | Read, write | Read, write | Read, write | Read | Read, write (attributes only) |
| Reporter name and phone; title and report of restricted or confidential signals | **Restricted details** stage | Write only | Read, write | Read, write | Read, write | – | – |
| Notification log (recipients' addresses) | Notification log stage | Write only | Read, write | Read, write | Read, write | – | – |
| Configuration | Data store `signal-mgmt/config` | Read | Read | Read | Read | Read | Read, write |
| Configuration history | `signal-mgmt/config-history` | – | – | – | – | – | Read, write |
| Contacts and typed notification addresses | `signal-mgmt/contacts` | – | Read, write | Read, write | Read, write | – | Read, write |
| Overdue-reminder state | `signal-mgmt/notify-state` | – | Read, write | Read, write | Read, write | – | Read, write |
| EIOS connector state | `signal-mgmt/eios-state` | Read | Read | Read | Read, write | Read | Read, write (+ the connector user) |
| AI and open-source connections | DHIS2 routes `sig-*` | – | Use | Use | Use | – | Use, change |

Configuration admins are the members of the "SIG - Configuration admins" user group. A user who has only the `SIGNAL_MGMT_ADMIN` authority, without being in that group or a superuser, cannot save the configuration.

## Restricted and confidential signals

When a signal is marked **Restricted** or **Confidential**:

- **What everyone can see:** the shared record holds only a placeholder title, such as "Confidential signal – Radiological exposure", and a placeholder report. Hazard, place, dates and counts stay visible, so the signal still counts in dashboards and 7-1-7 indicators.
- **Where the real content goes:** the real title, the report and the reporter details are stored only in the **Restricted details** stage.
- **Reading it:** DHIS2 returns events from that stage only to the triage, risk assessment and manager groups.
- **Reporters:** they can create restricted signals but can't read the restricted details afterwards.

Reporter name and phone are stored in the Restricted details stage for **every** signal, not only for restricted ones. The reporter's organisation stays in the shared Intake stage.

## Upgrading from 2.2.0 or earlier

**Setup → Install / update metadata** moves existing data automatically:

1. It adds the Restricted details stage, with the old reporter fields still attached to the shared stages.
2. It copies reporter details and the content of restricted signals into the new stage.
3. It clears those values from the shared stages and masks the shared title.
4. It imports the final metadata, which detaches the old fields, and applies the data store and route sharing above.

It is safe to run again. If any signal cannot be migrated, the final metadata is not imported, so no data is lost.

## Known limitations

- **Workflow fields:** stage, owner, risk and other workflow fields are program attributes. DHIS2 does not restrict attributes per user group, so any user with write access to the program can change them through the API. Every change is kept in the workflow log and the DHIS2 tracker audit.
- **Free-text notes:** notes typed in triage, verification or action forms are not moved to the restricted stage. Don't put personal details in those fields.
- **Data store namespace:** any app user can create new keys in the `signal-mgmt` namespace. The app relies only on the keys listed above for access control.

## Reporting a problem

Report security issues privately to the maintainers at the WHO Regional Office for the Eastern Mediterranean, through the contact email on the DHIS2 App Hub listing, rather than in a public issue.
