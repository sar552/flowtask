import { computed, onScopeDispose, reactive, ref, watch } from 'vue'
import { useRoute, useRouter, type LocationQuery } from 'vue-router'
import type { Filters } from './types'

export interface ListState {
  search: string
  sort: string
  group: string
  layout: 'list' | 'board'
  filters: Filters
}

const LIST_KEYS = ['status', 'priority', 'task_type', 'project', 'assigned_to', 'requested_by', 'tags'] as const
const FLAG_KEYS = ['overdue', 'completed', 'archived'] as const
const DATE_KEYS = ['created_from', 'created_to', 'due_from', 'due_to'] as const

/** The layout a page shows when its URL names none: All Tasks opens as the board (the owner, 2026-12-26). */
export function defaultLayout(path: string): ListState['layout'] {
  return path === '/tasks' ? 'board' : 'list'
}

/** A list page's state as its URL describes it (also used to update a saved view from the screen). */
export function parseListQuery(q: LocationQuery, defaults: Partial<ListState> = {}): ListState {
    const filters: Filters = {}
    for (const k of LIST_KEYS) {
      const v = q[k]
      if (typeof v === 'string' && v) (filters as any)[k] = v.split(',')
    }
    for (const k of FLAG_KEYS) if (q[k] === '1') (filters as any)[k] = true
    if (q.completed === '0') filters.completed = false
    for (const k of DATE_KEYS) if (typeof q[k] === 'string') (filters as any)[k] = q[k]
    return {
      search: typeof q.q === 'string' ? q.q : '',
      sort: typeof q.sort === 'string' ? q.sort : defaults.sort || '',
      group: typeof q.group === 'string' ? q.group : defaults.group || 'none',
      layout: q.layout === 'board' || q.layout === 'list' ? q.layout : defaults.layout || 'list',
      filters,
    }
}

/** Filters, search, sort and grouping kept in the URL, so a view can be bookmarked or shared. */
export function useListState(defaults: Partial<ListState> = {}) {
  const route = useRoute()
  const router = useRouter()
  const read = () => parseListQuery(route.query, defaults)

  const state = reactive<ListState>(read())

  // Opening a task only adds ?task= to the URL; nothing else may change then, or the list
  // reloads and the selection is lost. So copy over only what actually differs.
  watch(
    () => route.query,
    () => {
      const next = read()
      if (JSON.stringify(next.filters) !== JSON.stringify(state.filters)) state.filters = next.filters
      if (next.search !== state.search) state.search = next.search
      if (next.sort !== state.sort) state.sort = next.sort
      if (next.group !== state.group) state.group = next.group
      if (next.layout !== state.layout) state.layout = next.layout
    },
  )

  /** The search text the server sees: it follows the box 250 ms after typing stops. */
  const search = ref(state.search)
  let searchTimer: number | undefined
  watch(
    () => state.search,
    (v) => {
      window.clearTimeout(searchTimer)
      if (!v) search.value = ''
      else searchTimer = window.setTimeout(() => (search.value = v), 250)
    },
  )

  let timer: number | undefined
  watch(
    () => JSON.stringify(state),
    () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        const query: Record<string, string> = {}
        if (route.query.task) query.task = String(route.query.task)
        if (state.search) query.q = state.search
        if (state.sort && state.sort !== (defaults.sort || '')) query.sort = state.sort
        if (state.group && state.group !== (defaults.group || 'none')) query.group = state.group
        if (state.layout !== (defaults.layout || 'list')) query.layout = state.layout
        for (const k of LIST_KEYS) {
          const v = (state.filters as any)[k] as string[] | undefined
          if (v?.length) query[k] = v.join(',')
        }
        for (const k of FLAG_KEYS) if ((state.filters as any)[k] === true) query[k] = '1'
        if (state.filters.completed === false) query.completed = '0'
        for (const k of DATE_KEYS) if ((state.filters as any)[k]) query[k] = (state.filters as any)[k]
        if (JSON.stringify(query) !== JSON.stringify(route.query)) router.replace({ query })
      }, 250)
    },
  )

  // a page left within 250 ms of typing must not write its search onto the next page's URL
  onScopeDispose(() => {
    window.clearTimeout(timer)
    window.clearTimeout(searchTimer)
  })

  const activeFilters = computed(() => Object.keys(state.filters).filter((k) => {
    const v = (state.filters as any)[k]
    return Array.isArray(v) ? v.length : v !== undefined && v !== ''
  }).length)

  function clear() {
    state.filters = {}
    state.search = ''
  }

  return { state, search, activeFilters, clear }
}
