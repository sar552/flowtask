<script setup lang="ts">
import { reactive, watch } from 'vue'
import Dialog from '@/components/ui/Dialog.vue'
import Btn from '@/components/ui/Btn.vue'
import AssigneePicker from './AssigneePicker.vue'
import PriorityPicker from './PriorityPicker.vue'
import DuePicker from './DuePicker.vue'
import ProjectPicker from './ProjectPicker.vue'
import { __ } from '@/lib/i18n'
import { useSession } from '@/stores/session'
import { useTasks } from '@/stores/tasks'
import type { Priority } from '@/lib/types'

defineOptions({ name: 'AcceptForm' })

/** Accepting a request with the owner, priority, deadline and project set in one step. */
const props = defineProps<{ name: string; open: boolean; busy?: boolean }>()
const emit = defineEmits<{ close: []; accept: [values: Record<string, string>] }>()
const store = useTasks()
const session = useSession()
const form = reactive<{ assigned_to: string | null; priority: Priority | null; due_date: string | null; project: string | null }>({ assigned_to: null, priority: null, due_date: null, project: null })

watch(
  () => props.open,
  (open) => {
    if (!open) return
    const t = store.byName[props.name]
    form.assigned_to = t?.assigned_to || session.user.name
    form.priority = t?.priority && t.priority !== 'No Priority' ? t.priority : null
    form.due_date = t?.due_date || null
    form.project = t?.project || null
  },
  { immediate: true },
)

function submit() {
  if (props.busy) return
  const values: Record<string, string> = { assigned_to: form.assigned_to || session.user.name }
  if (form.priority) values.priority = form.priority
  if (form.due_date) values.due_date = form.due_date
  if (form.project) values.project = form.project
  emit('accept', values)
}
</script>

<template>
  <Dialog :open="open" width="400px" :label="__('Accept {0}', name)" @close="emit('close')">
    <form class="flex flex-col gap-4 p-4" @submit.prevent="submit">
      <div>
        <h2 class="text-section font-semibold">{{ __('Accept {0}', name) }}</h2>
        <p class="mt-0.5 truncate text-13 text-muted">{{ store.byName[name]?.title }}</p>
      </div>
      <dl class="grid grid-cols-[7rem_1fr] items-center gap-x-3 gap-y-2 text-13">
        <dt class="text-muted">{{ __('Assignee') }}</dt>
        <dd><AssigneePicker :user="form.assigned_to" show-label :task="name" @change="(u) => (form.assigned_to = u)" /></dd>
        <dt class="text-muted">{{ __('Priority') }}</dt>
        <dd><PriorityPicker :priority="form.priority" show-label @change="(p) => (form.priority = p)" /></dd>
        <dt class="text-muted">{{ __('Due Date') }}</dt>
        <dd><DuePicker :date="form.due_date" show-empty @change="(d) => (form.due_date = d)" /></dd>
        <dt class="text-muted">{{ __('Project') }}</dt>
        <dd><ProjectPicker :project="form.project" show-empty @change="(p) => (form.project = p)" /></dd>
      </dl>
      <div class="flex justify-end gap-2">
        <Btn variant="ghost" @click="emit('close')">{{ __('Cancel') }}</Btn>
        <Btn type="submit" variant="primary" data-test="accept-submit" :loading="busy">{{ __('Accept') }}</Btn>
      </div>
    </form>
  </Dialog>
</template>
