import { useAlert } from '@dhis2/app-runtime'

/**
 * Thin toast wrapper around @dhis2/app-runtime `useAlert`.
 * @example
 * const toast = useToast()
 * toast('Saved', { success: true })
 * toast({ message: 'Failed', critical: true })
 */
export function useToast() {
    const { show } = useAlert(
        (opts) => (typeof opts === 'string' ? opts : opts?.message || ''),
        (opts) => {
            if (typeof opts === 'string') {
                return { success: true, duration: 4000 }
            }
            const {
                success,
                critical,
                warning,
                duration = 4000,
                ...rest
            } = opts || {}
            return { success, critical, warning, duration, ...rest }
        }
    )
    return show
}
