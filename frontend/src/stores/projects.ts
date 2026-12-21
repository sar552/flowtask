import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { call } from '@/lib/api'
import type { Project } from '@/lib/types'
import { useSession } from './session'

export const useProjects = defineStore('projects', () => {
  /** Active projects: the sidebar, pickers and filters use only these. */
  const list = ref<Project[]>([])
  const loaded = ref(false)
  const loading = ref(false)
  const error = ref<unknown>(null)
  /** Archived projects, loaded on their own when the Projects page or an archived project asks. */
  const archived = ref<Project[]>([])
  const archivedLoaded = ref(false)
  let pending: Promise<void> | null = null
  let pendingArchived: Promise<void> | null = null
  const map = computed(() => Object.fromEntries([...archived.value, ...list.value].map((p) => [p.name, p])))
  const favorites = computed(() => {
    const fav = new Set(useSession().prefs.favorite_projects || [])
    return list.value.filter((p) => fav.has(p.name))
  })

  /**
   * Loads the project list. A second call while the same list is on its way waits for it
   * instead of asking again. A failure is kept in `error` for the screens to show.
   */
  function load(): Promise<void> {
    if (!useSession().doesWork) return Promise.resolve()
    if (pending) return pending
    loading.value = true
    let mine: Promise<void> | null = null
    mine = (async () => {
      try {
        list.value = await call<Project[]>('workspace.list_projects', { include_archived: 0 })
        loaded.value = true
        error.value = null
      } catch (e) {
        error.value = e
      } finally {
        if (pending === mine) pending = null
        loading.value = false
      }
    })()
    pending = mine
    return mine as Promise<void>
  }

  function loadArchived(): Promise<void> {
    if (!useSession().doesWork) return Promise.resolve()
    if (pendingArchived) return pendingArchived
    let mine: Promise<void> | null = null
    mine = (async () => {
      try {
        archived.value = await call<Project[]>('workspace.list_projects', { archived_only: 1 })
        archivedLoaded.value = true
      } catch (e) {
        error.value = e
      } finally {
        if (pendingArchived === mine) pendingArchived = null
      }
    })()
    pendingArchived = mine
    return mine as Promise<void>
  }

  /** `modified`: the version the user started from; someone else's newer save is not overwritten. */
  async function save(values: Partial<Project>, name?: string, modified?: string) {
    const doc = await call<Project>('workspace.save_project', { values, name, modified })
    // archiving or restoring moves a project between the two lists
    await Promise.all([load(), archivedLoaded.value || values.archived !== undefined ? loadArchived() : null])
    return doc
  }

  function toggleFavorite(name: string) {
    const session = useSession()
    const fav = new Set(session.prefs.favorite_projects || [])
    fav.has(name) ? fav.delete(name) : fav.add(name)
    session.setPref('favorite_projects', [...fav])
  }

  /** The list the page brought with it (A-21). */
  function seed(rows: Project[]) {
    list.value = rows
    loaded.value = true
    error.value = null
  }

  return { list, loaded, loading, error, archived, archivedLoaded, map, favorites, load, loadArchived, save, toggleFavorite, seed }
})
