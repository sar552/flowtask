import { __ } from './i18n'
import { useSession } from '@/stores/session'
import { useUI } from '@/stores/ui'
import type { Task } from './types'

/**
 * Asks why tasks are being cancelled. The server refuses to cancel someone else's request
 * without a reason (they are told why), so the reason is required exactly then and
 * optional for one's own tasks. Resolves to the text ('' when skipped) or null when the
 * user backs out.
 */
export function askCancelReason(tasks: Pick<Task, 'requested_by'>[]): Promise<string | null> {
  const me = useSession().user.name
  const needText = tasks.some((t) => !!t.requested_by && t.requested_by !== me)
  const many = tasks.length > 1
  return useUI().ask({
    title: many ? __('Cancel {0} tasks', tasks.length) : __('Cancel task'),
    placeholder: needText ? (many ? __('Reason the requesters will see') : __('Reason the requester will see')) : __('Reason (optional)'),
    needText,
    confirmLabel: many ? __('Cancel tasks') : __('Cancel task'),
    danger: true,
  })
}
