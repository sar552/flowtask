import { defineStore } from 'pinia'
import { ref } from 'vue'
import { call } from '@/lib/api'
import type { Filters } from '@/lib/types'

export interface SavedView {
  name: string
  title: string
  view_type: 'list' | 'board' | 'calendar'
  is_favorite: 0 | 1
  query: { route?: string; search?: string; sort?: string; group?: string; filters?: Filters }
}

export const useViews = defineStore('views', () => {
  const list = ref<SavedView[]>([])

  async function load() {
    list.value = await call<SavedView[]>('account.saved_views').catch(() => list.value)
  }
  async function remove(name: string) {
    list.value = list.value.filter((v) => v.name !== name)
    await call('account.delete_view', { name })
  }
  async function toggleFavorite(v: SavedView) {
    v.is_favorite = v.is_favorite ? 0 : 1
    await call('account.save_view', { name: v.name, values: { is_favorite: v.is_favorite } })
  }

  /** The route a saved view opens: its page plus the filters as URL parameters. */
  function link(v: SavedView) {
    const q = v.query || {}
    const query: Record<string, string> = {}
    if (q.search) query.q = q.search
    if (q.sort) query.sort = q.sort
    if (q.group && q.group !== 'none') query.group = q.group
    if (v.view_type === 'board') query.layout = 'board'
    for (const [k, val] of Object.entries(q.filters || {})) {
      if (Array.isArray(val) && val.length) query[k] = val.join(',')
      else if (val === true) query[k] = '1'
      else if (val === false && k === 'completed') query[k] = '0'
      else if (typeof val === 'string' && val) query[k] = val
    }
    return { path: q.route && q.route.startsWith('/') ? q.route : '/tasks', query }
  }

  return { list, load, remove, toggleFavorite, link }
})
