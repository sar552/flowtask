import { defineStore } from 'pinia'
import { computed, reactive, ref, watch } from 'vue'
import { call } from '@/lib/api'
import { getBoot } from '@/lib/boot'
import { __ } from '@/lib/i18n'
import { useUI } from './ui'
import type { Prefs, TaskType } from '@/lib/types'

export const useSession = defineStore('session', () => {
  const boot = getBoot()
  const user = boot.user
  const level = boot.user.level
  /** Developers and managers: the whole workspace (Inbox, every readable task, reports). */
  const isStaff = level === 'manager' || level === 'developer'
  const isManager = level === 'manager'
  /** Does tasks like a developer (statuses, dates, timer, checklist) but sees only their own tasks. */
  const isWorker = level === 'worker'
  const doesWork = isStaff || isWorker
  const prefs = reactive<Prefs>({ ...boot.prefs })
  const settings = reactive({ ...boot.settings })
  const taskTypes = ref<TaskType[]>(boot.task_types)
  const typeMap = computed(() => Object.fromEntries(taskTypes.value.map((t) => [t.name, t])))
  const media = window.matchMedia('(prefers-color-scheme: dark)')
  const systemDark = ref(media.matches)
  media.addEventListener('change', (e) => (systemDark.value = e.matches))

  const resolvedTheme = computed(() =>
    prefs.theme === 'Dark' || (prefs.theme !== 'Light' && systemDark.value) ? 'dark' : 'light',
  )
  watch(
    resolvedTheme,
    (t) => {
      document.documentElement.dataset.theme = t
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#111113' : '#FFFFFF')
      try {
        localStorage.setItem('flowtask:theme', prefs.theme)
      } catch {
        /* private mode */
      }
    },
    { immediate: true },
  )

  let saveTimer: number | undefined
  const pending: Partial<Prefs> = {}
  /** What the server last confirmed, to put back if a save fails. */
  const saved: Partial<Prefs> = JSON.parse(JSON.stringify(boot.prefs))
  function setPref<K extends keyof Prefs>(key: K, value: Prefs[K]) {
    prefs[key] = value
    ;(pending as any)[key] = value
    window.clearTimeout(saveTimer)
    saveTimer = window.setTimeout(async () => {
      const values = { ...pending }
      for (const k of Object.keys(pending)) delete (pending as any)[k]
      try {
        await call('account.save_preferences', { values })
        Object.assign(saved, JSON.parse(JSON.stringify(values)))
      } catch (e) {
        // Undo only what is still showing the unsaved value; a newer choice is saved on its own.
        for (const [k, v] of Object.entries(values)) {
          if (JSON.stringify((prefs as any)[k]) === JSON.stringify(v) && !(k in pending)) (prefs as any)[k] = (saved as any)[k]
        }
        useUI().toast(__('Could not save your settings: {0}', e instanceof Error ? e.message : String(e)), 'error')
      }
    }, 400)
  }

  function cycleTheme() {
    const order: Prefs['theme'][] = ['System', 'Light', 'Dark']
    setPref('theme', order[(order.indexOf(prefs.theme) + 1) % order.length])
  }

  async function reloadTypes() {
    taskTypes.value = await call('workspace.task_types')
  }

  return { boot, user, level, isStaff, isManager, isWorker, doesWork, prefs, settings, taskTypes, typeMap, resolvedTheme, setPref, cycleTheme, reloadTypes }
})
