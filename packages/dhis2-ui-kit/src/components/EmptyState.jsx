import i18n from '@dhis2/d2-i18n'
import { NoticeBox } from '@dhis2/ui'
import PropTypes from 'prop-types'
import styles from './EmptyState.module.css'

/**
 * Consistent empty / error / warning panel for App Platform pages.
 */
export function EmptyState({ title, children, error, warning, action }) {
    if (error) {
        return (
            <div className={styles.notice} role="alert">
                <NoticeBox error title={title || i18n.t('Error')}>
                    {children}
                    {action}
                </NoticeBox>
            </div>
        )
    }
    if (warning) {
        return (
            <div className={styles.notice} role="status">
                <NoticeBox warning title={title || i18n.t('Notice')}>
                    {children}
                    {action}
                </NoticeBox>
            </div>
        )
    }
    return (
        <div className={styles.emptyState} role="status">
            {title ? <h2 className={styles.sectionTitle}>{title}</h2> : null}
            <p className={styles.muted}>{children}</p>
            {action}
        </div>
    )
}

EmptyState.propTypes = {
    title: PropTypes.node,
    children: PropTypes.node,
    error: PropTypes.bool,
    warning: PropTypes.bool,
    action: PropTypes.node,
}
