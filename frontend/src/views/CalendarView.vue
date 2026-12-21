<script setup lang="ts">
import LoadError from '@/components/ui/LoadError.vue'
import { computed, nextTick, ref, watch, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Plus, X } from '@lucide/vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import StatusIcon from '@/components/task/StatusIcon.vue'
import PriorityIcon from '@/components/task/PriorityIcon.vue'
import ProjectPicker from '@/components/task/ProjectPicker.vue'
import AssigneePicker from '@/components/task/AssigneePicker.vue'
import DuePicker from '@/components/task/DuePicker.vue'
import Avatar from '@/components/ui/Avatar.vue'
import Btn from '@/components/ui/Btn.vue'
import { call } from '@/lib/api'
import { __, count } from '@/lib/i18n'
import { addDays, isOverdue, monthName, today, useToday, weekday, weekdayName, formatDay } from '@/lib/dates'
import { useOpenTask } from '@/lib/nav'
import { useTasks } from '@/stores/tasks'
import { useProjects } from '@/stores/projects'
import { useUI } from '@/stores/ui'
import type { TaskPage } from '@/lib/types'
import { STATUS_COLOR } from '@/lib/meta'

const route = useRoute()
const router = useRouter()
const store = useTasks()
const projects = useProjects()
const ui = useUI()
const openTask = useOpenTask()
const mode = ref<'month' | 'week'>(route.query.mode === 'week' ? 'week' : 'month')
const anchor = ref(typeof route.query.d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(route.query.d) ? route.query.d : today())
const project = ref<string | null>(typeof route.query.project === 'string' ? route.query.project : null)
const assignee = ref<string | null>(typeof route.query.assigned_to === 'string' ? route.query.assigned_to : null)
const names = ref<string[]>([])
const loading = ref(false)
const error = ref<unknown>(null)
const dragOver = ref<string | null>(null)
/** Moves at midnight, so a calendar left open overnight marks the right day. */
const nowRef = useToday()

const range = computed(() => {
  if (mode.value === 'week') {
    const start = addDays(anchor.value, -weekday(anchor.value))
    return { start, end: addDays(start, 6), days: Array.from({ length: 7 }, (_, i) => addDays(start, i)) }
  }
  const first = anchor.value.slice(0, 8) + '01'
  const start = addDays(first, -weekday(first))
  return { start, end: addDays(start, 41), days: Array.from({ length: 42 }, (_, i) => addDays(start, i)) }
})
// first letter only: CSS capitalize would also raise the month in "21-dekabr"
const upperFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const title = computed(() =>
  upperFirst(mode.value === 'month' ? monthName(anchor.value) : `${formatDay(range.value.start)} – ${formatDay(range.value.end, true)}`),
)
const byDay = computed(() => {
  const map: Record<string, string[]> = {}
  for (const n of names.value) {
    const d = store.byName[n]?.due_date
    if (d) (map[d] ||= []).push(n)
  }
  return map
})

let seq = 0
async function load() {
  const my = ++seq
  loading.value = true
  try {
    const filters: Record<string, any> = {}
    if (project.value) filters.project = [project.value]
    if (assignee.value) filters.assigned_to = [assignee.value]
    const page = await call<TaskPage>('tasks.calendar', { start: range.value.start, end: range.value.end, filters })
    if (my === seq) {
      names.value = store.absorb(page)
      error.value = null
    }
  } catch (e) {
    if (my === seq) {
      names.value = []
      error.value = e
    }
  } finally {
    if (my === seq) loading.value = false
  }
}
watch([range, project, assignee], () => {
  load()
  router.replace({
    query: { ...route.query, mode: mode.value === 'week' ? 'week' : undefined, d: anchor.value === nowRef.value ? undefined : anchor.value, project: project.value || undefined, assigned_to: assignee.value || undefined },
  })
}, { immediate: true })
let timer: number | undefined
const off = store.subscribe((_n, e) => {
  if (e === 'removed' || e === 'timeline') return
  window.clearTimeout(timer)
  timer = window.setTimeout(load, 700)
})
onBeforeUnmount(off)

