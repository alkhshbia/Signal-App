# dhis2-ui-kit

Shared React UI primitives for DHIS2 App Platform apps (`@dhis2/ui` tokens).

## Usage

```jsx
import { PageHeader, LoadingMask, EmptyState, useToast } from 'dhis2-ui-kit'

function Page() {
  const toast = useToast()
  return (
    <>
      <PageHeader title="Signals">
        <button onClick={() => toast('Saved', { success: true })}>Save</button>
      </PageHeader>
      <EmptyState title="Nothing here">Try clearing filters.</EmptyState>
    </>
  )
}
```

## Exports

`PageHeader`, `LoadingMask`, `EmptyState`, `useToast`, `useBootQuery`
