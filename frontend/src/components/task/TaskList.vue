<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ChevronRight } from '@lucide/vue'
import Sortable from 'sortablejs'
import TaskRow from './TaskRow.vue'
import StatusIcon from './StatusIcon.vue'
import PriorityIcon from './PriorityIcon.vue'
import TypeIcon from './TypeIcon.vue'
import RowSkeleton from '@/components/ui/RowSkeleton.vue'
import { useTasks } from '@/stores/tasks'
import { useProjects } from '@/stores/projects'
import { useShortcuts } from '@/lib/shortcuts'
import { useOpenTask } from '@/lib/nav'
import { __ } from '@/lib/i18n'
import { addDays, diffDays, formatDay, today, weekday, weekdayName } from '@/lib/dates'
import { PRIORITIES, STATUSES } from '@/lib/meta'
import type { Task } from '@/lib/types'

const props = withDefaults(
  defineProps<{
    names: string[]
    group?: string
    loading?: boolean
    hasMore?: boolean
    loadingMore?: boolean
    columns?: string[]
    keyboard?: boolean
    reorderable?: boolean
    storageKey?: string
  }>(),
  { group: 'none', columns: () => ['type', 'project', 'due', 'priority', 'assignee', 'tags'], keyboard: true },
)
const selected = defineModel<string[]>('selected', { default: () => [] })
const emit = defineEmits<{ loadMore: []; reorder: [names: string[]] }>()
const store = useTasks()
const projects = useProjects()
const openTask = useOpenTask()
const route = useRoute()
const cols = computed(() => new Set(props.columns))
const activeIndex = ref(-1)
const root = ref<HTMLElement | null>(null)
const sentinel = ref<HTMLElement | null>(null)
const collapsed = ref<Record<string, boolean>>(readCollapsed())

function readCollapsed() {
  try {
    return JSON.parse(localStorage.getItem(`flowtask:collapsed:${props.storageKey}`) || '{}')
  } catch {
    return {}
  }
}
watch(collapsed, (v) => {
  try {
    if (props.storageKey) localStorage.setItem(`flowtask:collapsed:${props.storageKey}`, JSON.stringify(v))
  } catch {
    /* ignore */
  }
}, { deep: true })

interface Group { key: string; label: string; names: string[]; icon?: any; iconProps?: any; dot?: string }

function dayLabel(d: string): string {
  const diff = diffDays(d, today())
  const base = `${weekdayName(d)}, ${formatDay(d)}`
  if (diff === 0) return `${__('Today')} · ${base}`
  if (diff === 1) return `${__('Tomorrow')} · ${base}`
  return base
}

function dueBucket(t: Task): [string, string] {
  const d = t.due_date
  if (!d) return ['none', __('No Due Date')]
  const n = today()
  const diff = diffDays(d, n)
  if (diff < 0) return ['overdue', __('Overdue')]
  if (diff === 0) return ['today', __('Today')]
  if (diff === 1) return ['tomorrow', __('Tomorrow')]
  const endOfWeek = addDays(n, 6 - weekday(n))
  if (d <= endOfWeek) return ['week', __('This Week')]
  return ['later', __('Later')]
}

