<script setup lang="ts">
import { computed } from 'vue'
import { Check, CheckSquare, GitBranch, MessageSquare, Paperclip, Lock, HelpCircle, RotateCcw } from '@lucide/vue'
import StatusPicker from './StatusPicker.vue'
import PriorityPicker from './PriorityPicker.vue'
import AssigneePicker from './AssigneePicker.vue'
import DuePicker from './DuePicker.vue'
import ProjectPicker from './ProjectPicker.vue'
import TypeIcon from './TypeIcon.vue'
import InboxActions from './InboxActions.vue'
import Avatar from '@/components/ui/Avatar.vue'
import { relative } from '@/lib/dates'
import { checklistCounts, fileCount, subtaskCounts } from '@/lib/counts'
import { useTasks } from '@/stores/tasks'
import { useSession } from '@/stores/session'
import { useUI } from '@/stores/ui'
import { askCancelReason } from '@/lib/cancel'
import { statusChoices, statusExclude } from '@/lib/meta'
import { __ } from '@/lib/i18n'
import type { Status } from '@/lib/types'

const props = defineProps<{ name: string; selected?: boolean; active?: boolean; selecting?: boolean; tabbable?: boolean; columns: Set<string> }>()
const emit = defineEmits<{ open: [name: string]; toggle: [name: string, range: boolean] }>()
const store = useTasks()
const session = useSession()
const ui = useUI()
const t = computed(() => store.byName[props.name])
const staff = session.doesWork  // developers, managers and workers do tasks
const done = computed(() => t.value?.status === 'Done' || t.value?.status === 'Cancelled')
/** plan the task (dates, people, project) / move it along: once it is given, the assignee's alone */
const canWrite = computed(() => staff && t.value?.can_write !== false)
const canWork = computed(() => staff && t.value?.can_work !== false)
const statusMenu = computed(() => (t.value ? { choices: statusChoices(t.value), exclude: statusExclude(t.value) } : { choices: [], exclude: [] }))
const sub = computed(() => subtaskCounts(t.value))
const check = computed(() => checklistCounts(t.value))
const files = computed(() => fileCount(t.value))
/** What a screen reader says when the row takes focus. */
const rowLabel = computed(() => (t.value ? [t.value.name, t.value.title, __(t.value.status)].join(', ') : ''))
/** An empty deadline or project offers its button when the row is hovered or focused, not on every row. */
const EMPTY = 'max-sm:hidden [@media(hover:hover)]:opacity-0 group-hover:opacity-100 focus-within:opacity-100'

/*
 * Phones have no checkbox column: a long press selects a row, and while anything is
 * selected a tap adds or removes rows instead of opening them. A press that moves is a
 * scroll, not a press.
 */
const LONG_PRESS_MS = 500
let pressTimer: ReturnType<typeof setTimeout> | null = null
let pressAt: [number, number] | null = null
let lastTouch = false
let swallowClick = false
function clearPress() {
  if (pressTimer) clearTimeout(pressTimer)
  pressTimer = null
  pressAt = null
}
function onPointerDown(e: PointerEvent) {
  lastTouch = e.pointerType === 'touch'
  swallowClick = false
  clearPress()
  if (!lastTouch || !staff) return
  pressAt = [e.clientX, e.clientY]
  pressTimer = setTimeout(() => {
    pressTimer = null
    swallowClick = true
    navigator.vibrate?.(10)
    emit('toggle', props.name, false)
  }, LONG_PRESS_MS)
}
function onPointerMove(e: PointerEvent) {
  if (pressAt && Math.hypot(e.clientX - pressAt[0], e.clientY - pressAt[1]) > 10) clearPress()
}
function onClick() {
  if (swallowClick) {
    swallowClick = false
    return
  }
  if (lastTouch && staff && props.selecting) emit('toggle', props.name, false)
  else emit('open', props.name)
}

async function set(values: Record<string, any>) {
  await store.update(props.name, values).catch(() => undefined)
}
async function setStatus(status: Status) {
  let reason: string | null | undefined
  if (status === 'Cancelled') {
    if (!t.value) return
    reason = await askCancelReason([t.value])
    if (reason === null) return
  }
  await set(reason ? { status, reason } : { status })
}
async function markDone() {
  if (!t.value) return
  const ok = await store.update(props.name, { status: 'Done' }).then(() => true, () => false)
  if (!ok) return
  // the server remembers where the task was (Waiting and whom it waits on included) and puts it back
  ui.toast(__('{0} completed', props.name), 'success', {
    label: __('Undo'),
    run: () => store.action(props.name, 'undo_complete').catch((e) => ui.error(e)),
  })
}
</script>

