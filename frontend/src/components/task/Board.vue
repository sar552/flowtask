<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { ChevronLeft, ChevronRight, MessageSquare, Plus, CheckSquare } from '@lucide/vue'
import Sortable from 'sortablejs'
import StatusIcon from './StatusIcon.vue'
import PriorityIcon from './PriorityIcon.vue'
import Avatar from '@/components/ui/Avatar.vue'
import Popover from '@/components/ui/Popover.vue'
import MenuList from '@/components/ui/MenuList.vue'
import LoadError from '@/components/ui/LoadError.vue'
import { call } from '@/lib/api'
import { __ } from '@/lib/i18n'
import { BOARD_STATUSES, canMove, statusChoices } from '@/lib/meta'
import { dueLabel, isOverdue } from '@/lib/dates'
import { useTasks } from '@/stores/tasks'
import { useProjects } from '@/stores/projects'
import { useUI } from '@/stores/ui'
import { useOpenTask } from '@/lib/nav'
import { askCancelReason } from '@/lib/cancel'
import type { Filters, Status, Task, TaskPage } from '@/lib/types'
import { checklistCounts } from '@/lib/counts'

const props = defineProps<{ filters?: Filters; search?: string; project?: string }>()
const store = useTasks()
const projects = useProjects()
const ui = useUI()
const openTask = useOpenTask()
/** `loaded`: the column has shown its cards once, so a quiet reload keeps them on screen instead of a skeleton. */
const columns = reactive<Record<string, { names: string[]; hasMore: boolean; loading: boolean; loaded: boolean; total: number | null; base: number }>>(
  Object.fromEntries(BOARD_STATUSES.map((s) => [s, { names: [], hasMore: false, loading: true, loaded: false, total: null, base: 0 }])),
)
function readCollapsed(): Record<string, boolean> {
  try {
    const v = JSON.parse(localStorage.getItem('flowtask:board-collapsed') || '{}')
    return v && typeof v === 'object' ? v : {}
  } catch {
    return {}
  }
}
const collapsed = ref<Record<string, boolean>>(readCollapsed())
watch(collapsed, (v) => {
  try {
    localStorage.setItem('flowtask:board-collapsed', JSON.stringify(v))
  } catch {
    /* private mode: the board still works, it just forgets */
  }
}, { deep: true })
/** A column that failed to load would look empty; the whole board says so instead. */
const error = ref<unknown>(null)
const els: Record<string, HTMLElement> = {}
const sortables: Sortable[] = []
const adding = ref<string | null>(null)
const addTitle = ref('')
/** Enter pressed again while the first quick add is still saving must not make a second task. */
const addBusy = ref(false)
let seq = 0

async function loadColumn(status: Status, more = false) {
  const col = columns[status]
  const my = seq
  col.loading = !more
  try {
    const page = await call<TaskPage>('tasks.list_tasks', {
      view: props.project ? 'project' : 'board',
      project: props.project,
      filters: { ...(props.filters || {}), status: [status] },
      search: props.search || undefined,
      sort: 'rank asc',
      start: more ? col.names.length : 0,
      page_length: 60,
    })
    if (my !== seq) return
    const names = store.absorb(page)
    const before = col.names.length
    col.names = more ? [...col.names, ...names.filter((n) => !col.names.includes(n))] : names
    col.hasMore = page.has_more
    // "Show more" loads cards the server already counted; a single-column reload brings no count
    if (more) col.base += col.names.length - before
    else col.total = null
    col.loaded = true
  } catch (e) {
    if (my !== seq) return
    if (more) ui.error(e)
    // a quiet reload that fails keeps the cards already shown; the connection banner tells the rest
    else if (!col.loaded) error.value = e
  } finally {
    if (my === seq) col.loading = false
  }
}
/**
 * Every column in one request (A-21); "load more" still asks per column.
 * quiet: a live update from someone else; the cards stay put while the fresh ones load.
 */
