<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { Lock, Pencil } from '@lucide/vue'
import Avatar from '@/components/ui/Avatar.vue'
import Btn from '@/components/ui/Btn.vue'
import StatusIcon from './StatusIcon.vue'
import Attachments from './Attachments.vue'
import { call } from '@/lib/api'
import { __ } from '@/lib/i18n'
import { formatDateTime, formatDay, relative } from '@/lib/dates'
import { renderRich } from '@/lib/text'
import { useTasks } from '@/stores/tasks'
import { useSession } from '@/stores/session'
import { useProjects } from '@/stores/projects'
import { useUI } from '@/stores/ui'
import type { Status, TimelineItem, UserCard } from '@/lib/types'

const props = defineProps<{ task: string }>()
const store = useTasks()
const session = useSession()
const projects = useProjects()
const ui = useUI()
const items = ref<TimelineItem[]>([])
const loading = ref(true)
const tab = ref<'all' | 'comments' | 'history' | 'notes'>('all')
const editing = ref<string | null>(null)
const draft = ref('')

async function load() {
  try {
    const res = await call<{ items: TimelineItem[]; users: Record<string, UserCard> }>('comments.timeline', { task: props.task })
    store.addUsers(res.users)
    items.value = res.items
  } catch (e) {
    ui.error(e)
  } finally {
    loading.value = false
  }
}
watch(() => props.task, () => ((loading.value = true), load()), { immediate: true })
const off = store.subscribe((name, event) => {
  if (name === props.task && (event === 'timeline' || event === 'changed' || event === 'updated')) load()
})
onBeforeUnmount(off)

const shown = computed(() =>
  items.value.filter((i) =>
    tab.value === 'all' ? true : tab.value === 'comments' ? i.kind === 'comment' : tab.value === 'notes' ? i.kind === 'note' : i.kind === 'activity',
  ),
)
const who = (u: string) => store.users[u]?.full_name || u

function describe(i: TimelineItem): string {
  const to = i.to_value || ''
  const from = i.from_value || ''
  switch (i.activity_type) {
    case 'Created':
      return __('created the task')
    case 'Status':
      return __('changed the status to {0}', __(to))
    case 'Assignment':
      return to ? __('assigned it to {0}', who(to)) : __('removed the assignee')
    case 'Priority':
      return __('set the priority to {0}', __(to || 'No Priority'))
    case 'Due Date':
      return to ? __('set the due date to {0}', formatDay(to, true)) : __('removed the due date')
    case 'Project':
      return to ? __('moved it to {0}', projects.map[to]?.project_name || to) : __('removed it from the project')
    case 'Type':
      return __('changed the type to {0}', __(to))
    case 'Title':
      return __('renamed the task')
    case 'Completed':
      return __('completed the task')
    case 'Reopened':
      return __('reopened the task')
    case 'Confirmed':
      return __('confirmed the work is done')
    case 'Reopen Requested':
      return __('asked to reopen the task')
    case 'Info Requested':
      return __('asked for more information')
    case 'Replied':
      return __('replied to the question')
    case 'Duplicate':
      return __('marked it as a duplicate of {0}', to)
    case 'Archived':
      return __('archived the task')
    case 'Restored':
      return __('restored the task')
    default:
      return i.activity_type || ''
  }
}
const statusOf = (i: TimelineItem) => (['Status', 'Completed', 'Reopened', 'Created'].includes(i.activity_type || '') ? (i.to_value as Status) : null)

function startEdit(i: TimelineItem) {
  editing.value = i.name
  draft.value = i.content || ''
}
async function saveEdit(i: TimelineItem) {
  try {
    await call('comments.edit_comment', { name: i.name, content: draft.value, internal: i.kind === 'note' ? 1 : 0 })
    editing.value = null
    load()
  } catch (e) {
    ui.error(e)
  }
}
defineExpose({ load })
</script>

