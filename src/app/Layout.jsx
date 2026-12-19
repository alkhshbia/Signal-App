import i18n from '@dhis2/d2-i18n'
import { SUPPORTED_LANGS as LANGS, langCode } from 'dhis2-i18n-kit'
import { useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import classes from '../App.module.css'
import { chooseLanguage } from '../domain/locale.js'
import { useApp } from './AppProvider.jsx'

/** WHO-style left nav: icon + label, grouped. */
/**
 * B-07: menu items the user cannot use are hidden. `need` names the can() action a page requires;
 * Setup and Help have none and stay visible so access problems can be diagnosed.
 */
export function visibleNavGroups(canDo, groups = NAV_GROUPS) {
    return groups
        .map((g) => ({ ...g, items: g.items.filter((it) => !it.need || canDo(it.need)) }))
        .filter((g) => g.items.length)
}

const NAV_GROUPS = [
    {
        id: 'chain',
        title: () => i18n.t('Surveillance chain'),
        items: [
            {
                to: '/incoming',
                need: 'dashboard',
                label: () => i18n.t('Incoming reports'),
                end: true,
                icon: '◇',
                also: ['/new', '/raw', '/triage', '/triage-ibs'],
            },
            { to: '/queues', label: () => i18n.t('Signals'), end: true, icon: '◎', need: 'dashboard' },
            {
                to: '/events',
                need: 'dashboard',
                label: () => i18n.t('Events'),
                end: true,
                icon: '☰',
                also: ['/ihr'],
            },
            {
                to: '/alerts',
                need: 'dashboard',
                label: () => i18n.t('Alerts'),
                end: true,
                icon: '⚑',
                also: ['/investigation'],
            },
        ],
    },
    {
        id: 'cases',
        title: () => i18n.t('Case records'),
        items: [
            { to: '/cases', label: () => i18n.t('Cases'), end: true, icon: '☰', need: 'dashboard' },
            { to: '/daily-cases', label: () => i18n.t('Daily cases'), end: true, icon: '☰', need: 'dashboard' },
        ],
    },
    {
        id: 'analysis',
        title: () => i18n.t('Analysis and reports'),
        items: [
            { to: '/dashboard', label: () => i18n.t('Dashboard'), end: false, icon: '▦' , need: 'dashboard' },
            { to: '/trends', label: () => i18n.t('Trend Analysis'), end: true, icon: '∿' , need: 'dashboard' },
            { to: '/reports', label: () => i18n.t('Reports'), end: true, icon: '▤' , need: 'dashboard' },
            { to: '/climate', label: () => i18n.t('Climate'), end: true, icon: '☁', need: 'dashboard' },
            { to: '/ibs', label: () => i18n.t('IBS thresholds'), end: true, icon: '▤' , need: 'dashboard' },
            { to: '/definitions', label: () => i18n.t('Definitions'), end: true, icon: '☰' , need: 'dashboard' },
            { to: '/reporting-sites', label: () => i18n.t('Reporting sites'), end: true, icon: '◉' , need: 'dashboard' },
            { to: '/partners', label: () => i18n.t('Partners'), end: true, icon: '☺' , need: 'dashboard' },
            { to: '/comms', label: () => i18n.t('Communications'), end: true, icon: '✉' , need: 'dashboard' },
            { to: '/products', label: () => i18n.t('Products'), end: true, icon: '▤' , need: 'dashboard' },
            { to: '/system-me', label: () => i18n.t('System M&E'), end: true, icon: '◎' , need: 'dashboard' },
        ],
    },
    {
        id: 'setup',
        title: () => i18n.t('Setup'),
        items: [
            { to: '/admin', label: () => i18n.t('Configuration'), end: false, icon: '⚙', need: 'configure' },
            { to: '/setup', label: () => i18n.t('Setup'), end: true, icon: '⬡' },
            { to: '/help', label: () => i18n.t('Help'), end: true, icon: '?' },
        ],
    },
]

/**
 * WHO Signal Surveillance chrome: WHO-blue app header + left sidebar.
 * DHIS2 platform shell remains outside; in-app chrome uses WHO institutional blue.
 */
export function Layout() {
    const { me, programInstalled, can } = useApp()
    const location = useLocation()
    // AppProvider already applied the language order (user choice, DHIS2 locale, configured default, English).
    const [lang, setLang] = useState(() => langCode(i18n.language))
    const pick = (value) => {
        setLang(chooseLanguage(value, { userId: me?.id }))
    }

    const linkClass = (isActive) =>
        [classes.sideLink, isActive ? classes.sideLinkActive : '']
            .filter(Boolean)
            .join(' ')

    return (
        <div className={classes.shell}>
            <header className={classes.appHeader} data-testid="signal-main-menu">
                <div className={classes.brand}>
                    <span className={classes.logo} aria-hidden="true">
                        ◉
                    </span>
                    <div>
                        <strong>{i18n.t('Signal management')}</strong>
                        <div className={classes.headerSub}>
                            {i18n.t('Signal Surveillance')}
                        </div>
                    </div>
                </div>

                <div className={classes.user}>
                    <select
                        className={classes.langSelect}
                        aria-label={i18n.t('Language')}
                        value={langCode(lang)}
                        onChange={(e) => pick(e.target.value)}
                    >
                        {LANGS.map((l) => (
                            <option key={l.value} value={l.value}>
                                {l.label}
                            </option>
                        ))}
                    </select>
                    <span className={classes.userName}>
                        {me?.displayName || ''}
                    </span>
                    {!programInstalled ? (
                        <NavLink to="/setup" className={classes.setupNeeded}>
                            {i18n.t('Setup needed')}
                        </NavLink>
                    ) : null}
                </div>
            </header>

            <div className={classes.body}>
                <aside
                    className={classes.sidebar}
                    aria-label={i18n.t('Main')}
                >
                    {visibleNavGroups(can).map((group) => (
                        <div key={group.id} className={classes.sideGroup}>
                            {group.title ? (
                                <div className={classes.sideGroupTitle}>
                                    {group.title()}
                                </div>
                            ) : null}
                            <nav className={classes.sideNav}>
                                {group.items.map((item) => (
                                    <NavLink
                                        key={item.to}
                                        to={item.to}
                                        end={item.end}
                                        className={({ isActive }) =>
                                            linkClass(
                                                isActive ||
                                                    (item.also || []).includes(
                                                        location.pathname
                                                    )
                                            )
                                        }
                                    >
                                        <span
                                            className={classes.sideIcon}
                                            aria-hidden="true"
                                        >
                                            {item.icon}
                                        </span>
                                        <span>{item.label()}</span>
                                    </NavLink>
                                ))}
                            </nav>
                        </div>
                    ))}
                </aside>

                <main className={classes.main} id="main" tabIndex={-1}>
                    <Outlet />
                </main>
            </div>
        </div>
    )
}
