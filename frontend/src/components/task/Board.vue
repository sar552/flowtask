<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { ChevronLeft, ChevronRight, MessageSquare, Plus, CheckSquare } from '@lucide/vue'
import Sortable from 'sortablejs'
import StatusIcon from './StatusIcon.vue'
import PriorityIcon from './PriorityIcon.vue'
import Avatar from '@/components/ui/Avatar.vue'
import Popover from '@/components/ui/Popover.vue'
import MenuList from '@/components/ui/MenuList.vue'
import { call } from '@/lib/api'
import { __ } from '@/lib/i18n'
import { BOARD_STATUSES, canMove } from '@/lib/meta'
import { dueLabel, isOverdue } from '@/lib/dates'
import { useTasks } from '@/stores/tasks'
import { useProjects } from '@/stores/projects'
import { useUI } from '@/stores/ui'
import { useOpenTask } from '@/lib/nav'
import type { Filters, Status, Task, TaskPage } from '@/lib/types'

const props = defineProps<{ filters?: Filters; search?: string; project?: string }>()
const store = useTasks()
const projects = useProjects()
const ui = useUI()
const openTask = useOpenTask()
const columns = reactive<Record<string, { names: string[]; hasMore: boolean; loading: boolean }>>(
  Object.fromEntries(BOARD_STATUSES.map((s) => [s, { names: [], hasMore: false, loading: true }])),
)
const collapsed = ref<Record<string, boolean>>(JSON.parse(localStorage.getItem('flowtask:board-collapsed') || '{"Done":false}'))
watch(collapsed, (v) => localStorage.setItem('flowtask:board-collapsed', JSON.stringify(v)), { deep: true })
const els: Record<string, HTMLElement> = {}
const sortables: Sortable[] = []
const adding = ref<string | null>(null)
const addTitle = ref('')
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
    col.names = more ? [...col.names, ...names.filter((n) => !col.names.includes(n))] : names
    col.hasMore = page.has_more
  } catch (e) {
    ui.error(e)
  } finally {
    col.loading = false
  }
}
function loadAll() {
  seq++
  BOARD_STATUSES.forEach((s) => loadColumn(s))
}
watch(() => [props.filters, props.search, props.project], loadAll, { deep: true, immediate: true })

const off = store.subscribe((name, event) => {
  if (event === 'removed') BOARD_STATUSES.forEach((s) => (columns[s].names = columns[s].names.filter((n) => n !== name)))
  else if (event === 'changed' || event === 'created') scheduleReload()
})
let reloadTimer: number | undefined
function scheduleReload() {
  window.clearTimeout(reloadTimer)
  reloadTimer = window.setTimeout(loadAll, 800)
}

async function move(name: string, to: Status, before: string | null, after: string | null, from: Status) {
  const task = store.byName[name]
  if (!task) return
  if (!canMove(from, to)) {
    ui.toast(__('A task cannot move from {0} to {1}', __(from), __(to)), 'error')
    loadAll()
    return
  }
  const prev = task.status
  task.status = to
  try {
    const fresh = await call<Task>('tasks.move_task', { name, status: to, before, after, modified: task.modified })
    store.upsert([fresh])
  } catch (e) {
    task.status = prev
    ui.error(e)
    loadAll()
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
  if (!title) return
  try {
    const task = await store.create({ title, status, project: props.project || null, assigned_to: status === 'Inbox' ? null : undefined })
    columns[status].names = [task.name, ...columns[status].names]
    addTitle.value = ''
  } catch (e) {
    ui.error(e)
  }
}

const moveOptions = (t: Task) => BOARD_STATUSES.filter((s) => s !== t.status && canMove(t.status, s)).map((s) => ({ value: s, label: __(s) }))
function keyMove(t: Task, dir: number) {
  const i = BOARD_STATUSES.indexOf(t.status)
  const to = BOARD_STATUSES[i + dir]
  if (to && canMove(t.status, to)) {
    columns[t.status].names = columns[t.status].names.filter((n) => n !== t.name)
    columns[to].names = [t.name, ...columns[to].names]
    move(t.name, to, null, columns[to].names[1] || null, t.status)
  }
}
const checklistOf = (t: Task) => (Array.isArray(t.checklist) && typeof t.checklist[0] === 'number' ? (t.checklist as [number, number]) : null)
const projectOf = computed(() => (name?: string | null) => (name ? projects.map[name] : null))
</script>

<template>
  <div class="flex h-full min-h-0 gap-3 overflow-x-auto px-3 py-3 sm:px-4" role="list" :aria-label="__('Board')">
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
        <span class="text-meta text-faint tabular">{{ columns[status].names.length }}{{ columns[status].hasMore ? '+' : '' }}</span>
        <button v-if="!collapsed[status]" type="button" class="ml-auto inline-flex size-6 items-center justify-center rounded text-faint hover:bg-hover hover:text-ink" :aria-label="__('Add task')" @click="((adding = status), (addTitle = ''))"><Plus class="size-3.5" /></button>
        <button type="button" class="inline-flex size-6 items-center justify-center rounded text-faint hover:bg-hover hover:text-ink" :aria-label="collapsed[status] ? __('Expand column') : __('Collapse column')" @click="collapsed[status] = !collapsed[status]">
          <component :is="collapsed[status] ? ChevronRight : ChevronLeft" class="size-3.5" />
        </button>
      </header>
      <div v-show="!collapsed[status]" :ref="(el) => el && (els[status] = el as HTMLElement)" :data-status="status" class="flex min-h-16 flex-1 flex-col gap-1.5 overflow-y-auto px-2 pb-2">
        <form v-if="adding === status" class="rounded-md border border-accent bg-canvas p-2" @submit.prevent="quickAdd(status)">
          <input v-model="addTitle" autofocus :placeholder="__('Task title')" class="w-full bg-transparent text-13 outline-none" @keydown.escape.stop="adding = null" @blur="!addTitle && (adding = null)" />
        </form>
        <div v-if="columns[status].loading" class="space-y-1.5" aria-hidden="true"><div v-for="i in 3" :key="i" class="skeleton h-16" /></div>
        <article
          v-for="n in columns[status].names"
          v-show="store.byName[n]"
          :key="n"
          :data-card="n"
          tabindex="0"
          class="group cursor-grab rounded-md border border-line bg-canvas p-2.5 text-13 transition-colors hover:border-line-strong focus-visible:outline-2 active:cursor-grabbing"
          @click="openTask(n)"
          @keydown.enter="openTask(n)"
          @keydown.shift.right.prevent="store.byName[n] && keyMove(store.byName[n], 1)"
          @keydown.shift.left.prevent="store.byName[n] && keyMove(store.byName[n], -1)"
        >
          <template v-if="store.byName[n]">
            <div class="flex items-center gap-1.5 text-meta text-faint">
              <span class="font-mono">{{ n }}</span>
              <span v-if="projectOf(store.byName[n].project)" class="flex min-w-0 items-center gap-1 truncate"><span class="size-2 rounded-sm" :style="{ background: projectOf(store.byName[n].project)?.color }" />{{ projectOf(store.byName[n].project)?.project_name }}</span>
              <Popover :width="190" placement="bottom-end">
                <template #trigger>
                  <button type="button" class="ml-auto hidden rounded px-1 text-faint hover:bg-hover hover:text-ink group-hover:block group-focus-within:block" :aria-label="__('Move to')" @click.stop>⋯</button>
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
            <div class="mt-2 flex items-center gap-2 text-meta text-faint">
              <PriorityIcon :priority="store.byName[n].priority" :size="14" />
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
