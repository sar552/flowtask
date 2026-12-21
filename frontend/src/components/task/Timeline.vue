<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { Lock, Pencil } from '@lucide/vue'
import Avatar from '@/components/ui/Avatar.vue'
import Btn from '@/components/ui/Btn.vue'
import LoadError from '@/components/ui/LoadError.vue'
import StatusIcon from './StatusIcon.vue'
import Attachments from './Attachments.vue'
import { call } from '@/lib/api'
import { __, count } from '@/lib/i18n'
import { formatDateTime, formatDay, relative } from '@/lib/dates'
import { plainText, renderRich } from '@/lib/text'
import { describeActivity } from '@/lib/activity'
import { useTasks } from '@/stores/tasks'
import { useSession } from '@/stores/session'
import { useProjects } from '@/stores/projects'
import { useUI } from '@/stores/ui'
import type { Status, TimelineItem, UserCard } from '@/lib/types'

// internal: whether this user sees the task's internal notes (task.can.internal)
const props = defineProps<{ task: string; internal?: boolean }>()
const store = useTasks()
const session = useSession()
const projects = useProjects()
const ui = useUI()
const items = ref<TimelineItem[]>([])
const loading = ref(true)
const truncated = ref(false)
const failed = shallowRef<unknown>(null)
const tab = ref<'all' | 'comments' | 'history' | 'notes'>('all')
const editing = ref<string | null>(null)
const draft = ref('')

async function load() {
  try {
    const res = await call<{ items: TimelineItem[]; users: Record<string, UserCard>; truncated?: boolean }>('comments.timeline', { task: props.task })
    store.addUsers(res.users)
    items.value = res.items
    truncated.value = !!res.truncated
    failed.value = null
  } catch (e) {
    if (items.value.length) ui.error(e)
    else failed.value = e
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

const describe = (i: TimelineItem) => describeActivity(i, who, (p) => projects.map[p]?.project_name || p)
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
/** An edit with changed text: the task panel asks before closing over it. */
const editDirty = computed(() => {
  if (!editing.value) return false
  const item = items.value.find((i) => i.name === editing.value)
  return !!item && draft.value !== (item.content || '')
})
function cancelEdit() {
  editing.value = null
}
defineExpose({ load, editDirty, cancelEdit })
</script>

<template>
  <div>
    <div class="mb-3 flex items-center gap-1" role="tablist">
      <button
        v-for="t in (['all', 'comments', 'history', ...(internal ? ['notes'] : [])] as const)"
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
    <LoadError v-else-if="failed" compact :error="failed" @retry="((loading = true), load())" />
    <p v-else-if="!shown.length" class="py-4 text-13 text-faint">{{ tab === 'notes' ? __('No internal notes yet.') : __('Nothing here yet.') }}</p>
    <p v-if="truncated && !loading" class="mb-3 rounded-md bg-surface px-3 py-2 text-meta text-muted">{{ __('Only the latest 1000 entries of each kind are shown.') }}</p>
    <ol v-if="!loading && !failed && shown.length" class="relative space-y-3">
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
              <span class="text-meta text-faint" :title="formatDateTime(i.creation)">{{ relative(i.creation) }}</span>
              <span v-if="i.edited_on" class="text-meta text-faint underline decoration-dotted underline-offset-2" :title="i.original_content ? __('First written as: {0}', plainText(i.original_content, store.users)) : formatDateTime(i.edited_on)">· {{ __('edited') }}</span>
              <button v-if="i.owner === session.user.name && editing !== i.name" type="button" class="ml-auto text-faint hover:text-ink" :aria-label="__('Edit')" @click="startEdit(i)"><Pencil class="size-3" /></button>
            </div>
            <div v-if="editing === i.name" class="mt-1.5">
              <textarea v-model="draft" rows="3" class="w-full resize-y rounded-md border border-line bg-canvas px-2 py-1.5 text-body outline-none focus:border-accent" @keydown.meta.enter="saveEdit(i)" @keydown.ctrl.enter="saveEdit(i)" @keydown.escape.stop="editing = null" />
              <div class="mt-1 flex justify-end gap-1">
                <Btn size="sm" variant="ghost" @click="editing = null">{{ __('Cancel') }}</Btn>
                <Btn size="sm" variant="primary" :disabled="!draft.trim() && !i.files.length" @click="saveEdit(i)">{{ __('Save') }}</Btn>
              </div>
            </div>
            <div v-else-if="i.content" class="rich mt-0.5 text-body break-words text-ink" v-html="renderRich(i.content, store.users)" />
            <p v-else-if="i.files.length" class="mt-0.5 text-13 text-muted">{{ count(i.files.length, 'Attached {0} file', 'Attached {0} files') }}</p>
            <Attachments v-if="i.files.length" class="mt-2" compact :files="i.files" :doctype="i.kind === 'note' ? 'FlowTask Internal Note' : 'FlowTask Comment'" :docname="i.name" />
          </div>
        </div>
      </li>
    </ol>
  </div>
</template>
