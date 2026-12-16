# Access model and security

Since version 1.3.0, every restriction the app applies is also enforced by DHIS2 sharing. A user who calls the DHIS2 API directly gets no more than the app shows them.

DHIS2 superusers bypass sharing and see everything.

## Who can read and write what

| Data | Where it is stored | Reporters | Triage and verification | Risk assessors and response | Managers | Viewers | Configuration admins |
|---|---|---|---|---|---|---|---|
| Signal record (key, hazard, place, stage, dates, counts) | Program attributes; Intake stage | Read, write | Read, write | Read, write | Read, write | Read | Read, write |
| Reporter name and phone; title and report of restricted or confidential signals | **Restricted details** stage | Write only | Read, write | Read, write | Read, write | – | – |
| Triage and verification records | Triage, Verification stages | Read | Read, write | Read | Read, write | Read | – |
| Risk assessment, early actions, 7-1-7 records | Risk, Early action, 7-1-7 stages | Read | Read, write (risk, 7-1-7); read (actions) | Read, write | Read, write | Read | – |
| Notification log (recipients' addresses) | Notification log stage | Write only | Read, write | Read, write | Read, write | – | – |
| Configuration | Data store `signal-mgmt/config` | Read | Read | Read | Read | Read | Read, write |
| Configuration history | `signal-mgmt/config-history` | – | – | – | – | – | Read, write |
| Overdue-reminder state | `signal-mgmt/notify-state` | – | Read, write | Read, write | Read, write | – | Read, write |
| Threshold scan state | `signal-mgmt/ibs-state` | Read | Read | Read | Read, write | Read | Read, write |
| EIOS connector state | `signal-mgmt/eios-state` | Read | Read | Read | Read, write | Read | Read, write (+ the connector user) |
| AI and open-source connections | DHIS2 routes `sig-*` | – | Use | Use | Use | – | Use, change |
| User group membership | DHIS2 user groups | – | – | – | – | – | Change (also needs the DHIS2 user-management authority) |
| Metadata (program, stages, option sets, relationship types) | DHIS2 metadata | Read | Read | Read | Read | Read | Read, write |

## Restricted and confidential signals

When a signal is marked **Restricted** or **Confidential**:

- **What everyone can see:** the shared record holds only a placeholder title, such as "Confidential signal – Radiological exposure", and a placeholder report. Hazard, place, dates and counts stay visible, so the signal still counts in dashboards and 7-1-7 indicators.
- **Where the real content goes:** the real title, the report and the reporter details are stored only in the **Restricted details** stage.
- **Reading it:** DHIS2 returns events from that stage only to the triage, risk assessment and manager groups.
- **Reporters:** they can create restricted signals but can't read the restricted details afterwards.

Reporter name and phone are stored in the Restricted details stage for **every** signal, not only for restricted ones.

## Upgrading from 1.2.x

**Setup → Install / update metadata** moves existing data automatically, in four steps:

1. It adds the Restricted details stage.
2. It copies reporter details and the content of restricted signals into it.
3. It clears those values from the shared stages and masks the shared title.
4. It applies the data store and route sharing above.

It is safe to run again. **Setup → Apply access rules** re-applies only the sharing, for example after the EIOS connector user is created.

## Known limitations

- **Workflow fields:** stage, owner, risk and other workflow fields are program attributes. DHIS2 does not restrict attributes per user group, so any user with write access to the program can change them through the API.
  - The per-stage records (triage, verification, risk assessment and others) are protected by stage sharing.
  - Every change is kept in the workflow log and the DHIS2 tracker audit.
- **Free-text notes:** notes typed in triage, verification or action forms are not moved to the restricted stage. Don't put personal details in those fields.
- **Data store namespace:** any user can create new keys in the `signal-mgmt` namespace. The app reads only the keys listed above, whose sharing is set by Setup.

## Reporting a problem

Report security issues privately to the maintainers at the WHO Regional Office for the Eastern Mediterranean, through the contact email on the DHIS2 App Hub listing, rather than in a public issue.
