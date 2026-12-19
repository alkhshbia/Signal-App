import { useConfig, useDataEngine } from '@dhis2/app-runtime'
import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useState,
} from 'react'
import { initApi } from '../domain/api.js'
import { cfg, loadConfig } from '../domain/config.js'
import { applyLocaleSettings } from '../domain/locale.js'
import { checkOverdue } from '../domain/notify.js'
import {
    S,
    can,
    loadOrgUnits,
    loadSession,
    ensureSignals as ensureSignalsStore,
    loadSignals,
    serverListsReady,
} from '../domain/store.js'

const AppContext = createContext(null)

/**
 * Boots domain API + session/config/OU/signals once, then exposes a React-friendly
 * view of the module singleton `S` (bump `version` after loads so consumers re-render).
 *
 * Tracker/signal load failures are soft: Setup and Help remain reachable.
 */
export function AppProvider({ children }) {
    const dataEngine = useDataEngine()
    const config = useConfig()
    const [ready, setReady] = useState(false)
    const [error, setError] = useState(null)
    const [warning, setWarning] = useState(null)
    const [version, setVersion] = useState(0)

    const bump = useCallback(() => setVersion((v) => v + 1), [])

    const refreshSignals = useCallback(async () => {
        // G-13: in server mode, with the full set never loaded, lists re-read their page from the server (the
        // version bump below), so a refresh does not load every signal.
        if (S.signalsLoaded || !serverListsReady()) {
            await loadSignals()
        }
        setWarning(S.signalsWarning || null)
        bump()
        return S.signals
    }, [bump])

    // G-13: pages that need every signal call this; it loads the full set once and re-renders.
    const ensureSignals = useCallback(async () => {
        const had = S.signalsLoaded
        await ensureSignalsStore()
        if (!had) {
            setWarning(S.signalsWarning || null)
            bump()
        }
        return S.signals
    }, [bump])

    const reloadConfig = useCallback(async () => {
        await loadConfig()
        applyLocaleSettings({ config: cfg(), me: S.me })
        bump()
        return cfg()
    }, [bump])

    useEffect(() => {
        let cancelled = false
        ;(async () => {
            try {
                initApi({ dataEngine, config })
                await loadSession()
                await loadConfig()
                applyLocaleSettings({ config: cfg(), me: S.me })
                try {
                    await loadOrgUnits()
                } catch (e) {
                    console.warn('loadOrgUnits', e)
                    if (!cancelled) {
                        setWarning(e?.message || String(e))
                    }
                }
                // Soft: never block boot on tracker OU scope / 409s.
                // G-13: once an administrator has filled the list field, lists read one page from the server and
                // boot does not wait for every signal; pages that need them load the set on demand (ensureSignals).
                const serverMode = S.programInstalled && serverListsReady()
                if (!serverMode) {
                    await loadSignals()
                }
                // L-02: overdue reminders run once signals are loaded, for users who may notify.
                const remind = () => {
                    if (can('notify') && S.signalsPagination?.complete !== false) {
                        checkOverdue(S.signals).catch((e) =>
                            console.warn('checkOverdue', e)
                        )
                    }
                }
                if (serverMode) {
                    if (can('notify')) {
                        ensureSignalsStore()
                            .then(remind)
                            .catch((e) => console.warn('checkOverdue', e))
                    }
                } else {
                    remind()
                }
                if (!cancelled) {
                    setWarning(S.signalsWarning || null)
                    setError(null)
                    bump()
                    setReady(true)
                }
            } catch (e) {
                console.error(e)
                if (!cancelled) {
                    // Session/config failure — still mark ready so Setup/Help show
                    // when program is missing; keep a fatal banner for auth/API death.
                    const msg = e?.message || String(e)
                    const soft =
                        /organisation unit/i.test(msg) ||
                        /NO_ORG_UNITS/i.test(msg) ||
                        e?.status === 409
                    if (soft) {
                        S.signals = S.signals || []
                        S.signalsWarning = msg
                        setWarning(msg)
                        setError(null)
                    } else {
                        setError(msg)
                    }
                    bump()
                    setReady(true)
                }
            }
        })()
        return () => {
            cancelled = true
        }
    }, [dataEngine, config, bump])

    const value = useMemo(
        () => ({
            ready,
            error,
            warning,
            refreshSignals,
            ensureSignals,
            signalsLoaded: S.signalsLoaded,
            reloadConfig,
            me: S.me,
            roles: S.roles,
            S,
            cfg: cfg(),
            can,
            version,
            programInstalled: S.programInstalled,
            superuser: S.superuser,
            signalsWarning: S.signalsWarning || warning,
        }),
        [ready, error, warning, refreshSignals, ensureSignals, reloadConfig, version]
    )

    return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp() {
    const ctx = useContext(AppContext)
    if (!ctx) {
        throw new Error('useApp must be used within AppProvider')
    }
    return ctx
}

export { S, can }
export { cfg }