<template>
  <div
    v-if="t"
    role="listitem"
    :tabindex="tabbable ? 0 : -1"
    :aria-label="rowLabel"
    :data-task="name"
    class="group relative flex h-11 cursor-default items-center gap-2 border-b border-line pr-3 pl-2 transition-colors duration-[var(--dur)] [-webkit-touch-callout:none] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent max-sm:select-none sm:h-12 sm:pl-3"
    :class="[selected ? 'bg-accent-soft' : active ? 'bg-hover' : 'hover:bg-hover/70']"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="clearPress"
    @pointercancel="clearPress"
    @contextmenu="lastTouch && staff && $event.preventDefault()"
    @click="onClick"
    @keydown.enter.self.prevent="emit('open', name)"
  >
    <span v-if="active" class="absolute inset-y-0 left-0 w-0.5 bg-accent" aria-hidden="true" />
    <button
      v-if="staff"
      type="button"
      class="size-4 shrink-0 items-center justify-center rounded border transition-opacity"
      :class="[
        selecting || selected ? 'flex' : 'hidden sm:flex',
        selected ? 'border-accent bg-accent text-on-accent' : 'border-line-strong [@media(hover:hover)]:opacity-0 group-hover:opacity-100 focus-visible:opacity-100' + (selecting ? ' opacity-100' : ''),
      ]"
      role="checkbox"
      :aria-checked="selected ? 'true' : 'false'"
      :aria-label="__('Select {0}', name)"
      @click.stop="emit('toggle', name, ($event as MouseEvent).shiftKey)"
    >
      <Check v-if="selected" class="size-3" :stroke-width="3" />
    </button>
    <StatusPicker :status="t.status" :disabled="!staff || !statusMenu.choices.length" :exclude="statusMenu.exclude" @change="setStatus" @click.stop />
    <span class="hidden w-[68px] shrink-0 font-mono text-meta text-faint tabular sm:inline">{{ t.name }}</span>
    <TypeIcon v-if="columns.has('type')" :type="t.task_type" class="hidden sm:block" />
    <div class="flex min-w-0 flex-1 items-center gap-2">
      <Lock v-if="t.visibility === 'Private'" class="size-3 shrink-0 text-faint" :aria-label="__('Personal')" />
      <span class="truncate text-body" :class="done ? 'text-muted line-through decoration-line-strong' : 'text-ink'">{{ t.title }}</span>
      <span v-if="t.waiting_on === 'Requester'" class="inline-flex shrink-0 items-center gap-1 rounded px-1.5 text-meta font-medium text-warning ring-1 ring-warning/30"><HelpCircle class="size-3" />{{ __('Asked requester') }}</span>
      <span v-if="t.reopen_requested" class="inline-flex shrink-0 items-center gap-1 rounded px-1.5 text-meta font-medium text-danger ring-1 ring-danger/30"><RotateCcw class="size-3" />{{ __('Reopen asked') }}</span>
      <span class="hidden shrink-0 items-center gap-2.5 text-meta text-faint md:flex">
        <span v-if="sub && sub[1]" class="inline-flex items-center gap-0.5 tabular" :title="__('Subtasks')"><GitBranch class="size-3" />{{ sub[0] }}/{{ sub[1] }}</span>
        <span v-if="check && check[1]" class="inline-flex items-center gap-0.5 tabular" :title="__('Checklist')"><CheckSquare class="size-3" />{{ check[0] }}/{{ check[1] }}</span>
        <span v-if="t.comments" class="inline-flex items-center gap-0.5 tabular" :title="__('Comments')"><MessageSquare class="size-3" />{{ t.comments }}</span>
        <span v-if="files" class="inline-flex items-center gap-0.5 tabular" :title="__('Attachments')"><Paperclip class="size-3" />{{ files }}</span>
      </span>
      <span v-if="columns.has('tags') && t.tags?.length" class="hidden shrink-0 gap-1 lg:flex">
        <span v-for="tag in t.tags.slice(0, 2)" :key="tag" class="rounded-full border border-line px-1.5 text-meta text-muted">{{ tag }}</span>
      </span>
    </div>
    <div class="flex shrink-0 items-center gap-1" @click.stop>
      <InboxActions v-if="canWrite && t.status === 'Inbox' && t.visibility !== 'Private'" :name="name" />
      <button
        v-if="canWork && !done && t.status !== 'Inbox'"
        type="button"
        class="flex size-7 items-center justify-center rounded-md text-faint transition-opacity hover:bg-canvas hover:text-success [@media(hover:hover)]:opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
        :aria-label="__('Mark as done')"
        :title="__('Mark as done')"
        @click="markDone"
      >
        <Check class="size-4" />
      </button>
      <span v-if="columns.has('requester') && t.requested_by" class="hidden min-w-0 shrink items-center gap-1.5 pr-1 text-meta text-muted md:inline-flex" :title="__('Requester')">
        <span v-if="t.requested_urgency === 'Urgent' || t.requested_urgency === 'High'" class="font-medium" :class="t.requested_urgency === 'Urgent' ? 'text-danger' : 'text-warning'" :title="__('Requested urgency')">{{ __(t.requested_urgency) }}</span>
        <Avatar :user="store.users[t.requested_by]" :name="t.requested_by" :size="16" />
        <span class="max-w-36 truncate text-ink/80">{{ store.users[t.requested_by]?.full_name || t.requested_by }}</span>
        <span class="shrink-0 text-faint tabular">{{ relative(t.creation) }}</span>
      </span>
      <ProjectPicker v-if="staff && columns.has('project')" :project="t.project" :disabled="!canWrite" show-empty class="max-lg:hidden" :class="!t.project && EMPTY" @change="(p) => set({ project: p })" />
      <DuePicker v-if="columns.has('due')" :date="t.due_date" :status="t.status" :show-empty="canWrite" :disabled="!canWrite" :class="!t.due_date && EMPTY" @change="(d) => set({ due_date: d })" />
      <PriorityPicker v-if="staff && columns.has('priority')" :class="!t.priority || t.priority === 'No Priority' ? 'max-sm:hidden' : ''" :priority="t.priority" :disabled="!canWrite" @change="(p) => set({ priority: p })" />
      <AssigneePicker v-if="columns.has('assignee')" :class="t.assigned_to ? '' : 'max-sm:hidden'" :user="t.assigned_to" :disabled="!canWrite || t.visibility === 'Private'" @change="(u) => set({ assigned_to: u })" />
    </div>
  </div>
</template>
