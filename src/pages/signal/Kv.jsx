import classes from './SignalPage.module.css'

export function Kv({ label, children }) {
    const empty =
        children === null ||
        children === undefined ||
        children === '' ||
        children === false
    return (
        <div className={classes.kv}>
            <div className={classes.k}>{label}</div>
            <div className={classes.v}>
                {empty ? <span className={classes.muted}>—</span> : children}
            </div>
        </div>
    )
}

export function Section({ title, children, actions }) {
    return (
        <section className={classes.section}>
            {(title || actions) && (
                <div className={classes.row} style={{ justifyContent: 'space-between' }}>
                    {title ? <h3 style={{ margin: 0 }}>{title}</h3> : <span />}
                    {actions}
                </div>
            )}
            {children}
        </section>
    )
}