function move(step: number) {
  if (mode.value === 'week') anchor.value = addDays(anchor.value, step * 7)
  else {
    const [y, m] = anchor.value.split('-').map(Number)
    const d = new Date(Date.UTC(y, m - 1 + step, 1))
    anchor.value = d.toISOString().slice(0, 10)
  }
}
function onDragStart(e: DragEvent, name: string) {
  e.dataTransfer?.setData('text/plain', name)
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
}
/** One way to move a task to another day, whether it was dragged, keyed or picked. */
async function reschedule(name: string, day: string | null) {
  const task = store.byName[name]
  if (!task || (task.due_date || null) === day) return
  if (task.can_write === false) return ui.toast(__('You cannot edit this task'), 'error')
  const prev = task.due_date
  try {
    await store.update(task.name, { due_date: day })
    const text = day ? __('{0} moved to {1}', task.name, formatDay(day)) : __('{0}: deadline removed', task.name)
    ui.toast(text, 'success', { label: __('Undo'), run: () => store.update(task.name, { due_date: prev }) })
  } catch {
    /* rolled back by the store */
  }
}
async function onDrop(e: DragEvent, day: string) {
  dragOver.value = null
  const name = e.dataTransfer?.getData('text/plain')
  if (name) await reschedule(name, day)
}
/**
 * Keyboard on a task chip: Enter or Space opens it, Shift+←/→ moves it a day,
 * Shift+↑/↓ a week. Focus follows the chip to its new day.
 */
