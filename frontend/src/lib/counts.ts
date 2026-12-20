// List rows send counts ([done, total], a number of files) where an open task sends the items.
// The store keeps the counts in fields of their own, so a list reload never writes counts over the
// checklist, subtasks or files the task panel is showing (and saving).
import type { Task } from './types'

type Pair = [number, number]
const CLOSED = ['Done', 'Cancelled']
const isPair = (v: unknown): v is Pair => Array.isArray(v) && typeof v[0] === 'number'

/** Moves counts out of `checklist`, `subtasks` and `attachments`; items stay and their counts are worked out. */
export function splitCounts(row: Record<string, any>) {
  if (isPair(row.checklist)) {
    row.checklist_counts = row.checklist
    delete row.checklist
  } else if (Array.isArray(row.checklist)) {
    row.checklist_counts = [row.checklist.filter((i: any) => i.done).length, row.checklist.length]
  }
  if (isPair(row.subtasks)) {
    row.subtask_counts = row.subtasks
    delete row.subtasks
  } else if (Array.isArray(row.subtasks)) {
    row.subtask_counts = [row.subtasks.filter((s: any) => CLOSED.includes(s.status)).length, row.subtasks.length]
  }
  if (typeof row.attachments === 'number') {
    row.file_count = row.attachments
    delete row.attachments
  } else if (Array.isArray(row.attachments)) {
    row.file_count = row.attachments.length
  }
  return row
}

export function checklistCounts(t?: Partial<Task> | null): Pair | null {
  if (!t) return null
  if (t.checklist_counts) return t.checklist_counts
  return isPair(t.checklist) ? t.checklist : Array.isArray(t.checklist) ? (splitCounts({ checklist: t.checklist }).checklist_counts as Pair) : null
}

export function subtaskCounts(t?: Partial<Task> | null): Pair | null {
  if (!t) return null
  if (t.subtask_counts) return t.subtask_counts
  return isPair(t.subtasks) ? t.subtasks : Array.isArray(t.subtasks) ? (splitCounts({ subtasks: t.subtasks }).subtask_counts as Pair) : null
}

export function fileCount(t?: Partial<Task> | null): number {
  if (!t) return 0
  if (typeof t.file_count === 'number') return t.file_count
  return typeof t.attachments === 'number' ? t.attachments : Array.isArray(t.attachments) ? t.attachments.length : 0
}
