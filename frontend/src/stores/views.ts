import { defineStore } from 'pinia'
import { ref } from 'vue'
import { call } from '@/lib/api'
import { __ } from '@/lib/i18n'
import { useUI } from './ui'
import { defaultLayout } from '@/lib/useListState'
import type { Filters } from '@/lib/types'

export interface SavedView {
  name: string
  title: string
  view_type: 'list' | 'board' | 'calendar'
  is_favorite: 0 | 1
  sort_order_index?: number
  query: { route?: string; search?: string; sort?: string; group?: string; filters?: Filters }
}

export const useViews = defineStore('views', () => {
  const list = ref<SavedView[]>([])

  async function load() {
    list.value = await call<SavedView[]>('account.saved_views').catch(() => list.value)
  }
  /** Changes show at once; if the server refuses, the old state comes back with a message. */
  async function remove(name: string) {
    const before = list.value
    list.value = list.value.filter((v) => v.name !== name)
    try {
      await call('account.delete_view', { name })
    } catch (e) {
      list.value = before
      useUI().error(e)
      throw e
    }
  }
  async function change(v: SavedView, values: Partial<Pick<SavedView, 'title' | 'is_favorite'>>) {
    const before = { title: v.title, is_favorite: v.is_favorite }
    Object.assign(v, values)
    try {
      await call('account.save_view', { name: v.name, values })
    } catch (e) {
      Object.assign(v, before)
      useUI().error(e)
      throw e
    }
  }
  function toggleFavorite(v: SavedView) {
    return change(v, { is_favorite: v.is_favorite ? 0 : 1 })
  }
  function rename(v: SavedView, title: string) {
    return change(v, { title })
  }

  /** One place up or down among the views of the same group (favorites or the rest). */
  async function move(v: SavedView, dir: -1 | 1) {
    const group = list.value.filter((x) => !!x.is_favorite === !!v.is_favorite)
    const other = group[group.indexOf(v) + dir]
    if (!other) return
    const before = list.value
    const next = [...list.value]
    const a = next.indexOf(v)
    const b = next.indexOf(other)
    ;[next[a], next[b]] = [next[b], next[a]]
    list.value = next
    const changed = next.map((x, i) => [x, i] as const).filter(([x, i]) => x.sort_order_index !== i)
    changed.forEach(([x, i]) => (x.sort_order_index = i))
    try {
      await Promise.all(changed.map(([x, i]) => call('account.save_view', { name: x.name, values: { sort_order_index: i } })))
    } catch (e) {
      list.value = before
      useUI().error(e)
      throw e
    }
  }

  /** Replaces what a view shows with what is on screen now. */
  async function updateQuery(v: SavedView, query: SavedView['query'], viewType: SavedView['view_type']) {
    const before = { query: v.query, view_type: v.view_type }
    Object.assign(v, { query, view_type: viewType })
    try {
      await call('account.save_view', { name: v.name, values: { query, view_type: viewType } })
      useUI().toast(__('View updated'), 'success')
    } catch (e) {
      Object.assign(v, before)
      useUI().error(e)
      throw e
    }
  }

  /** The route a saved view opens: its page plus the filters as URL parameters. */
  function link(v: SavedView) {
    const q = v.query || {}
    const query: Record<string, string> = {}
    if (q.search) query.q = q.search
    if (q.sort) query.sort = q.sort
    if (q.group && q.group !== 'none') query.group = q.group
    const path = q.route && q.route.startsWith('/') ? q.route : '/tasks'
    // said only where it differs from what the page shows anyway, or the view never highlights
    const layout = v.view_type === 'board' ? 'board' : 'list'
    if (layout !== defaultLayout(path)) query.layout = layout
    for (const [k, val] of Object.entries(q.filters || {})) {
      if (Array.isArray(val) && val.length) query[k] = val.join(',')
      else if (val === true) query[k] = '1'
      else if (val === false && k === 'completed') query[k] = '0'
      else if (typeof val === 'string' && val) query[k] = val
    }
    return { path, query }
  }

  return { list, load, remove, toggleFavorite, rename, move, updateQuery, link }
})