/** The whole column as the server counted it (spec 15), kept right as cards move in and out locally. */
function columnCount(status: string) {
  const col = columns[status]
  if (col.total !== null) return String(Math.max(0, col.total + col.names.length - col.base))
  return `${col.names.length}${col.hasMore ? '+' : ''}`
}
async function loadAll(quiet = false) {
  const my = ++seq
  error.value = null
  if (!quiet) BOARD_STATUSES.forEach((s) => (columns[s].loaded = false))
  BOARD_STATUSES.forEach((s) => (columns[s].loading = true))
  try {
    const res = await call<{ columns: Record<string, { tasks: TaskPage['tasks']; has_more: boolean; total?: number }>; users: TaskPage['users'] }>('tasks.board', {
      view: props.project ? 'project' : 'board',
      project: props.project,
      filters: props.filters || {},
      search: props.search || undefined,
      statuses: BOARD_STATUSES,
      page_length: 60,
    })
    if (my !== seq) return
    for (const s of BOARD_STATUSES) {
      const page = res.columns?.[s] || { tasks: [], has_more: false }
      columns[s].names = store.absorb({ tasks: page.tasks, has_more: page.has_more, users: res.users })
      columns[s].hasMore = page.has_more
      columns[s].total = typeof page.total === 'number' ? page.total : null
      columns[s].base = columns[s].names.length
      columns[s].loaded = true
    }
  } catch (e) {
    if (my !== seq) return
    // a quiet reload that fails keeps the cards already shown; the connection banner tells the rest
    if (!BOARD_STATUSES.some((s) => columns[s].loaded)) error.value = e
  } finally {
    if (my === seq) BOARD_STATUSES.forEach((s) => (columns[s].loading = false))
  }
}
watch(() => [props.filters, props.search, props.project], () => loadAll(), { deep: true, immediate: true })

const off = store.subscribe((name, event) => {
  if (event === 'removed') BOARD_STATUSES.forEach((s) => (columns[s].names = columns[s].names.filter((n) => n !== name)))
  else if (event === 'changed' || event === 'created') scheduleReload()
})
let reloadTimer: number | undefined
function scheduleReload() {
  window.clearTimeout(reloadTimer)
  reloadTimer = window.setTimeout(() => loadAll(true), 800)
}

/** Moving a card to another column is the assignee's once the task is given (the server checks too). */
function refusedMove(task: Task, to: Status): boolean {
  if (to === task.status || statusChoices(task).includes(to) || !canMove(task.status, to)) return false
  const who = task.assigned_to ? store.users[task.assigned_to]?.full_name || task.assigned_to : null
  ui.toast(who ? __('Only {0} can change the status of this task', who) : __('You cannot edit this task'), 'error')
  return true
}

async function move(name: string, to: Status, before: string | null, after: string | null, from: Status) {
  const task = store.byName[name]
  if (!task) return
  if (from !== to && refusedMove({ ...task, status: from }, to)) return loadAll(true)
  if (!canMove(from, to)) {
    ui.toast(__('A task cannot move from {0} to {1}', __(from), __(to)), 'error')
    loadAll(true)
    return
  }
  let reason: string | null = null
  if (to === 'Cancelled') {
    reason = await askCancelReason([task])
    if (reason === null) return loadAll(true)
  }
  const prev = task.status
  task.status = to
  try {
    await store.move(name, to, before, after, reason)
  } catch (e) {
    task.status = prev
    ui.error(e)
    loadAll(true)
  }
}

function bind() {
  sortables.splice(0).forEach((s) => s.destroy())
  for (const status of BOARD_STATUSES) {
    const el = els[status]
    if (!el) continue
    sortables.push(
      Sortable.create(el, {
        group: 'board',
        animation: 150,
        delay: 200,
        delayOnTouchOnly: true,
        draggable: '[data-card]',
        // someone else's task: open it, comment on it, but no drag
        filter: '[data-locked]',
        preventOnFilter: false,
        onEnd: (evt) => {
          const name = (evt.item as HTMLElement).dataset.card!
          const to = (evt.to as HTMLElement).dataset.status as Status
          const from = (evt.from as HTMLElement).dataset.status as Status
          const order = [...evt.to.querySelectorAll<HTMLElement>('[data-card]')].map((c) => c.dataset.card!)
          const i = order.indexOf(name)
          // put the DOM back; Vue re-renders from the columns state
          evt.from.insertBefore(evt.item, evt.from.children[evt.oldIndex!] || null)
          columns[from].names = columns[from].names.filter((n) => n !== name)
          const target = columns[to].names.filter((n) => n !== name)
          target.splice(i, 0, name)
          columns[to].names = target
          if (from === to && evt.oldIndex === evt.newIndex) return
          move(name, to, order[i - 1] || null, order[i + 1] || null, from)
        },
      }),
    )
  }
}
watch(() => BOARD_STATUSES.map((s) => !!els[s] && !collapsed.value[s]), () => nextTick(bind), { immediate: true, flush: 'post' })
onBeforeUnmount(() => {
  off()
  sortables.forEach((s) => s.destroy())
})

