<script setup lang="ts">
import { computed } from 'vue'
import { Check, CheckSquare, GitBranch, MessageSquare, Paperclip, Lock, HelpCircle, RotateCcw } from '@lucide/vue'
import StatusPicker from './StatusPicker.vue'
import PriorityPicker from './PriorityPicker.vue'
import AssigneePicker from './AssigneePicker.vue'
import DuePicker from './DuePicker.vue'
import ProjectPicker from './ProjectPicker.vue'
import TypeIcon from './TypeIcon.vue'
import { useTasks } from '@/stores/tasks'
import { useSession } from '@/stores/session'
import { useUI } from '@/stores/ui'
import { __ } from '@/lib/i18n'
import type { Status } from '@/lib/types'

const props = defineProps<{ name: string; selected?: boolean; active?: boolean; selecting?: boolean; columns: Set<string> }>()
const emit = defineEmits<{ open: [name: string]; toggle: [name: string, range: boolean] }>()
const store = useTasks()
const session = useSession()
const ui = useUI()
const t = computed(() => store.byName[props.name])
const staff = session.isStaff
const done = computed(() => t.value?.status === 'Done' || t.value?.status === 'Cancelled')
const sub = computed(() => (Array.isArray(t.value?.subtasks) && typeof t.value.subtasks[0] === 'number' ? (t.value.subtasks as [number, number]) : null))
const check = computed(() => (Array.isArray(t.value?.checklist) && typeof t.value.checklist[0] === 'number' ? (t.value.checklist as [number, number]) : null))
const files = computed(() => (typeof t.value?.attachments === 'number' ? t.value.attachments : 0))

async function set(values: Record<string, any>) {
  await store.update(props.name, values).catch(() => undefined)
}
async function setStatus(status: Status) {
  let reason: string | null | undefined
  if (status === 'Cancelled') {
    reason = await ui.ask({ title: __('Cancel task'), placeholder: __('Reason (optional)'), confirmLabel: __('Cancel task'), danger: true })
    if (reason === null) return
  }
  await set(reason ? { status, reason } : { status })
}
async function markDone() {
  if (!t.value) return
  const prev = t.value.status
  await set({ status: 'Done' })
  ui.toast(__('{0} completed', props.name), 'success', { label: __('Undo'), run: () => set({ status: prev }) })
}
</script>

<template>
  <div
    v-if="t"
    role="row"
    :aria-selected="selected"
    :data-task="name"
    class="group relative flex h-11 cursor-default items-center gap-2 border-b border-line pr-3 pl-2 transition-colors duration-[var(--dur)] sm:h-12 sm:pl-3"
    :class="[selected ? 'bg-accent-soft' : active ? 'bg-hover' : 'hover:bg-hover/70']"
    @click="emit('open', name)"
  >
    <span v-if="active" class="absolute inset-y-0 left-0 w-0.5 bg-accent" aria-hidden="true" />
    <button
      v-if="staff"
      type="button"
      class="hidden size-4 shrink-0 items-center justify-center rounded border transition-opacity sm:flex"
      :class="selected ? 'border-accent bg-accent text-on-accent' : 'border-line-strong opacity-0 group-hover:opacity-100 focus-visible:opacity-100' + (selecting ? ' opacity-100' : '')"
      :aria-label="__('Select')"
      @click.stop="emit('toggle', name, ($event as MouseEvent).shiftKey)"
    >
      <Check v-if="selected" class="size-3" :stroke-width="3" />
    </button>
    <StatusPicker :status="t.status" :disabled="!staff" @change="setStatus" @click.stop />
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
      <button
        v-if="staff && !done"
        type="button"
        class="hidden size-7 items-center justify-center rounded-md text-faint opacity-0 transition-opacity hover:bg-canvas hover:text-success group-hover:opacity-100 focus-visible:opacity-100 sm:flex"
        :aria-label="__('Mark as done')"
        :title="__('Mark as done')"
        @click="markDone"
      >
        <Check class="size-4" />
      </button>
      <ProjectPicker v-if="staff && columns.has('project')" :project="t.project" class="hidden lg:inline-flex" @change="(p) => set({ project: p })" />
      <DuePicker v-if="columns.has('due')" :date="t.due_date" :status="t.status" :disabled="!staff" @change="(d) => set({ due_date: d })" />
      <PriorityPicker v-if="staff && columns.has('priority')" :priority="t.priority" @change="(p) => set({ priority: p })" />
      <AssigneePicker v-if="columns.has('assignee')" :user="t.assigned_to" :disabled="!staff || t.visibility === 'Private'" @change="(u) => set({ assigned_to: u })" />
    </div>
  </div>
</template>
