import { computed, reactive, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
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

/** Filters, search, sort and grouping kept in the URL, so a view can be bookmarked or shared. */
export function useListState(defaults: Partial<ListState> = {}) {
  const route = useRoute()
  const router = useRouter()

  function read(): ListState {
    const q = route.query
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
      layout: q.layout === 'board' ? 'board' : defaults.layout || 'list',
      filters,
    }
  }

  const state = reactive<ListState>(read())

  watch(
    () => route.query,
    () => Object.assign(state, read()),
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

  const activeFilters = computed(() => Object.keys(state.filters).filter((k) => {
    const v = (state.filters as any)[k]
    return Array.isArray(v) ? v.length : v !== undefined && v !== ''
  }).length)

  function clear() {
    state.filters = {}
    state.search = ''
  }

  return { state, activeFilters, clear }
}
