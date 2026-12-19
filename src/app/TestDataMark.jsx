import i18n from '@dhis2/d2-i18n'
import { isTestSurveillanceRecord } from '../domain/testRecords.js'

/** Visible mark so a dummy title is not read as a live alert. */
export function TestDataMark({ record }) {
    if (!isTestSurveillanceRecord(record)) {
        return null
    }
    return (
        <span
            style={{
                display: 'inline-block',
                marginInlineStart: 6,
                padding: '0 6px',
                borderRadius: 3,
                background: '#fff3cd',
                color: '#664d03',
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: 0.2,
            }}
        >
            {i18n.t('Test data')}
        </span>
    )
}
