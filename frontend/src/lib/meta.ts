import type { Priority, Status, Urgency } from './types'

export const STATUSES: Status[] = ['Inbox', 'To Do', 'In Progress', 'Waiting', 'In Review', 'Done', 'Cancelled']
export const BOARD_STATUSES: Status[] = ['Inbox', 'To Do', 'In Progress', 'Waiting', 'In Review', 'Done']
export const OPEN_STATUSES: Status[] = ['Inbox', 'To Do', 'In Progress', 'Waiting', 'In Review']
export const PRIORITIES: Priority[] = ['Urgent', 'High', 'Medium', 'Low', 'No Priority']
export const URGENCIES: Urgency[] = ['Low', 'Medium', 'High', 'Urgent']

export const STATUS_COLOR: Record<Status, string> = {
  Inbox: 'var(--text-3)',
  'To Do': 'var(--text-2)',
  'In Progress': 'var(--info)',
  Waiting: 'var(--warning)',
  'In Review': 'var(--review)',
  Done: 'var(--success)',
  Cancelled: 'var(--text-3)',
}

export const PRIORITY_RANK: Record<Priority, number> = { Urgent: 1, High: 2, Medium: 3, Low: 4, 'No Priority': 5 }

/** Statuses a developer can pick from a given status (mirrors the server rules). */
export const STAFF_TRANSITIONS: Record<Status, Status[]> = {
  Inbox: ['To Do', 'In Progress', 'Waiting', 'In Review', 'Done', 'Cancelled'],
  'To Do': ['Inbox', 'In Progress', 'Waiting', 'In Review', 'Done', 'Cancelled'],
  'In Progress': ['To Do', 'Waiting', 'In Review', 'Done', 'Cancelled'],
  Waiting: ['To Do', 'In Progress', 'In Review', 'Done', 'Cancelled'],
  'In Review': ['To Do', 'In Progress', 'Waiting', 'Done', 'Cancelled'],
  Done: ['To Do', 'In Progress', 'In Review'],
  Cancelled: ['Inbox', 'To Do'],
}

export function canMove(from: Status, to: Status): boolean {
  return from === to || STAFF_TRANSITIONS[from].includes(to)
}
