import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { call } from '@/lib/api'
import type { Project } from '@/lib/types'
import { useSession } from './session'

export const useProjects = defineStore('projects', () => {
  const list = ref<Project[]>([])
  const loaded = ref(false)
  const map = computed(() => Object.fromEntries(list.value.map((p) => [p.name, p])))
  const favorites = computed(() => {
    const fav = new Set(useSession().prefs.favorite_projects || [])
    return list.value.filter((p) => fav.has(p.name))
  })

  async function load(includeArchived = false) {
    if (!useSession().isStaff) return
    list.value = await call<Project[]>('workspace.list_projects', { include_archived: includeArchived ? 1 : 0 })
    loaded.value = true
  }

  async function save(values: Partial<Project>, name?: string) {
    const doc = await call<Project>('workspace.save_project', { values, name })
    await load()
    return doc
  }

  function toggleFavorite(name: string) {
    const session = useSession()
    const fav = new Set(session.prefs.favorite_projects || [])
    fav.has(name) ? fav.delete(name) : fav.add(name)
    session.setPref('favorite_projects', [...fav])
  }

  return { list, loaded, map, favorites, load, save, toggleFavorite }
})
