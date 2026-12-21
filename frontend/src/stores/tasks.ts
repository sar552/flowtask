import { defineStore } from 'pinia'
import { reactive } from 'vue'
import { ApiError, call } from '@/lib/api'
import { __, count } from '@/lib/i18n'
import { onRealtime } from '@/lib/realtime'
import type { Task, TaskPage, UserCard } from '@/lib/types'
import { splitCounts } from '@/lib/counts'
import { useUI } from './ui'
import { getBoot } from '@/lib/boot'

type Listener = (name: string, event: string) => void

/**
 * One shared copy of every task the screen has seen. Lists keep names; rows read from here,
 * so an edit in the drawer shows up in every list at once.
 */
export const useTasks = defineStore('tasks', () => {
  const byName = reactive<Record<string, Task>>({})
  // My own card is always known: pickers that start with me (Accept, New task) must show my name,
  // even when no loaded task carries it yet (a fresh Inbox holds only unassigned requests).
  const me = getBoot().user
  const users = reactive<Record<string, UserCard>>({ [me.name]: { name: me.name, full_name: me.full_name || me.name, image: me.image ?? null } })
  const listeners = new Set<Listener>()
  const inflight = new Map<string, Promise<Task | null>>()
  const recentlyMine = new Map<string, number>()
  // Saves of one task go out one after another, each with the timestamp the previous one returned:
  // two quick edits are not a conflict. Values not yet confirmed stay on top of server answers.
  const queues = new Map<string, Promise<unknown>>()
  const unconfirmed = new Map<string, Map<number, Record<string, any>>>()
  let editSeq = 0

  function enqueue<T>(name: string, job: () => Promise<T>): Promise<T> {
    const run = (queues.get(name) || Promise.resolve()).catch(() => undefined).then(job)
    queues.set(name, run)
    run.catch(() => undefined).finally(() => queues.get(name) === run && queues.delete(name))
    return run
  }
  function settled(names: string[]) {
    return Promise.all(names.map((n) => (queues.get(n) || Promise.resolve()).catch(() => undefined)))
  }
  function overlay(name: string) {
    const task = byName[name]
    const edits = unconfirmed.get(name)
    if (task && edits) for (const values of edits.values()) Object.assign(task, values)
    if (task) splitCounts(task)
  }

  function addUsers(map?: Record<string, UserCard>) {
    if (map) Object.assign(users, map)
  }

  function upsert(rows: Task[], map?: Record<string, UserCard>) {
    addUsers(map)
    for (const row of rows) {
      splitCounts(row)
      const current = byName[row.name]
      byName[row.name] = current ? Object.assign(current, row) : row
      overlay(row.name)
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

  /** Optimistic update: applied at once, saved in order, rolled back with a message if the server refuses. */
  async function update(name: string, values: Record<string, any>) {
    const ui = useUI()
    const task = byName[name]
    const id = ++editSeq
    const before: Record<string, any> = {}
    if (task) {
      for (const k of Object.keys(values)) before[k] = (task as any)[k]
      Object.assign(task, values)
      splitCounts(task)
    }
    if (!unconfirmed.has(name)) unconfirmed.set(name, new Map())
    unconfirmed.get(name)!.set(id, values)
    recentlyMine.set(name, Date.now())
    return enqueue(name, async () => {
      try {
        const fresh = await call<Task & { users: Record<string, UserCard> }>('tasks.update_task', {
          name,
          values,
          modified: byName[name]?.modified,
        })
        unconfirmed.get(name)?.delete(id)
        recentlyMine.set(name, Date.now())
        addUsers(fresh.users)
        upsert([fresh])
        emit(name, 'updated')
        return byName[name]
      } catch (e) {
        unconfirmed.get(name)?.delete(id)
        const current = byName[name] as any
        // undo only what this edit set and nothing newer has changed since
        if (current) for (const k of Object.keys(values)) if (current[k] === values[k]) current[k] = before[k]
        overlay(name)
        if (e instanceof ApiError && e.conflict) await fetchTask(name, true).catch(() => undefined)
        ui.error(e)
        throw e
      }
    })
  }

  function action(name: string, act: string, reason?: string | null, values?: Record<string, any>) {
    recentlyMine.set(name, Date.now())
    return enqueue(name, async () => {
      const fresh = await call<Task & { users: Record<string, UserCard> }>('tasks.task_action', {
        name,
        action: act,
        reason: reason || undefined,
        values: values || undefined,
        modified: byName[name]?.modified,
      })
      recentlyMine.set(name, Date.now())
      addUsers(fresh.users)
      upsert([fresh])
      emit(name, 'updated')
      return byName[name]
    })
  }

  /** Board drag-and-drop: the column and position change together. */
  function move(name: string, status: string, before: string | null, after: string | null, reason?: string | null) {
    recentlyMine.set(name, Date.now())
    return enqueue(name, async () => {
      const fresh = await call<Task & { users: Record<string, UserCard> }>('tasks.move_task', {
        name,
        status,
        before: before || undefined,
        after: after || undefined,
        reason: reason || undefined,
        modified: byName[name]?.modified,
      })
      recentlyMine.set(name, Date.now())
      addUsers(fresh.users)
      upsert([fresh])
      emit(name, 'updated')
      return byName[name]
    })
  }

  /** Adds or removes tags by difference, so two people tagging at the same time both keep theirs. */
  function tags(name: string, change: { add?: string[]; remove?: string[] }) {
    return enqueue(name, async () => {
      const fresh = await call<Task & { users: Record<string, UserCard> }>('tasks.set_tags', { name, add: change.add, remove: change.remove })
      upsert([fresh])
      emit(name, 'updated')
      return byName[name]
    })
  }

  async function create(values: Record<string, any>) {
    const fresh = await call<Task & { users: Record<string, UserCard> }>('tasks.create_task', { values })
    addUsers(fresh.users)
    upsert([fresh])
    recentlyMine.set(fresh.name, Date.now())
    emit(fresh.name, 'created')
    return byName[fresh.name]
  }

  async function bulk(names: string[], values: Record<string, any>, reason?: string | null) {
    const ui = useUI()
    await settled(names)
    const before = names.map((n) => [n, { ...byName[n] }] as const)
    const modified = Object.fromEntries(names.filter((n) => byName[n]).map((n) => [n, byName[n].modified]))
    names.forEach((n) => byName[n] && Object.assign(byName[n], values))
    names.forEach((n) => recentlyMine.set(n, Date.now()))
    try {
      const res = await call<{ updated: string[]; failed: { name: string; error: string }[] }>('tasks.bulk_update', {
        names,
        values,
        reason: reason || undefined,
        modified,
      })
      for (const f of res.failed) {
        const old = before.find(([n]) => n === f.name)?.[1]
        if (old && byName[f.name]) Object.assign(byName[f.name], old)
      }
      await Promise.all(res.updated.map((n) => fetchTask(n, true)))
      res.updated.forEach((n) => emit(n, 'updated'))
      if (res.failed.length) ui.toast(count(res.failed.length, '{0} task could not be changed: {1}', '{0} tasks could not be changed: {1}', res.failed[0].error), 'error', undefined, 8000)
      return res
    } catch (e) {
      before.forEach(([n, old]) => byName[n] && Object.assign(byName[n], old))
      ui.error(e)
      throw e
    }
  }

  // live updates from other people (and our own other tabs)
  /** Tasks pushed in the current burst, each with its own event; "created" is never downgraded. */
  let pending = new Map<string, 'created' | 'changed'>()
  let flushTimer: number | undefined
  onRealtime('flowtask', (msg: { task: string; kind: string; event?: string }) => {
    if (!msg?.task) return
    if (msg.kind === 'timeline') {
      emit(msg.task, 'timeline')
      return
    }
    const event = msg.event === 'created' || pending.get(msg.task) === 'created' ? 'created' : 'changed'
    pending.set(msg.task, event)
    window.clearTimeout(flushTimer)
    flushTimer = window.setTimeout(async () => {
      const burst = [...pending]
      pending = new Map()
      for (const [name, ev] of burst) {
        const mine = Date.now() - (recentlyMine.get(name) || 0) < 1500
        if (!mine) await fetchTask(name, true).catch(() => undefined)
        emit(name, ev)
      }
    }, 250)
  })

  return { byName, users, upsert, absorb, addUsers, fetchTask, update, action, move, tags, create, bulk, subscribe, emit }
})
