<script setup lang="ts">
import { ref } from 'vue'
import { Plus } from '@lucide/vue'
import StatusPicker from './StatusPicker.vue'
import Avatar from '@/components/ui/Avatar.vue'
import { useTasks } from '@/stores/tasks'
import { useOpenTask } from '@/lib/nav'
import { useUI } from '@/stores/ui'
import { askCancelReason } from '@/lib/cancel'
import { statusChoices, statusExclude } from '@/lib/meta'
import { useSession } from '@/stores/session'
import { __ } from '@/lib/i18n'
import type { Task } from '@/lib/types'

const props = defineProps<{ task: Task; subtasks: Task[]; editable: boolean }>()
const emit = defineEmits<{ changed: [] }>()
const store = useTasks()
const ui = useUI()
const openTask = useOpenTask()
const staff = useSession().doesWork
/** each subtask carries its own rights: its assignee moves it along, whoever gave it may cancel it */
function rights(s: Task) {
  const row = store.byName[s.name] || s
  return { status: row.status, can_work: row.can_work, can_write: row.can_write }
}
const title = ref('')
const addInput = ref<HTMLInputElement | null>(null)
/** the panel's "+ Subtask" button opens the list with the cursor here */
defineExpose({ focus: () => addInput.value?.focus() })
const busy = ref(false)

async function add() {
  const t = title.value.trim()
  if (!t || busy.value) return
  busy.value = true
  try {
    await store.create({ title: t, parent_task: props.task.name, project: props.task.project, assigned_to: props.task.assigned_to, task_type: 'General Task' })
    title.value = ''
    emit('changed')
  } catch (e) {
    ui.error(e)
  } finally {
    busy.value = false
  }
}
async function setStatus(name: string, status: any) {
  const sub = store.byName[name] || props.subtasks.find((s) => s.name === name)
  let reason: string | null = null
  if (status === 'Cancelled' && sub) {
    reason = await askCancelReason([sub])
    if (reason === null) return
  }
  await store.update(name, reason ? { status, reason } : { status }).catch(() => undefined)
  emit('changed')
}
</script>

<template>
  <div v-if="subtasks.length || editable">
    <h3 class="mb-1.5 text-13 font-medium text-muted">{{ __('Subtasks') }} <span v-if="subtasks.length" class="font-normal text-faint tabular">{{ subtasks.filter((s) => s.status === 'Done' || s.status === 'Cancelled').length }}/{{ subtasks.length }}</span></h3>
    <ul class="overflow-hidden rounded-md border border-line" :class="!subtasks.length && 'hidden'">
      <li v-for="s in subtasks" :key="s.name" class="flex h-9 items-center gap-2 border-b border-line px-2 last:border-b-0 hover:bg-hover/60">
        <StatusPicker :status="rights(s).status" :disabled="!staff || !statusChoices(rights(s)).length" :exclude="statusExclude(rights(s))" @change="(st) => setStatus(s.name, st)" />
        <button type="button" class="min-w-0 flex-1 truncate text-left text-body" :class="(store.byName[s.name]?.status || s.status) === 'Done' && 'text-muted line-through'" @click="openTask(s.name)">{{ store.byName[s.name]?.title || s.title }}</button>
        <span class="font-mono text-meta text-faint">{{ s.name }}</span>
        <Avatar v-if="s.assigned_to" :user="store.users[s.assigned_to]" :name="s.assigned_to" :size="18" />
      </li>
    </ul>
    <form v-if="editable" class="mt-1 flex items-center gap-2 px-1" @submit.prevent="add">
      <Plus class="size-4 text-faint" aria-hidden="true" />
      <input ref="addInput" v-model="title" :disabled="busy" :placeholder="__('Add a subtask')" :aria-label="__('Add a subtask')" class="h-8 flex-1 bg-transparent text-body outline-none placeholder:text-faint" />
    </form>
  </div>
</template>
