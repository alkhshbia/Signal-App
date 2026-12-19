import { notify } from './notify.js'
import { loadSignal } from './store.js'
import { assignMany } from './workflow.js'

/**
 * B-01a: reassign the selected signals, then notify the new owner for every signal that was written (also when a later
 * batch failed). Returns the counts the form reports:
 * { done: [ids written], skipped: [{ id, reason }], failed: [ids], error, notFailed }
 */
export async function bulkReassign(signals, { owner, priority, reason }) {
    const res = await assignMany(signals, { owner, priority, reason })
    let notFailed = 0
    for (const s of res.done) {
        try {
            const full = await loadSignal(s.id)
            const r = await notify(full, {
                templateId: 'tpl_stage',
                spec: { users: [owner] },
                ctx: { reason },
                inbox: true,
            })
            if (r && r.status === 'FAILED') {
                notFailed++
            }
        } catch {
            notFailed++
        }
    }
    return {
        done: res.done.map((s) => s.id),
        skipped: res.skipped.map(({ sig, reason: why }) => ({ id: sig.id, reason: why })),
        failed: res.failed.map((s) => s.id),
        error: res.error,
        notFailed,
    }
}
