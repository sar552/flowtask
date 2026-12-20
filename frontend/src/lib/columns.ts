import { ref, watch, type Ref } from 'vue'
import { useSession } from '@/stores/session'

/** Optional columns of the task list; the title, status and ID are always shown. */
export const ALL_COLUMNS = ['type', 'requester', 'project', 'due', 'priority', 'assignee', 'tags'] as const
export type Column = (typeof ALL_COLUMNS)[number]
export const COLUMN_LABELS: Record<Column, string> = {
  type: 'Type',
  requester: 'Requester',
  project: 'Project',
  due: 'Due date',
  priority: 'Priority',
  assignee: 'Assignee',
  tags: 'Tags',
}
export const DEFAULT_COLUMNS: Column[] = ['type', 'project', 'due', 'priority', 'assignee', 'tags']
/** Triage needs who asked and when, plus the fields set while accepting. */
export const INBOX_COLUMNS: Column[] = ['type', 'requester', 'project', 'due', 'priority', 'assignee']

const known = (cols: unknown[]) => cols.filter((c): c is string => (ALL_COLUMNS as readonly unknown[]).includes(c))

/** The columns a view shows, saved per view in the user's preferences on the server, so they
 *  follow the user to another browser. A choice made before that (kept in this browser) is used
 *  once and then saved to the server. */
export function useColumns(view: string, defaults: readonly string[] = DEFAULT_COLUMNS): Ref<string[]> {
  const session = useSession()
  const fromServer = session.prefs.list_columns?.[view]
  let initial = [...defaults]
  let migrate = false
  if (Array.isArray(fromServer)) initial = known(fromServer)
  else {
    try {
      const saved = JSON.parse(localStorage.getItem(`flowtask:columns:${view}`) || 'null')
      if (Array.isArray(saved)) ((initial = known(saved)), (migrate = true))
    } catch {
      /* private mode or bad data: use the defaults */
    }
  }
  const columns = ref<string[]>(initial)
  const save = (v: string[]) => {
    const all = session.prefs.list_columns && !Array.isArray(session.prefs.list_columns) ? session.prefs.list_columns : {}
    session.setPref('list_columns', { ...all, [view]: [...v] })
  }
  if (migrate) save(initial)
  watch(columns, save, { deep: true })
  return columns
}
