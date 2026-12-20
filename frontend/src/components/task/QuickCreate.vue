<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { Lock } from '@lucide/vue'
import Dialog from '@/components/ui/Dialog.vue'
import Btn from '@/components/ui/Btn.vue'
import StatusPicker from './StatusPicker.vue'
import PriorityPicker from './PriorityPicker.vue'
import AssigneePicker from './AssigneePicker.vue'
import DuePicker from './DuePicker.vue'
import ProjectPicker from './ProjectPicker.vue'
import TypePicker from './TypePicker.vue'
import RequestForm from './RequestForm.vue'
import StatusIcon from './StatusIcon.vue'
import PriorityIcon from './PriorityIcon.vue'
import TypeIcon from './TypeIcon.vue'
import { useUI } from '@/stores/ui'
import { useSession } from '@/stores/session'
import { useTasks } from '@/stores/tasks'
import { useOpenTask } from '@/lib/nav'
import { modKey } from '@/lib/shortcuts'
import { __ } from '@/lib/i18n'
import type { Priority, Status } from '@/lib/types'

const ui = useUI()
const session = useSession()
const store = useTasks()
const openTask = useOpenTask()
const busy = ref(false)
const more = ref(false)
const form = reactive({
  title: '',
  description: '',
  status: 'To Do' as Status,
  priority: 'No Priority' as Priority,
  assigned_to: session.user.name as string | null,
  due_date: null as string | null,
  project: null as string | null,
  task_type: 'General Task',
  personal: false,
})
const open = computed(() => ui.quickCreate.open)

watch(open, (v) => {
  if (!v) return
  const d = ui.quickCreate.defaults as Record<string, any>
  Object.assign(form, {
    title: '',
    description: '',
    status: d.status || 'To Do',
    priority: d.priority || 'No Priority',
    assigned_to: 'assigned_to' in d ? d.assigned_to : session.user.name,
    due_date: d.due_date || null,
    project: d.project || null,
    task_type: d.task_type || 'General Task',
    personal: d.visibility === 'Private',
  })
  more.value = !!d.description
})

function close() {
  ui.quickCreate.open = false
}

async function submit(keepOpen = false) {
  if (!form.title.trim() || busy.value) return
  busy.value = true
  try {
    const values: Record<string, any> = {
      title: form.title.trim(),
      description: form.description || undefined,
      status: form.status,
      priority: form.priority,
      assigned_to: form.personal ? session.user.name : form.assigned_to,
      due_date: form.due_date,
      project: form.project,
      task_type: form.personal ? 'Personal Task' : form.task_type,
      visibility: form.personal ? 'Private' : 'Standard',
    }
    const task = await store.create(values)
    ui.toast(__('{0} created', task.name), 'success', { label: __('Open'), run: () => openTask(task.name) })
    if (keepOpen) {
      form.title = ''
      form.description = ''
    } else close()
  } catch (e) {
    ui.error(e)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <Dialog :open="open" width="640px" top :label="session.isStaff ? __('New task') : __('New request')" @close="close">
    <RequestForm v-if="!session.isStaff" in-dialog @done="close" @cancel="close" />
    <form v-else class="flex flex-col" @submit.prevent="submit(false)" @keydown.meta.enter.prevent="submit(false)" @keydown.ctrl.enter.prevent="submit(false)">
      <div class="flex items-center gap-2 px-4 pt-3 text-meta text-muted">
        <span class="font-medium text-ink">{{ __('New task') }}</span>
        <button type="button" class="ml-auto inline-flex items-center gap-1 rounded-md px-1.5 py-0.5" :class="form.personal ? 'bg-accent-soft text-accent' : 'hover:bg-hover'" :aria-pressed="form.personal" @click="form.personal = !form.personal">
          <Lock class="size-3" />{{ __('Personal') }}
        </button>
      </div>
      <input
        v-model="form.title"
        autofocus
        maxlength="240"
        :placeholder="__('Task title')"
        :aria-label="__('Task title')"
        class="w-full bg-transparent px-4 pt-2 pb-1 text-section font-medium outline-none placeholder:text-faint"
      />
      <textarea v-if="more" v-model="form.description" rows="4" :placeholder="__('Description')" class="w-full resize-none bg-transparent px-4 py-1 text-body outline-none placeholder:text-faint" />
      <button v-else type="button" class="self-start px-4 py-1 text-13 text-faint hover:text-muted" @click="more = true">{{ __('Add description') }}</button>
      <div class="flex flex-wrap items-center gap-1.5 px-3 pt-2 pb-3">
        <StatusPicker :status="form.status" all @change="(s) => (form.status = s)">
          <Btn size="sm"><StatusIcon :status="form.status" />{{ __(form.status) }}</Btn>
        </StatusPicker>
        <PriorityPicker :priority="form.priority" @change="(p) => (form.priority = p)">
          <Btn size="sm"><PriorityIcon :priority="form.priority" />{{ __(form.priority) }}</Btn>
        </PriorityPicker>
        <AssigneePicker v-if="!form.personal" :user="form.assigned_to" show-label @change="(u) => (form.assigned_to = u)">
          <template #default="{ card }">
            <Btn size="sm">{{ card?.full_name || (form.assigned_to ? form.assigned_to : __('Unassigned')) }}</Btn>
          </template>
        </AssigneePicker>
        <DuePicker :date="form.due_date" @change="(d) => (form.due_date = d)">
          <Btn size="sm">{{ form.due_date ? form.due_date : __('Due date') }}</Btn>
        </DuePicker>
        <ProjectPicker v-if="!form.personal" :project="form.project" @change="(p) => (form.project = p)">
          <template #default="{ current }">
            <Btn size="sm">{{ current?.project_name || __('Project') }}</Btn>
          </template>
        </ProjectPicker>
        <TypePicker v-if="!form.personal" :type="form.task_type" @change="(v) => (form.task_type = v)">
          <Btn size="sm"><TypeIcon :type="form.task_type" />{{ __(form.task_type) }}</Btn>
        </TypePicker>
      </div>
      <div class="flex items-center gap-2 border-t border-line px-4 py-2.5">
        <span class="hidden text-meta text-faint sm:inline">{{ modKey }}+Enter</span>
        <Btn class="ml-auto" variant="ghost" @click="close">{{ __('Cancel') }}</Btn>
        <Btn variant="secondary" :disabled="!form.title.trim()" :loading="busy" @click="submit(true)">{{ __('Create and add another') }}</Btn>
        <Btn type="submit" variant="primary" :disabled="!form.title.trim()" :loading="busy">{{ __('Create task') }}</Btn>
      </div>
    </form>
  </Dialog>
</template>

