import { defineStore } from 'pinia'
import { reactive } from 'vue'
import { ApiError, call } from '@/lib/api'
import { __ } from '@/lib/i18n'
import { onRealtime } from '@/lib/realtime'
import type { Task, TaskPage, UserCard } from '@/lib/types'
import { useUI } from './ui'

type Listener = (name: string, event: string) => void

/**
 * One shared copy of every task the screen has seen. Lists keep names; rows read from here,
 * so an edit in the drawer shows up in every list at once.
 */
export const useTasks = defineStore('tasks', () => {
  const byName = reactive<Record<string, Task>>({})
  const users = reactive<Record<string, UserCard>>({})
  const listeners = new Set<Listener>()
  const inflight = new Map<string, Promise<Task | null>>()
  const recentlyMine = new Map<string, number>()

  function addUsers(map?: Record<string, UserCard>) {
    if (map) Object.assign(users, map)
  }

  function upsert(rows: Task[], map?: Record<string, UserCard>) {
    addUsers(map)
    for (const row of rows) {
      const current = byName[row.name]
      byName[row.name] = current ? Object.assign(current, row) : row
    }
  }

  function absorb(page: TaskPage): string[] {
    upsert(page.tasks, page.users)
    return page.tasks.map((t) => t.name)
  }

  async function fetchTask(name: string, force = false): Promise<Task | null> {
    if (!force && inflight.has(name)) return inflight.get(name)!
    const p = call<Task & { users: Record<string, UserCard> }>('tasks.get_task', { name })
      .then((t) => {
        addUsers(t.users)
        upsert([t])
        return byName[name]
      })
      .catch((e: ApiError) => {
        if (e.forbidden || e.missing) {
          delete byName[name]
          emit(name, 'removed')
          return null
        }
        throw e
      })
      .finally(() => inflight.delete(name))
    inflight.set(name, p)
    return p
  }

  function emit(name: string, event: string) {
    listeners.forEach((fn) => fn(name, event))
  }

  function subscribe(fn: Listener) {
    listeners.add(fn)
    return () => listeners.delete(fn)
  }

  /** Optimistic update: applied at once, rolled back with a message if the server refuses. */
  async function update(name: string, values: Record<string, any>) {
    const ui = useUI()
    const task = byName[name]
    const before: Record<string, any> = {}
    if (task) {
      for (const k of Object.keys(values)) before[k] = (task as any)[k]
      Object.assign(task, values)
    }
    recentlyMine.set(name, Date.now())
    try {
      const fresh = await call<Task & { users: Record<string, UserCard> }>('tasks.update_task', {
        name,
        values,
        modified: task?.modified,
      })
      addUsers(fresh.users)
      upsert([fresh])
      emit(name, 'updated')
      return byName[name]
    } catch (e) {
      if (task) Object.assign(task, before)
      if (e instanceof ApiError && e.conflict) await fetchTask(name, true)
      ui.error(e)
      throw e
    }
  }

  async function action(name: string, act: string, reason?: string | null, values?: Record<string, any>) {
    const task = byName[name]
    recentlyMine.set(name, Date.now())
    const fresh = await call<Task & { users: Record<string, UserCard> }>('tasks.task_action', {
      name,
      action: act,
      reason: reason || undefined,
      values: values || undefined,
      modified: task?.modified,
    })
    addUsers(fresh.users)
    upsert([fresh])
    emit(name, 'updated')
    return byName[name]
  }

  async function create(values: Record<string, any>) {
    const fresh = await call<Task & { users: Record<string, UserCard> }>('tasks.create_task', { values })
    addUsers(fresh.users)
    upsert([fresh])
    recentlyMine.set(fresh.name, Date.now())
    emit(fresh.name, 'created')
    return byName[fresh.name]
  }

  async function bulk(names: string[], values: Record<string, any>) {
    const ui = useUI()
    const before = names.map((n) => [n, { ...byName[n] }] as const)
    names.forEach((n) => byName[n] && Object.assign(byName[n], values))
    try {
      const res = await call<{ updated: string[]; failed: { name: string; error: string }[] }>('tasks.bulk_update', { names, values })
      for (const f of res.failed) {
        const old = before.find(([n]) => n === f.name)?.[1]
        if (old && byName[f.name]) Object.assign(byName[f.name], old)
      }
      await Promise.all(res.updated.map((n) => fetchTask(n, true)))
      res.updated.forEach((n) => emit(n, 'updated'))
      if (res.failed.length) ui.toast(__('{0} tasks could not be changed: {1}', res.failed.length, res.failed[0].error), 'error')
      return res
    } catch (e) {
      before.forEach(([n, old]) => byName[n] && Object.assign(byName[n], old))
      ui.error(e)
      throw e
    }
  }

  // live updates from other people (and our own other tabs)
  let pending = new Set<string>()
  let flushTimer: number | undefined
  onRealtime('flowtask', (msg: { task: string; kind: string; event?: string }) => {
    if (!msg?.task) return
    if (msg.kind === 'timeline') {
      emit(msg.task, 'timeline')
      return
    }
    pending.add(msg.task)
    window.clearTimeout(flushTimer)
    flushTimer = window.setTimeout(async () => {
      const names = [...pending]
      pending = new Set()
      for (const name of names) {
        const mine = Date.now() - (recentlyMine.get(name) || 0) < 1500
        if (!mine) await fetchTask(name, true).catch(() => undefined)
        emit(name, msg.event === 'created' ? 'created' : 'changed')
      }
    }, 250)
  })

  return { byName, users, upsert, absorb, addUsers, fetchTask, update, action, create, bulk, subscribe, emit }
})