const groups = computed<Group[]>(() => {
  const tasks = props.names.map((n) => store.byName[n]).filter(Boolean)
  if (props.group === 'none') return [{ key: 'all', label: '', names: tasks.map((t) => t.name) }]
  const map = new Map<string, Group>()
  const add = (key: string, label: string, name: string, extra: Partial<Group> = {}) => {
    if (!map.has(key)) map.set(key, { key, label, names: [], ...extra })
    map.get(key)!.names.push(name)
  }
  for (const t of tasks) {
    if (props.group === 'status') add(t.status, __(t.status), t.name, { icon: StatusIcon, iconProps: { status: t.status } })
    else if (props.group === 'priority') add(t.priority || 'No Priority', __(t.priority || 'No Priority'), t.name, { icon: PriorityIcon, iconProps: { priority: t.priority } })
    else if (props.group === 'type') add(t.task_type, __(t.task_type), t.name, { icon: TypeIcon, iconProps: { type: t.task_type } })
    else if (props.group === 'project') {
      const p = t.project ? projects.map[t.project] : null
      add(t.project || 'none', p?.project_name || (t.project ? t.project : __('No project')), t.name, { dot: p?.color || 'var(--border-strong)' })
    } else if (props.group === 'assignee') add(t.assigned_to || 'none', t.assigned_to ? store.users[t.assigned_to]?.full_name || t.assigned_to : __('Unassigned'), t.name)
    else if (props.group === 'due') {
      const [k, l] = dueBucket(t)
      add(k, l, t.name)
    } else if (props.group === 'day') add(t.due_date || 'none', t.due_date ? dayLabel(t.due_date) : __('No Due Date'), t.name)
  }
  const order: Record<string, string[]> = {
    status: STATUSES,
    priority: PRIORITIES,
    due: ['overdue', 'today', 'tomorrow', 'week', 'later', 'none'],
  }
  const keys = order[props.group]
  const list = [...map.values()]
  if (keys) list.sort((a, b) => keys.indexOf(a.key) - keys.indexOf(b.key))
  else if (props.group === 'day') list.sort((a, b) => (a.key === 'none' ? 1 : b.key === 'none' ? -1 : a.key.localeCompare(b.key)))
  else list.sort((a, b) => (a.key === 'none' ? 1 : b.key === 'none' ? -1 : a.label.localeCompare(b.label)))
  return list
})

const flat = computed(() => groups.value.flatMap((g) => (collapsed.value[g.key] ? [] : g.names)))

function toggle(name: string, range: boolean) {
  const sel = new Set(selected.value)
  if (range && selected.value.length) {
    const last = selected.value[selected.value.length - 1]
    const a = flat.value.indexOf(last)
    const b = flat.value.indexOf(name)
    if (a >= 0 && b >= 0) flat.value.slice(Math.min(a, b), Math.max(a, b) + 1).forEach((n) => sel.add(n))
  } else sel.has(name) ? sel.delete(name) : sel.add(name)
  selected.value = [...sel]
}

/** The one row Tab lands on: the active row, else the first. */
const tabName = computed(() => flat.value[activeIndex.value] ?? flat.value[0])

function focusRow(i: number) {
  activeIndex.value = Math.max(0, Math.min(i, flat.value.length - 1))
  nextTick(() => {
    const row = root.value?.querySelector<HTMLElement>(`[data-task="${flat.value[activeIndex.value]}"]`)
    row?.scrollIntoView({ block: 'nearest' })
    // keyboard focus follows the highlighted row, so a screen reader reads it out
    row?.focus({ preventScroll: true })
  })
}
/** Tabbing or clicking onto a row makes it the active one, so J/K carry on from there. */
function onFocusIn(e: FocusEvent) {
  const name = (e.target as HTMLElement | null)?.dataset?.task
  if (!name) return
  const i = flat.value.indexOf(name)
  if (i >= 0) activeIndex.value = i
}

/**
 * List keys belong to the list only while nothing else is in front of it: no open task,
 * menu, dialog or picture, and focus on the page itself or inside the list. Keys typed
 * on a button, a link or the drawer stay theirs.
 */
function listHasKeys(e: KeyboardEvent): boolean {
  if (route.query.task) return false
  if (document.querySelector('[role=dialog],[data-popover],[data-viewer]')) return false
  const t = e.target as HTMLElement | null
  if (!t || t === document.body || t === document.documentElement) return true
  if (!root.value?.contains(t)) return false
  return !t.closest('button,a,[role=menu],[role=listbox]')
}
function move(by: number) {
  return (e: KeyboardEvent) => {
    if (!listHasKeys(e)) return false
    focusRow(activeIndex.value + by)
  }
}

if (props.keyboard) {
  useShortcuts({
    j: move(1),
    arrowdown: move(1),
    k: move(-1),
    arrowup: move(-1),
    x: (e) => {
      const n = flat.value[activeIndex.value]
      if (!n || !listHasKeys(e)) return false
      toggle(n, e.shiftKey)
    },
    enter: (e) => {
      const n = flat.value[activeIndex.value]
      if (!n || !listHasKeys(e)) return false
      openTask(n)
    },
  })
}