async function quickAdd(status: Status) {
  const title = addTitle.value.trim()
  if (!title || addBusy.value) return
  addBusy.value = true
  try {
    // a task is born open: in the Done column it is created and completed at once
    const done = status === 'Done'
    const task = await store.create({ title, status: done ? 'To Do' : status, project: props.project || null, assigned_to: status === 'Inbox' ? null : undefined })
    if (done) await store.action(task.name, 'complete')
    columns[status].names = [task.name, ...columns[status].names.filter((n) => n !== task.name)]
    addTitle.value = ''
  } catch (e) {
    ui.error(e)
    scheduleReload()
  } finally {
    addBusy.value = false
  }
}

const moveOptions = (t: Task) => BOARD_STATUSES.filter((s) => s !== t.status && canMove(t.status, s) && statusChoices(t).includes(s)).map((s) => ({ value: s, label: __(s) }))
/** After a keyboard move the card is re-rendered somewhere else; keep the keyboard on it. */
function focusCard(name: string) {
  nextTick(() => document.querySelector<HTMLElement>(`[data-card="${CSS.escape(name)}"]`)?.focus())
}
/** Shift+←/→: one column left or right. A move the workflow refuses says so instead of doing nothing. */
function keyMove(t: Task, dir: number) {
  const i = BOARD_STATUSES.indexOf(t.status)
  const to = BOARD_STATUSES[i + dir]
  if (!to) return ui.toast(__('The task cannot move further this way'))
  if (!canMove(t.status, to)) return ui.toast(__('A task cannot move from {0} to {1}', __(t.status), __(to)), 'error')
  if (refusedMove(t, to)) return
  const from = t.status
  columns[from].names = columns[from].names.filter((n) => n !== t.name)
  columns[to].names = [t.name, ...columns[to].names]
  move(t.name, to, null, columns[to].names[1] || null, from)
  focusCard(t.name)
}
/** Shift+↑/↓: one place up or down inside the column, saved like a drag (spec 15). */
function keyReorder(t: Task, dir: number) {
  if (t.can_write === false) return ui.toast(__('You cannot edit this task'), 'error')
  const names = columns[t.status].names
  const i = names.indexOf(t.name)
  const j = i + dir
  if (i < 0 || j < 0 || j >= names.length) return
  const order = names.filter((n) => n !== t.name)
  order.splice(j, 0, t.name)
  columns[t.status].names = order
  move(t.name, t.status, order[j - 1] || null, order[j + 1] || null, t.status)
  focusCard(t.name)
}
const checklistOf = (t: Task) => checklistCounts(t)
const projectOf = computed(() => (name?: string | null) => (name ? projects.map[name] : null))

// a card with nothing set shows only its id and title, not an empty footer
function cardHasMeta(t: Task) {
  return (t.priority && t.priority !== 'No Priority') || t.due_date || checklistOf(t)?.[1] || t.comments || t.assigned_to
}
</script>

