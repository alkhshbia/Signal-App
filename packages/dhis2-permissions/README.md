# dhis2-permissions

Resolve app **roles** from explicit DHIS2 user-group UIDs and custom authorities; gate UI actions with `can()`. Existing display-name patterns remain available for the administrator-reviewed migration preview and must not be treated as a final mapping.

## Usage

```js
import { resolveRoles, can } from 'dhis2-permissions'

const { roles, superuser } = resolveRoles({
  me,
  groupIds: { managers: 'ImspTQPwCqd' },
  // Transitional only. Retire after an administrator reviews the UID preview.
  groupNamePatterns: { managers: /signal\s*managers/i },
  authRoles: { MY_APP_ADMIN: ['admins', 'managers'] },
})

const allowed = can('configure', {
  roles,
  superuser,
  roleFor: { configure: ['admins'] },
  programInstalled,
})
```

`configure` and `create` are denied when `programInstalled` is false or missing,
including for superusers. Bootstrap conditions cannot grant those actions.