/** The nearest ancestor that scrolls; rows scroll inside it, not in the window. */
function scrollParent(el: HTMLElement | null): HTMLElement | null {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY
    if (o === 'auto' || o === 'scroll') return p
  }
  return null
}

let observer: IntersectionObserver | null = null
function observe() {
  if (!observer || !sentinel.value) return
  // Observing again makes the browser report the end of the list afresh, so a page that
  // leaves the end still on screen (a short list, collapsed groups) asks for the next one.
  observer.unobserve(sentinel.value)
  observer.observe(sentinel.value)
}
onMounted(() => {
  observer = new IntersectionObserver((entries) => entries[0]?.isIntersecting && props.hasMore && !props.loadingMore && emit('loadMore'), {
    root: scrollParent(root.value),
    rootMargin: '400px',
  })
  observe()
})
watch(sentinel, observe)
watch([() => props.names.length, () => props.loadingMore, collapsed], () => props.hasMore && nextTick(observe), { deep: true })

let sortable: Sortable | null = null
const body = ref<HTMLElement | null>(null)
watch(
  [() => props.reorderable, body],
  () => {
    sortable?.destroy()
    sortable = null
    if (props.reorderable && body.value && props.group === 'none') {
      sortable = Sortable.create(body.value, {
        animation: 140,
        handle: '[data-task]',
        delay: 180,
        delayOnTouchOnly: true,
        onEnd: () => {
          const order = [...body.value!.querySelectorAll<HTMLElement>('[data-task]')].map((el) => el.dataset.task!)
          emit('reorder', order)
        },
      })
    }
  },
  { flush: 'post' },
)
onBeforeUnmount(() => {
  observer?.disconnect()
  sortable?.destroy()
})
</script>

<template>
  <div ref="root" :aria-busy="loading" @focusin="onFocusIn">
    <RowSkeleton v-if="loading && !names.length" />
    <template v-else>
      <section v-for="g in groups" :key="g.key">
        <button
          v-if="group !== 'none'"
          type="button"
          class="sticky top-0 z-[1] flex h-9 w-full items-center gap-2 border-b border-line bg-sidebar px-3 text-left text-13 font-medium text-ink"
          :aria-expanded="!collapsed[g.key]"
          @click="collapsed[g.key] = !collapsed[g.key]"
        >
          <ChevronRight class="size-3.5 text-faint transition-transform duration-[var(--dur)]" :class="!collapsed[g.key] && 'rotate-90'" />
          <component :is="g.icon" v-if="g.icon" v-bind="g.iconProps" />
          <span v-else-if="g.dot" class="size-2.5 rounded-sm" :style="{ background: g.dot }" />
          <span :class="g.key === 'overdue' && 'text-danger'">{{ g.label }}</span>
          <span class="text-meta font-normal text-faint tabular">{{ g.names.length }}</span>
        </button>
        <div v-show="!collapsed[g.key]" :ref="group === 'none' ? (el) => (body = el as HTMLElement) : undefined" role="list" :aria-label="g.label || __('Tasks')">
          <TaskRow
            v-for="n in g.names"
            :key="n"
            :name="n"
            :columns="cols"
            :selected="selected.includes(n)"
            :selecting="selected.length > 0"
            :active="flat[activeIndex] === n"
            :tabbable="tabName === n"
            @open="openTask"
            @toggle="toggle"
          />
        </div>
      </section>
      <div ref="sentinel" class="h-px" />
      <div v-if="loadingMore" class="py-3 text-center text-meta text-faint">{{ __('Loading…') }}</div>
      <div v-else-if="hasMore" class="flex justify-center py-3">
        <button type="button" class="min-h-10 rounded-md px-3 text-13 text-muted hover:bg-hover hover:text-ink" @click="emit('loadMore')">{{ __('Show more') }}</button>
      </div>
    </template>
  </div>
</template>
