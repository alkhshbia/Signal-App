import i18n from '@dhis2/d2-i18n'
import {
    Button,
    ButtonStrip,
    Modal,
    ModalActions,
    ModalContent,
    ModalTitle,
    NoticeBox,
} from '@dhis2/ui'
import { useState } from 'react'

/**
 * Shared modal shell: validates via onSubmit returning true to close,
 * or throwing / returning false to keep open. Shows error NoticeBox.
 */
export function FormModal({
    title,
    children,
    onClose,
    onSubmit,
    submitLabel,
    destructive,
    large,
}) {
    const [error, setError] = useState('')
    const [busy, setBusy] = useState(false)
    // RE-05: typed input is never lost silently; closing with changes asks first.
    const [dirty, setDirty] = useState(false)
    const [confirming, setConfirming] = useState(false)
    const markDirty = () => setDirty(true)
    const requestClose = () => {
        if (busy) {return}
        if (dirty && !confirming) {
            setConfirming(true)
            return
        }
        onClose()
    }

    const handle = async () => {
        setError('')
        setBusy(true)
        try {
            const ok = await onSubmit((msg) => setError(msg || ''))
            if (ok !== false) {onClose()}
        } catch (e) {
            setError(e?.message || String(e))
        } finally {
            setBusy(false)
        }
    }

    return (
        <Modal large={large} onClose={busy ? undefined : requestClose}>
            <ModalTitle>{title}</ModalTitle>
            <ModalContent>
                {error ? (
                    <NoticeBox error title={i18n.t('Missing information')}>
                        {error}
                    </NoticeBox>
                ) : null}
                {confirming ? (
                    <NoticeBox warning title={i18n.t('Discard your changes?')}>
                        <ButtonStrip>
                            <Button small destructive onClick={onClose}>
                                {i18n.t('Discard changes')}
                            </Button>
                            <Button small onClick={() => setConfirming(false)}>
                                {i18n.t('Keep editing')}
                            </Button>
                        </ButtonStrip>
                    </NoticeBox>
                ) : null}
                <div
                    style={{ marginTop: error ? 12 : 0 }}
                    onInputCapture={markDirty}
                    onChangeCapture={markDirty}
                >
                    {children}
                </div>
            </ModalContent>
            <ModalActions>
                <ButtonStrip end>
                    <Button secondary disabled={busy} onClick={requestClose}>
                        {i18n.t('Cancel')}
                    </Button>
                    <Button
                        primary={!destructive}
                        destructive={!!destructive}
                        loading={busy}
                        onClick={handle}
                    >
                        {submitLabel || i18n.t('Save')}
                    </Button>
                </ButtonStrip>
            </ModalActions>
        </Modal>
    )
}
