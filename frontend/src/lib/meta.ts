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

type Rights = { status: Status; can_work?: boolean; can_write?: boolean }

/**
 * Statuses this person may move the task to (mirrors the server). Whoever works the task (its
 * assignee, or anyone allowed while nobody is assigned) has every move; whoever only plans it
 * (whoever gave it, managers) may cancel it or take a cancellation back; anyone else none.
 * Flags a row does not carry leave the decision to the server.
 */
export function statusChoices(t: Rights): Status[] {
  const moves = STAFF_TRANSITIONS[t.status] || []
  if (t.can_work !== false) return moves
  if (t.can_write === false) return []
  return moves.filter((s) => t.status === 'Cancelled' || s === 'Cancelled')
}

/** The statuses to leave out of a status menu, for StatusPicker's `exclude`. */
export function statusExclude(t: Rights): Status[] {
  const ok = statusChoices(t)
  return STATUSES.filter((s) => s !== t.status && !ok.includes(s))
}