<template>
  <div>
    <div class="mb-3 flex items-center gap-1" role="tablist">
      <button
        v-for="t in (['all', 'comments', 'history', ...(session.isStaff ? ['notes'] : [])] as const)"
        :key="t"
        type="button"
        role="tab"
        :aria-selected="tab === t"
        class="h-7 rounded-md px-2.5 text-13"
        :class="tab === t ? 'bg-hover font-medium text-ink' : 'text-muted hover:text-ink'"
        @click="tab = t as any"
      >
        {{ { all: __('Activity'), comments: __('Comments'), history: __('History'), notes: __('Internal notes') }[t] }}
      </button>
    </div>
    <div v-if="loading" class="space-y-3" aria-hidden="true">
      <div v-for="i in 3" :key="i" class="flex gap-2"><span class="skeleton size-6 rounded-full" /><span class="skeleton h-10 flex-1" /></div>
    </div>
    <p v-else-if="!shown.length" class="py-4 text-13 text-faint">{{ tab === 'notes' ? __('No internal notes yet.') : __('Nothing here yet.') }}</p>
    <ol v-else class="relative space-y-3">
      <li v-for="i in shown" :key="i.kind + i.name" class="relative">
        <div v-if="i.kind === 'activity'" class="flex items-start gap-2 pl-1 text-13 text-muted">
          <span class="mt-0.5 flex size-5 shrink-0 items-center justify-center">
            <StatusIcon v-if="statusOf(i)" :status="statusOf(i)!" :size="14" />
            <span v-else class="size-1.5 rounded-full bg-line-strong" />
          </span>
          <p class="min-w-0 flex-1">
            <span class="font-medium text-ink">{{ who(i.owner) }}</span> {{ describe(i) }}
            <span class="text-faint" :title="formatDateTime(i.creation)"> · {{ relative(i.creation) }}</span>
            <span v-if="i.reason" class="mt-1 block rounded-md bg-surface px-2.5 py-1.5 text-ink">{{ i.reason }}</span>
          </p>
        </div>
        <div v-else class="flex items-start gap-2.5">
          <Avatar :user="store.users[i.owner]" :name="i.owner" :size="24" class="mt-0.5" />
          <div class="min-w-0 flex-1 rounded-lg border px-3 py-2" :class="i.kind === 'note' ? 'border-warning/40 bg-warning/5' : 'border-line'">
            <div class="flex items-center gap-2 text-13">
              <span class="font-medium text-ink">{{ who(i.owner) }}</span>
              <span v-if="i.kind === 'note'" class="inline-flex items-center gap-0.5 text-meta font-medium text-warning"><Lock class="size-3" />{{ __('Internal') }}</span>
              <span class="text-meta text-faint" :title="formatDateTime(i.creation)">{{ relative(i.creation) }}<template v-if="i.edited_on"> · {{ __('edited') }}</template></span>
              <button v-if="i.owner === session.user.name && editing !== i.name" type="button" class="ml-auto text-faint hover:text-ink" :aria-label="__('Edit')" @click="startEdit(i)"><Pencil class="size-3" /></button>
            </div>
            <div v-if="editing === i.name" class="mt-1.5">
              <textarea v-model="draft" rows="3" class="w-full resize-y rounded-md border border-line bg-canvas px-2 py-1.5 text-body outline-none focus:border-accent" @keydown.meta.enter="saveEdit(i)" @keydown.ctrl.enter="saveEdit(i)" @keydown.escape.stop="editing = null" />
              <div class="mt-1 flex justify-end gap-1">
                <Btn size="sm" variant="ghost" @click="editing = null">{{ __('Cancel') }}</Btn>
                <Btn size="sm" variant="primary" :disabled="!draft.trim()" @click="saveEdit(i)">{{ __('Save') }}</Btn>
              </div>
            </div>
            <div v-else class="rich mt-0.5 text-body break-words text-ink" v-html="renderRich(i.content, store.users)" />
            <Attachments v-if="i.files.length" class="mt-2" compact :files="i.files" :doctype="i.kind === 'note' ? 'FlowTask Internal Note' : 'FlowTask Comment'" :docname="i.name" />
          </div>
        </div>
      </li>
    </ol>
  </div>
</template>