<template>
  <LoadError v-if="error && !BOARD_STATUSES.some((s) => columns[s].loading)" :error="error" @retry="loadAll()" />
  <div v-else class="flex h-full min-h-0 gap-3 overflow-x-auto px-3 py-3 sm:px-4" role="list" :aria-label="__('Board')">
    <section
      v-for="status in BOARD_STATUSES"
      :key="status"
      class="flex min-h-0 shrink-0 flex-col rounded-lg bg-sidebar"
      :class="collapsed[status] ? 'w-11' : 'w-[284px]'"
      role="listitem"
      :aria-label="__(status)"
    >
      <header class="flex h-10 shrink-0 items-center gap-2 px-3" :class="collapsed[status] && 'h-auto flex-col py-3'">
        <StatusIcon :status="status" />
        <span v-if="!collapsed[status]" class="text-13 font-medium">{{ __(status) }}</span>
        <span class="text-meta text-faint tabular">{{ columnCount(status) }}</span>
        <button v-if="!collapsed[status]" type="button" class="ml-auto inline-flex size-6 items-center justify-center rounded text-faint hover:bg-hover hover:text-ink" :aria-label="__('Add task')" @click="((adding = status), (addTitle = ''))"><Plus class="size-3.5" /></button>
        <button type="button" class="inline-flex size-6 items-center justify-center rounded text-faint hover:bg-hover hover:text-ink" :aria-label="collapsed[status] ? __('Expand column') : __('Collapse column')" @click="collapsed[status] = !collapsed[status]">
          <component :is="collapsed[status] ? ChevronRight : ChevronLeft" class="size-3.5" />
        </button>
      </header>
      <div v-show="!collapsed[status]" :ref="(el) => el && (els[status] = el as HTMLElement)" :data-status="status" class="flex min-h-16 flex-1 flex-col gap-1.5 overflow-y-auto px-2 pb-2">
        <form v-if="adding === status" class="rounded-md border border-accent bg-canvas p-2" @submit.prevent="quickAdd(status)">
          <input v-model="addTitle" autofocus :readonly="addBusy" :placeholder="__('Task title')" class="w-full bg-transparent text-13 outline-none" @keydown.escape.stop="adding = null" @blur="!addTitle && (adding = null)" />
        </form>
        <div v-if="columns[status].loading && !columns[status].loaded" class="space-y-1.5" aria-hidden="true"><div v-for="i in 3" :key="i" class="skeleton h-16" /></div>
        <article
          v-for="n in columns[status].names"
          v-show="store.byName[n]"
          :key="n"
          :data-card="n"
          :data-locked="store.byName[n]?.can_work === false ? '' : undefined"
          tabindex="0"
          class="group rounded-md border border-line bg-canvas p-2.5 text-13 transition-colors hover:border-line-strong focus-visible:outline-2"
          :class="store.byName[n]?.can_work === false ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'"
          @click="openTask(n)"
          @keydown.enter="openTask(n)"
          @keydown.shift.right.prevent="store.byName[n] && keyMove(store.byName[n], 1)"
          @keydown.shift.left.prevent="store.byName[n] && keyMove(store.byName[n], -1)"
          @keydown.shift.down.prevent="store.byName[n] && keyReorder(store.byName[n], 1)"
          @keydown.shift.up.prevent="store.byName[n] && keyReorder(store.byName[n], -1)"
        >
          <template v-if="store.byName[n]">
            <div class="flex items-center gap-1.5 text-meta text-faint">
              <span class="font-mono">{{ n }}</span>
              <span v-if="projectOf(store.byName[n].project)" class="flex min-w-0 items-center gap-1 truncate"><span class="size-2 rounded-sm" :style="{ background: projectOf(store.byName[n].project)?.color }" />{{ projectOf(store.byName[n].project)?.project_name }}</span>
              <Popover v-if="moveOptions(store.byName[n]).length" :width="190" placement="bottom-end">
                <template #trigger>
                  <button type="button" class="ml-auto rounded px-1 text-faint hover:bg-hover hover:text-ink group-hover:block group-focus-within:block [@media(hover:hover)]:hidden" :aria-label="__('Move to')" @click.stop>⋯</button>
                </template>
                <template #default="{ close }">
                  <MenuList :options="moveOptions(store.byName[n])" @pick="(s) => (close(), keyMove(store.byName[n], BOARD_STATUSES.indexOf(s as Status) - BOARD_STATUSES.indexOf(store.byName[n].status)))" />
                </template>
              </Popover>
            </div>
            <p class="mt-1 line-clamp-3 text-body leading-snug text-ink">{{ store.byName[n].title }}</p>
            <div v-if="store.byName[n].tags?.length" class="mt-1.5 flex flex-wrap gap-1">
              <span v-for="tag in store.byName[n].tags.slice(0, 3)" :key="tag" class="rounded-full border border-line px-1.5 text-[11px] text-muted">{{ tag }}</span>
            </div>
            <div v-if="cardHasMeta(store.byName[n])" class="mt-2 flex items-center gap-2 text-meta text-faint">
              <PriorityIcon v-if="store.byName[n].priority && store.byName[n].priority !== 'No Priority'" :priority="store.byName[n].priority" :size="14" />
              <span v-if="store.byName[n].due_date" class="tabular" :class="isOverdue(store.byName[n].due_date, store.byName[n].status) && 'text-danger'">{{ dueLabel(store.byName[n].due_date) }}</span>
              <span v-if="checklistOf(store.byName[n])?.[1]" class="inline-flex items-center gap-0.5 tabular"><CheckSquare class="size-3" />{{ checklistOf(store.byName[n])![0] }}/{{ checklistOf(store.byName[n])![1] }}</span>
              <span v-if="store.byName[n].comments" class="inline-flex items-center gap-0.5 tabular"><MessageSquare class="size-3" />{{ store.byName[n].comments }}</span>
              <Avatar v-if="store.byName[n].assigned_to" class="ml-auto" :user="store.users[store.byName[n].assigned_to!]" :name="store.byName[n].assigned_to" :size="18" />
            </div>
          </template>
        </article>
        <button v-if="columns[status].hasMore" type="button" class="h-8 rounded-md text-meta text-muted hover:bg-hover" @click="loadColumn(status, true)">{{ __('Show more') }}</button>
      </div>
    </section>
  </div>
</template>
