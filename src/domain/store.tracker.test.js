/**
 * Tracker OU scoping helpers used by loadSignals / loadSignal.
 * Catalogue-style checks (no DataEngine).
 */
import { resolveTrackerOuScope, withTrackerOuScope } from 'dhis2-tracker'

describe('tracker OU scope (DHIS2 2.40)', () => {
    it('emits ouMode=ACCESSIBLE only (2.41 refuses both names) when the user has OUs', () => {
        const scope = resolveTrackerOuScope({
            me: { organisationUnits: [{ id: 'OuAbc123456' }] },
        })
        expect(scope.ok).toBe(true)
        expect(scope.params.ouMode).toBe('ACCESSIBLE')
        expect(scope.query).toContain('ouMode=ACCESSIBLE')
        expect(scope.query).not.toContain('orgUnitMode')
    })

    it('uses ALL for superusers with no organisation units', () => {
        const scope = resolveTrackerOuScope({ me: {}, superuser: true })
        expect(scope.ok).toBe(true)
        expect(scope.params.ouMode).toBe('ALL')
    })

    it('skips queries when a non-superuser has no OUs', () => {
        const { path, scope } = withTrackerOuScope(
            '/tracker/trackedEntities?program=P',
            { me: { organisationUnits: [] }, superuser: false }
        )
        expect(path).toBeNull()
        expect(scope.reason).toBe('NO_ORG_UNITS')
    })

    it('does not use orgUnitMode alone (2.40 requires ouMode)', () => {
        const scope = resolveTrackerOuScope({
            me: { teiSearchOrganisationUnits: [{ id: 'SearchOu001' }] },
        })
        // Must include the documented 2.40 parameter name
        expect(scope.query.includes('ouMode=')).toBe(true)
    })
})