async function onChipKey(e: KeyboardEvent, name: string, day: string) {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    openTask(name)
    return
  }
  if (!e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]
  if (!step) return
  e.preventDefault()
  await reschedule(name, addDays(day, step))
  await nextTick()
  document.querySelector<HTMLElement>(`[data-cal-task="${name}"]`)?.focus()
}
const weekdays = computed(() => Array.from({ length: 7 }, (_, i) => weekdayName(addDays('2024-01-01', i), 'short')))
const LIMIT = 4
// phones: month shows dots, week becomes a day-by-day list (7 columns of titles do not fit)
const narrowQuery = window.matchMedia('(max-width: 639px)')
const narrow = ref(narrowQuery.matches)
const onNarrow = (e: MediaQueryListEvent) => (narrow.value = e.matches)
narrowQuery.addEventListener('change', onNarrow)
onBeforeUnmount(() => narrowQuery.removeEventListener('change', onNarrow))
function dotColor(n: string) {
  const t = store.byName[n]
  if (!t) return 'var(--text-3)'
  if (isOverdue(t.due_date || '', t.status)) return 'var(--danger)'
  return (t.project && projects.map[t.project]?.color) || STATUS_COLOR[t.status] || 'var(--text-3)'
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <PageHeader :title="__('Calendar')">
      <template #icon><CalendarIcon class="hidden size-4 shrink-0 text-faint sm:block" /></template>
    </PageHeader>
    <div class="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2 sm:px-4">
      <div class="flex items-center gap-1">
        <button type="button" class="inline-flex size-8 items-center justify-center rounded-md text-muted hover:bg-hover" :aria-label="__('Previous')" @click="move(-1)"><ChevronLeft class="size-4" /></button>
        <button type="button" class="inline-flex size-8 items-center justify-center rounded-md text-muted hover:bg-hover" :aria-label="__('Next')" @click="move(1)"><ChevronRight class="size-4" /></button>
        <Btn size="sm" variant="ghost" @click="anchor = nowRef">{{ __('Today') }}</Btn>
      </div>
      <h2 class="min-w-0 truncate text-body font-semibold">{{ title }}</h2>
      <span v-if="loading" class="size-3.5 animate-spin rounded-full border-2 border-line border-t-accent" aria-hidden="true" />
      <div class="ml-auto flex flex-wrap items-center gap-1.5">
        <ProjectPicker :project="project" @change="(p) => (project = p)">
          <template #default="{ current }">
            <Btn size="sm" variant="ghost"><span v-if="current" class="size-2.5 rounded-sm" :style="{ background: current.color }" />{{ current?.project_name || __('All projects') }}</Btn>
          </template>
        </ProjectPicker>
        <button v-if="project" type="button" class="-ml-1 inline-flex size-6 items-center justify-center rounded text-faint hover:text-ink" :aria-label="__('Clear')" @click="project = null"><X class="size-3" /></button>
        <AssigneePicker :user="assignee" @change="(u) => (assignee = u)">
          <Btn size="sm" variant="ghost"><Avatar v-if="assignee" :user="store.users[assignee]" :name="assignee" :size="16" />{{ assignee ? store.users[assignee]?.full_name || assignee : __('Everyone') }}</Btn>
        </AssigneePicker>
        <button v-if="assignee" type="button" class="-ml-1 inline-flex size-6 items-center justify-center rounded text-faint hover:text-ink" :aria-label="__('Clear')" @click="assignee = null"><X class="size-3" /></button>
        <div class="flex rounded-md bg-surface p-0.5" role="radiogroup" :aria-label="__('Calendar view')">
          <button v-for="m in (['month', 'week'] as const)" :key="m" type="button" role="radio" :aria-checked="mode === m" class="h-7 rounded px-2.5 text-13" :class="mode === m ? 'bg-canvas font-medium text-ink shadow-sm' : 'text-muted'" @click="mode = m">{{ m === 'month' ? __('Month') : __('Week') }}</button>
        </div>
      </div>
    </div>
    <LoadError v-if="error && !loading" class="flex-1" :error="error" @retry="load" />
    <div v-else-if="narrow && mode === 'week'" class="min-h-0 flex-1 overflow-auto">
      <section v-for="d in range.days" :key="d" class="border-b border-line">
        <div class="flex h-9 items-center gap-2 px-4 text-13" :class="d === nowRef ? 'font-semibold text-accent' : 'text-muted'">
          <span>{{ upperFirst(weekdayName(d, 'long')) }}, {{ formatDay(d) }}</span>
          <button type="button" class="ml-auto inline-flex size-8 items-center justify-center rounded-md text-faint hover:bg-hover hover:text-ink" :aria-label="__('New task on {0}', formatDay(d))" @click="ui.openCreate({ due_date: d, project: project || undefined })"><Plus class="size-4" /></button>
        </div>
        <div v-for="n in (byDay[d] || []).filter((x) => store.byName[x])" :key="n" class="flex items-center pr-2 hover:bg-hover">
          <button
            type="button"
            class="flex h-11 min-w-0 flex-1 items-center gap-2 pl-4 text-left text-body"
            :class="[store.byName[n].status === 'Done' || store.byName[n].status === 'Cancelled' ? 'text-faint line-through' : 'text-ink', isOverdue(d, store.byName[n].status) && 'text-danger']"
            @click="openTask(n)"
          >
            <StatusIcon :status="store.byName[n].status" :size="14" />
            <span class="min-w-0 flex-1 truncate">{{ store.byName[n].title }}</span>
            <PriorityIcon :priority="store.byName[n].priority" :size="14" />
          </button>
          <DuePicker :date="d" :status="store.byName[n].status" :label="__('Move to date')" @change="(nd) => reschedule(n, nd || null)" />
        </div>
      </section>
    </div>
    <div v-else-if="narrow" class="min-h-0 flex-1 overflow-auto">
      <div class="grid grid-cols-7 border-b border-line text-center text-meta text-faint">
        <div v-for="w in weekdays" :key="w" class="h-8 leading-8 capitalize">{{ w }}</div>
      </div>
      <div class="grid auto-rows-[64px] grid-cols-7">
        <button
          v-for="d in range.days"
          :key="d"
          type="button"
          class="flex min-w-0 flex-col items-center gap-1 border-r border-b border-line pt-1.5 [&:nth-child(7n)]:border-r-0"
          :class="d.slice(0, 7) !== anchor.slice(0, 7) && 'bg-sidebar/60'"
          :aria-label="formatDay(d) + ((byDay[d] || []).length ? ' · ' + count((byDay[d] || []).length, '{0} task', '{0} tasks') : '')"
          @click="((mode = 'week'), (anchor = d))"
        >
          <span class="inline-flex size-6 items-center justify-center rounded-full text-13 tabular" :class="d === nowRef ? 'bg-accent font-semibold text-on-accent' : d.slice(0, 7) === anchor.slice(0, 7) ? 'text-ink' : 'text-faint'">{{ Number(d.slice(8)) }}</span>
          <span v-if="(byDay[d] || []).length" class="flex items-center gap-0.5">
            <span v-for="n in (byDay[d] || []).slice(0, 3)" :key="n" class="size-1.5 rounded-full" :style="{ background: dotColor(n) }" />
            <span v-if="(byDay[d] || []).length > 3" class="text-[10px] leading-none text-faint">+{{ (byDay[d] || []).length - 3 }}</span>
          </span>
        </button>
      </div>
    </div>
    <div v-else class="min-h-0 flex-1 overflow-auto">
      <div class="grid min-w-[700px] grid-cols-7 border-b border-line text-meta text-faint">
        <div v-for="w in weekdays" :key="w" class="h-8 px-2 leading-8 capitalize">{{ w }}</div>
      </div>
      <div class="grid min-w-[700px] grid-cols-7" :class="mode === 'month' ? 'auto-rows-[minmax(112px,1fr)]' : 'min-h-[calc(100%-33px)]'">
        <div
          v-for="d in range.days"
          :key="d"
          class="group relative flex min-w-0 flex-col gap-0.5 border-r border-b border-line p-1 [&:nth-child(7n)]:border-r-0"
          :class="[mode === 'month' && d.slice(0, 7) !== anchor.slice(0, 7) && 'bg-sidebar/60', dragOver === d && 'bg-accent-soft']"
          @dragover.prevent="dragOver = d"
          @dragleave="dragOver === d && (dragOver = null)"
          @drop.prevent="onDrop($event, d)"
          @dblclick.self="ui.openCreate({ due_date: d, project: project || undefined })"
        >
          <div class="flex h-6 items-center justify-between px-1">
            <span class="inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-meta tabular" :class="d === nowRef ? 'bg-accent font-semibold text-on-accent' : d.slice(0, 7) === anchor.slice(0, 7) || mode === 'week' ? 'text-muted' : 'text-faint'">{{ Number(d.slice(8)) }}</span>
            <button type="button" class="inline-flex size-5 items-center justify-center rounded text-faint hover:bg-hover hover:text-ink group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:hover)]:opacity-0" :aria-label="__('New task on {0}', formatDay(d))" @click="ui.openCreate({ due_date: d, project: project || undefined })"><Plus class="size-3.5" /></button>
          </div>
          <template v-for="(n, i) in byDay[d] || []" :key="n">
            <div
              v-if="store.byName[n] && (mode === 'week' || i < LIMIT || (byDay[d] || []).length === LIMIT + 1)"
              role="button"
              tabindex="0"
              :draggable="store.byName[n].can_write !== false"
              :data-cal-task="n"
              :aria-keyshortcuts="'Shift+ArrowLeft Shift+ArrowRight Shift+ArrowUp Shift+ArrowDown'"
              class="flex h-6 min-w-0 shrink-0 cursor-pointer items-center gap-1.5 rounded px-1.5 text-left text-meta hover:bg-hover"
              :class="[store.byName[n].status === 'Done' || store.byName[n].status === 'Cancelled' ? 'text-faint line-through' : 'text-ink', isOverdue(d, store.byName[n].status) && 'text-danger']"
              :style="store.byName[n].project && projects.map[store.byName[n].project!] ? { boxShadow: `inset 2px 0 0 ${projects.map[store.byName[n].project!].color}` } : undefined"
              :title="`${n} · ${store.byName[n].title}`"
              @dragstart="onDragStart($event, n)"
              @keydown="onChipKey($event, n, d)"
              @click="openTask(n)"
            >
              <StatusIcon :status="store.byName[n].status" :size="12" />
              <span class="min-w-0 flex-1 truncate">{{ store.byName[n].title }}</span>
              <PriorityIcon v-if="mode === 'week'" :priority="store.byName[n].priority" :size="12" />
            </div>
          </template>
          <button v-if="mode === 'month' && (byDay[d] || []).length > LIMIT + 1" type="button" class="h-5 rounded px-1.5 text-left text-meta text-muted hover:bg-hover" @click="((mode = 'week'), (anchor = d))">{{ __('{0} more', (byDay[d] || []).length - LIMIT) }}</button>
        </div>
      </div>
    </div>
  </div>
</template>
