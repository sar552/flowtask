import { onBeforeUnmount, ref, shallowRef, watch, type Ref } from 'vue'
import { call } from './api'
import { useTasks } from '@/stores/tasks'
import { useUI } from '@/stores/ui'
import type { Filters, TaskPage } from './types'

export interface ListQuery {
  view: string
  filters?: Filters
  search?: string
  sort?: string
  project?: string
  method?: string
}

/**
 * A server-paginated task list. Keeps only names; the rows live in the task store.
 * Live changes re-run the first pages quietly (debounced), so other people's edits appear.
 */
/** `enabled`: hold the first load until it says yes (a project page waits to know the project exists). */
export function useTaskList(query: Ref<ListQuery>, pageSize = 50, enabled?: () => boolean) {
  const store = useTasks()
  const names = ref<string[]>([])
  const loading = ref(false)
  const loadingMore = ref(false)
  const hasMore = ref(false)
  const error = shallowRef<Error | null>(null)
  const loaded = ref(false)
  let seq = 0

  async function fetchPage(start: number, length: number) {
    const q = query.value
    return call<TaskPage>(q.method || 'tasks.list_tasks', {
      view: q.view,
      filters: q.filters && Object.keys(q.filters).length ? q.filters : undefined,
      search: q.search || undefined,
      sort: q.sort || undefined,
      project: q.project,
      start,
      page_length: length,
    })
  }

  async function load(silent = false) {
    if (enabled && !enabled()) return
    const my = ++seq
    if (!silent) loading.value = true
    error.value = null
    try {
      const length = silent ? Math.max(pageSize, Math.min(names.value.length, 200)) : pageSize
      const page = await fetchPage(0, length)
      if (my !== seq) return
      names.value = store.absorb(page)
      hasMore.value = page.has_more
      loaded.value = true
    } catch (e) {
      if (my !== seq) return
      error.value = e as Error
      if (silent) useUI().error(e)
    } finally {
      if (my === seq) loading.value = false
    }
  }

  async function loadMore() {
    if (!hasMore.value || loadingMore.value) return
    loadingMore.value = true
    const my = seq
    try {
      const page = await fetchPage(names.value.length, pageSize)
      if (my !== seq) return
      const more = store.absorb(page).filter((n) => !names.value.includes(n))
      names.value = [...names.value, ...more]
      hasMore.value = page.has_more
    } catch (e) {
      useUI().error(e)
    } finally {
      loadingMore.value = false
    }
  }

  let refreshTimer: number | undefined
  function scheduleRefresh() {
    window.clearTimeout(refreshTimer)
    refreshTimer = window.setTimeout(() => load(true), 700)
  }

  const off = store.subscribe((name, event) => {
    if (event === 'removed') names.value = names.value.filter((n) => n !== name)
    else if (event === 'created' || event === 'changed') scheduleRefresh()
  })
  onBeforeUnmount(() => {
    off()
    window.clearTimeout(refreshTimer)
  })

  watch(() => [query.value, enabled ? enabled() : true], () => load(), { deep: true, immediate: true })

  return { names, loading, loadingMore, hasMore, error, loaded, load, loadMore }
}
