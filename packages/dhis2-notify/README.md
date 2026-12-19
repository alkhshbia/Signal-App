# dhis2-notify

DHIS2 **email** (`/email/notification`) and **inbox** helpers, template rendering, and HTML sanitization.

Requires `initApi` from `dhis2-data`.

## Usage

```js
import {
  renderTemplate,
  sendEmail,
  sendInbox,
  smtpConfigured,
  sanitizeHtml,
  emailHtml,
} from 'dhis2-notify'

const body = renderTemplate('Signal {{ key }}: {{ title }}', vars, { html: true })
await sendEmail(['a@b.org'], 'Subject', emailHtml(sanitizeHtml(body)))
```
