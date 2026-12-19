/**
 * WHO §8.4–8.5 three-pillar risk assessment: Hazard / Exposure / Context.
 */
export const PILLAR_LEVELS = ['LOW', 'MODERATE', 'HIGH', 'VERY_HIGH']

const ORDER = { LOW: 0, MODERATE: 1, HIGH: 2, VERY_HIGH: 3 }

/**
 * Overall characterization = max of the three pillars (WHO-style conservative).
 */
export function characterizeRisk(pillars = {}) {
    const levels = [
        pillars.hazard,
        pillars.exposure,
        pillars.context,
    ].filter((l) => l && ORDER[l] != null)
    if (!levels.length) {
        return null
    }
    return levels.reduce((a, b) => (ORDER[b] > ORDER[a] ? b : a))
}

export function pillarsComplete(pillars = {}) {
    return !!(pillars.hazard && pillars.exposure && pillars.context)
}
