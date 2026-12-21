import { __ } from './i18n'
import { formatDay, minutesLabel } from './dates'
import type { TimelineItem } from './types'

/** One line of history, e.g. "changed the status to Done". Shared by the task timeline and the activity page. */
export function describeActivity(
  i: Pick<TimelineItem, 'activity_type' | 'from_value' | 'to_value'>,
  who: (user: string) => string,
  projectName: (name: string) => string,
): string {
  const to = i.to_value || ''
  const from = i.from_value || ''
  const people = (list: string) => list.split(',').map((u) => who(u.trim())).filter(Boolean).join(', ')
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
    case 'Visibility':
      return __('changed the visibility to {0}', __(to))
    case 'Requester':
      return __('changed the requester to {0}', who(to))
    case 'Team':
      return to ? __('moved it to team {0}', to) : __('removed it from the team')
    case 'Parent':
      return to ? __('made it a subtask of {0}', to) : __('made it a standalone task')
    case 'Start Date':
      return to ? __('set the start date to {0}', formatDay(to, true)) : __('removed the start date')
    case 'Estimate':
      return Number(to) > 0 ? __('set the estimate to {0}', minutesLabel(Number(to))) : __('removed the estimate')
    case 'Description':
      return __('edited the description')
    case 'Followers':
      // added people arrive in to_value, removed ones in from_value
      if (to && from) return __('added followers: {0}; removed: {1}', people(to), people(from))
      return to ? __('added followers: {0}', people(to)) : __('removed followers: {0}', people(from))
    case 'Checklist':
      return __('updated the checklist ({0})', to)
    case 'Tags':
      if (to && from) return __('added tags: {0}; removed: {1}', to, from)
      return to ? __('added tags: {0}', to) : __('removed tags: {0}', from)
    case 'Attachment Added':
      return __('attached {0}', to)
    case 'Attachment Removed':
      return __('removed the file {0}', to)
    case 'Department':
      return to ? __('set the department to {0}', to) : __('removed the department')
    default:
      return i.activity_type || ''
  }
}
