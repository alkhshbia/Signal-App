/**
 * dhis2-app-kit — umbrella re-exports for the dhis2-* workspace packages.
 *
 * Prefer importing a focused package (`dhis2-data`, `dhis2-scoring`, …) in new apps.
 * This entry keeps existing `import { … } from 'dhis2-app-kit'` working.
 *
 * @example
 * import { initApi, get, dsGet, useToast, PageHeader, compute717 } from 'dhis2-app-kit'
 */

export {
    ApiError,
    initApi,
    getDataStoreNamespace,
    CONTEXT,
    API,
    APP_URL,
    get,
    post,
    put,
    del,
    patch,
    rawRequest,
    dsGet,
    dsSet,
    findById,
    exists,
    getOrNull,
    newUid,
    isoNow,
    parseUtc,
    utcStamp,
    fmtDate,
    fmtDateTime,
    localDateInput,
    fmtDuration,
    setTimeZone,
    getTimeZone,
} from 'dhis2-data'

export {
    trackerImport,
    invertIdMap,
    toSignal,
    attachEvents,
    attrList,
    dvList,
    resolveTrackerOuScope,
    withTrackerOuScope,
} from 'dhis2-tracker'

export {
    evaluate,
    isoWeek,
    weekStart,
    weekEnd,
    lastWeeks,
    seedRulesFromNames,
} from 'dhis2-rules'

export {
    computeQira,
    qiraSkipped,
    BASIC,
    computeBasic,
    riskAtLeast,
    ERAS,
    ACTION_TO_ERA,
    DEFAULT_TAXONOMY,
    JEE_AREAS,
    eraLabel,
    dayOf,
    daysBetween,
    compute717,
    validateMilestones,
    median,
    kpis,
    isEvent,
    CELL_CLASS,
    yearOf,
    periodKey,
} from 'dhis2-scoring'

export {
    renderTemplate,
    sendEmail,
    sendInbox,
    smtpConfigured,
    collectEmails,
    usersOfGroup,
    usersByName,
    sanitizeHtml,
    isHtml,
    textToHtml,
    htmlToText,
    emailHtml,
} from 'dhis2-notify'

export {
    downloadCsv,
    rowsToCsv,
    parseCsv,
    printPage,
    buildDocx,
    blocksToPdf,
    elementToPdf,
    pdfLibs,
} from 'dhis2-report'

export {
    SUPPORTED_LANGS,
    langCode,
    isRtl,
    textDirection,
    applyDocumentDirection,
    setAppLanguage,
    readStoredLanguage,
} from 'dhis2-i18n-kit'

export { resolveRoles, can } from 'dhis2-permissions'

export {
    PageHeader,
    LoadingMask,
    EmptyState,
    useToast,
    useBootQuery,
} from 'dhis2-ui-kit'
