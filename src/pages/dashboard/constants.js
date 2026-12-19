import i18n from '@dhis2/d2-i18n'

/** Dashboard sub-routes — same order/labels as the performance view. */
export const DASH_TABS = [
    { id: 'overview', label: () => i18n.t('perfOverview') },
    { id: 'funnel', label: () => i18n.t('Conversion funnel') },
    { id: 'k717', label: () => i18n.t('perf717') },
    { id: 'bottlenecks', label: () => i18n.t('perfBottlenecks') },
    { id: 'corrective', label: () => i18n.t('perfCorrective') },
    { id: 'operational', label: () => i18n.t('perfOperational') },
    { id: 'reporting', label: () => i18n.t('Reporting sites') },
    { id: 'hazard', label: () => i18n.t('perfHazard') },
    { id: 'location', label: () => i18n.t('perfLocation') },
    { id: 'people', label: () => i18n.t('perfPeople') },
    { id: 'risk', label: () => i18n.t('perfRisk') },
]

const TAB_IDS = new Set(DASH_TABS.map((t) => t.id))

/**
 * Resolve the dashboard panel id from the URL param.
 * Returns null when the param is missing/unknown (caller should redirect).
 */
export function resolveDashboardTab(tabParam) {
    if (!tabParam) {
        return null
    }
    return TAB_IDS.has(tabParam) ? tabParam : null
}

export const DEFAULT_FILTERS = {
    region: '',
    hazardGroup: '',
    hazard: '',
    verification: 'all',
    status: 'all',
    from: '',
    to: '',
    gran: 'year',
    interval: '',
    caStatus: '',
    level: 2,
    metric: 'signals',
    method: '',
}
