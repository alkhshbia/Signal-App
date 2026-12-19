import i18n from '@dhis2/d2-i18n'
import { NoticeBox } from '@dhis2/ui'
import PropTypes from 'prop-types'
import { aiCfg, aiExternalProvider } from '../domain/ai.js'

/**
 * App Hub review: a short notice wherever data can leave DHIS2 for a hosted AI provider.
 * Shows nothing when AI is off or runs on a local server.
 */
export function ExternalAiNotice({ ai }) {
    const provider = aiExternalProvider(ai || aiCfg())
    if (!provider) {
        return null
    }
    return (
        <NoticeBox warning title={i18n.t('External AI provider in use')}>
            {i18n.t(
                'AI requests are sent to {{provider}}, an external service outside this DHIS2 server. Only the shared facts are sent (no reporter details), but check that your data protection rules allow it.',
                { provider, interpolation: { escapeValue: false } }
            )}
        </NoticeBox>
    )
}

ExternalAiNotice.propTypes = {
    ai: PropTypes.object,
}
