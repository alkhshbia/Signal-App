import { CircularLoader } from '@dhis2/ui'
import PropTypes from 'prop-types'
import styles from './LoadingMask.module.css'

/** Centered loader with optional label — drop-in for any app boot/gate screen. */
export function LoadingMask({ label }) {
    return (
        <div className={styles.loading} role="status">
            <CircularLoader />
            {label ? <span>{label}</span> : null}
        </div>
    )
}

LoadingMask.propTypes = {
    label: PropTypes.node,
}
