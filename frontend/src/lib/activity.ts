import { __ } from './i18n'
import { formatDay } from './dates'
import type { TimelineItem } from './types'

/** One line of history, e.g. "changed the status to Done". Shared by the task timeline and the activity page. */
export function describeActivity(
  i: Pick<TimelineItem, 'activity_type' | 'from_value' | 'to_value'>,
  who: (user: string) => string,
  projectName: (name: string) => string,
): string {
  const to = i.to_value || ''
  switch (i.activity_type) {
    case 'Created':
      return __('created the task')
    case 'Status':
      return __('changed the status to {0}', __(to))
    case 'Assignment':
      return to ? __('assigned it to {0}', who(to)) : __('removed the assignee')
    case 'Priority':
      return __('set the priority to {0}', __(to || 'No Priority'))
    case 'Due Date':
      return to ? __('set the due date to {0}', formatDay(to, true)) : __('removed the due date')
    case 'Project':
      return to ? __('moved it to {0}', projectName(to)) : __('removed it from the project')
    case 'Type':
      return __('changed the type to {0}', __(to))
    case 'Title':
      return __('renamed the task')
    case 'Completed':
      return __('completed the task')
    case 'Reopened':
      return __('reopened the task')
    case 'Confirmed':
      return __('confirmed the work is done')
    case 'Reopen Requested':
      return __('asked to reopen the task')
    case 'Info Requested':
      return __('asked for more information')
    case 'Replied':
      return __('replied to the question')
    case 'Duplicate':
      return __('marked it as a duplicate of {0}', to)
    case 'Archived':
      return __('archived the task')
    case 'Restored':
      return __('restored the task')
    default:
      return i.activity_type || ''
  }
}
