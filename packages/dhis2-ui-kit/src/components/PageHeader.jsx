import PropTypes from 'prop-types'
import styles from './PageHeader.module.css'

/**
 * Standard page title + optional action slot (DHIS2 Design System spacing).
 * Reusable across App Platform apps.
 */
export function PageHeader({ title, children }) {
    return (
        <div className={styles.pageHeader}>
            <h1 className={styles.pageTitle}>{title}</h1>
            {children ? <div className={styles.pageActions}>{children}</div> : null}
        </div>
    )
}

PageHeader.propTypes = {
    title: PropTypes.node.isRequired,
    children: PropTypes.node,
}
