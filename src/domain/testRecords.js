/**
 * Records whose title marks them as test data.
 * The app does not install these. Existing records are kept and labeled.
 */
export function isTestSurveillanceRecord(signalOrTitle) {
    const title =
        typeof signalOrTitle === 'string'
            ? signalOrTitle
            : signalOrTitle?.a?.title ||
              signalOrTitle?.signalTitle ||
              signalOrTitle?.title ||
              ''
    return /\[DUMMY\s*\/\s*NOT REAL\]/i.test(String(title))
}
