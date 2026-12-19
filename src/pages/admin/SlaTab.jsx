import i18n from '@dhis2/d2-i18n'
import {
    InputField,
} from '@dhis2/ui'
import classes from '../../App.module.css'
import { optLabel } from '../../domain/options.js'

export function SlaTab({ draft, mark }) {
    const s = draft.sla || {}
    return (
        <div className={`${classes.section} ${classes.formGrid}`}>
            <InputField
                type="number"
                label={i18n.t('Detection target (days)')}
                value={String(s.detectionD ?? 7)}
                onChange={({ value }) =>
                    mark('sla.detectionD', Number(value) || 1)
                }
                dense
            />
            <InputField
                type="number"
                label={i18n.t('Notification target (hours)')}
                value={String(s.notificationH ?? 24)}
                onChange={({ value }) =>
                    mark('sla.notificationH', Number(value) || 1)
                }
                dense
            />
            <InputField
                type="number"
                label={i18n.t('Response target (days)')}
                value={String(s.responseD ?? 7)}
                onChange={({ value }) =>
                    mark('sla.responseD', Number(value) || 1)
                }
                dense
            />
            <InputField
                type="number"
                label={i18n.t('Triage SLA (hours)')}
                value={String(s.triageH ?? 24)}
                onChange={({ value }) =>
                    mark('sla.triageH', Number(value) || 1)
                }
                dense
            />
            <InputField
                type="number"
                label={i18n.t('Verification SLA (hours)')}
                value={String(s.verificationH ?? 24)}
                onChange={({ value }) =>
                    mark('sla.verificationH', Number(value) || 1)
                }
                dense
            />
            <InputField
                type="number"
                label={i18n.t('Risk assessment SLA (hours)')}
                value={String(s.riskH ?? 24)}
                onChange={({ value }) => mark('sla.riskH', Number(value) || 1)}
                dense
            />
            <InputField
                type="number"
                label={i18n.t('Warn at % of SLA')}
                value={String(s.warnPct ?? 75)}
                onChange={({ value }) =>
                    mark('sla.warnPct', Number(value) || 75)
                }
                dense
            />
            <div className={classes.span2}>
                <h3>{i18n.t('Review defaults (days)')}</h3>
            </div>
            {['LOW', 'MODERATE', 'HIGH', 'VERY_HIGH'].map((r) => (
                <InputField
                    key={r}
                    type="number"
                    label={optLabel('risk', r)}
                    value={String(s.review?.[r] ?? 7)}
                    onChange={({ value }) =>
                        mark(`sla.review.${r}`, Number(value) || 1)
                    }
                    dense
                />
            ))}
        </div>
    )
}
