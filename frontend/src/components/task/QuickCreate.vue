<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { CheckCircle2, Lock, Paperclip } from '@lucide/vue'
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
import PendingFiles from './PendingFiles.vue'
import VoiceRecorder from './VoiceRecorder.vue'
import { useUI } from '@/stores/ui'
import { useSession } from '@/stores/session'
import { useTasks } from '@/stores/tasks'
import { useOpenTask } from '@/lib/nav'
import { modKey } from '@/lib/shortcuts'
import { acceptList, useCreateWithFiles, useUploads } from '@/lib/useUploads'
import { __ } from '@/lib/i18n'
import { formatDay } from '@/lib/dates'
import type { Priority, Status } from '@/lib/types'

const ui = useUI()
const session = useSession()
const store = useTasks()
const openTask = useOpenTask()
const busy = ref(false)
const more = ref(false)
const over = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)
const recording = ref(false)
const uploads = useUploads()
const { items, remove, pick, onPaste, onDrop, retry } = uploads
const creation = useCreateWithFiles(uploads)
let keepOpenAfter = false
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

/** Closed without creating: the typed task waits for the next open (a click outside or Escape
 *  must not lose it). Context from the opener (a column, a project, a date) still applies. */
const restored = ref(false)
const hasDraft = () => !creation.created.value && !!(form.title.trim() || form.description.trim() || items.value.length)
function blank(d: Record<string, any>) {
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
  creation.reset()
  restored.value = false
}
watch(open, (v) => {
  if (!v) return
  const d = ui.quickCreate.defaults as Record<string, any>
  if (!hasDraft()) return blank(d)
  for (const k of ['status', 'priority', 'assigned_to', 'due_date', 'project', 'task_type'] as const) if (k in d) (form as any)[k] = d[k]
  if ('visibility' in d) form.personal = d.visibility === 'Private'
  restored.value = true
})
function clearDraft() {
  blank(ui.quickCreate.defaults as Record<string, any>) // also drops the files waiting to attach
}

function close() {
  ui.quickCreate.open = false
}

function finish(name: string) {
  creation.reset()
  ui.toast(__('{0} created', name), 'success', { label: __('Open task'), run: () => openTask(name) })
  if (keepOpenAfter) {
    form.title = ''
    form.description = ''
  } else close()
}

async function submit(keepOpen = false) {
  if (!form.title.trim() || busy.value || recording.value || creation.created.value) return
  busy.value = true
  keepOpenAfter = keepOpen
  try {
    // a task is born open; "Done" means: create it and complete it straight away (work already finished)
    const done = form.status === 'Done'
    const values: Record<string, any> = {
      title: form.title.trim(),
      description: form.description || undefined,
      status: done ? 'To Do' : form.status,
      priority: form.priority,
      assigned_to: form.personal ? session.user.name : form.assigned_to,
      due_date: form.due_date,
      project: form.project,
      task_type: form.personal ? 'Personal Task' : form.task_type,
      visibility: form.personal ? 'Private' : 'Standard',
    }
    // screenshots and files go to the task as soon as it exists; a failed one stays with Retry
    const res = await creation.submit(async () => {
      const task = await store.create(values)
      if (done) await store.action(task.name, 'complete').catch((e) => ui.error(e))
      return task
    })
    if (!res.failed) finish(res.name)
  } catch (e) {
    ui.error(e)
  } finally {
    busy.value = false
  }
}

async function retryFile(item: (typeof items.value)[number]) {
  await retry(item)
  if (creation.created.value && !uploads.failed.value.length && !uploads.rejected.value.length && !uploads.busy.value) finish(creation.created.value)
}
</script>

<template>
  <Dialog :open="open" width="640px" top :label="session.doesWork ? __('New task') : __('New request')" @close="close">
    <RequestForm v-if="!session.doesWork" in-dialog @done="close" @cancel="close" />
    <form
      v-else
      class="flex flex-col"
      :class="over && 'ring-2 ring-inset ring-accent'"
      @submit.prevent="submit(false)"
      @keydown.meta.enter.prevent="submit(false)"
      @keydown.ctrl.enter.prevent="submit(false)"
      @paste="!creation.created.value && onPaste($event)"
      @dragover.prevent="over = true"
      @dragleave.self="over = false"
      @drop.prevent="((over = false), !creation.created.value && onDrop($event))"
    >
      <div v-if="creation.created.value" class="flex flex-col gap-3 px-4 py-4" role="status">
        <p class="flex items-center gap-2 text-body font-medium"><CheckCircle2 class="size-4 text-success" />{{ __('{0} created', creation.created.value) }}</p>
        <p class="text-13 text-muted">{{ __('Some files were not attached. Retry them, or open the task and attach them later.') }}</p>
        <PendingFiles :items="items" @remove="remove" @retry="retryFile" />
        <div class="flex justify-end gap-2">
          <Btn variant="ghost" :disabled="uploads.busy.value" @click="finish(creation.created.value)">{{ __('Close') }}</Btn>
          <Btn variant="primary" :disabled="uploads.busy.value" @click="(openTask(creation.created.value), finish(creation.created.value))">{{ __('Open task') }}</Btn>
        </div>
      </div>
      <template v-else>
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
      <PendingFiles :items="items" class="px-4 pt-2" @remove="remove" @retry="retryFile" />
      <div class="flex flex-wrap items-center gap-1.5 px-3 pt-2 pb-3">
        <StatusPicker :status="form.status" all :exclude="['Cancelled']" @change="(s) => (form.status = s)">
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
          <Btn size="sm">{{ form.due_date ? formatDay(form.due_date) : __('Due date') }}</Btn>
        </DuePicker>
        <ProjectPicker v-if="!form.personal" :project="form.project" @change="(p) => (form.project = p)">
          <template #default="{ current }">
            <Btn size="sm">{{ current?.project_name || __('Project') }}</Btn>
          </template>
        </ProjectPicker>
        <TypePicker v-if="!form.personal" :type="form.task_type" @change="(v) => (form.task_type = v)">
          <Btn size="sm"><TypeIcon :type="form.task_type" />{{ __(form.task_type) }}</Btn>
        </TypePicker>
        <Btn size="sm" :title="__('Attach files or paste a screenshot')" @click="fileInput?.click()"><Paperclip class="size-3.5" />{{ __('Attach') }}</Btn>
        <input ref="fileInput" type="file" multiple :accept="acceptList()" class="hidden" @change="pick" />
        <VoiceRecorder look="button" v-model:recording="recording" @recorded="(f) => uploads.add([f])" />
      </div>
      <div class="flex items-center gap-2 border-t border-line px-4 py-2.5">
        <span class="hidden text-meta text-faint sm:inline">{{ modKey }}+Enter</span>
        <button v-if="restored" type="button" class="text-meta text-muted underline-offset-2 hover:text-ink hover:underline" @click="clearDraft">{{ __('Clear draft') }}</button>
        <Btn class="ml-auto" variant="ghost" @click="close">{{ __('Cancel') }}</Btn>
        <Btn variant="secondary" :disabled="!form.title.trim() || recording" :loading="busy" @click="submit(true)">{{ __('Create and add another') }}</Btn>
        <Btn type="submit" variant="primary" :disabled="!form.title.trim() || recording" :loading="busy">{{ __('Create task') }}</Btn>
      </div>
      </template>
    </form>
  </Dialog>
</template>

