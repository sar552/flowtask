<script setup lang="ts">
import { ref } from 'vue'
import { X } from '@lucide/vue'
import StatusPicker from './StatusPicker.vue'
import PriorityPicker from './PriorityPicker.vue'
import AssigneePicker from './AssigneePicker.vue'
import DuePicker from './DuePicker.vue'
import ProjectPicker from './ProjectPicker.vue'
import Btn from '@/components/ui/Btn.vue'
import { useTasks } from '@/stores/tasks'
import { askCancelReason } from '@/lib/cancel'
import { useUI } from '@/stores/ui'
import { __, count } from '@/lib/i18n'

const selected = defineModel<string[]>('selected', { required: true })
const store = useTasks()
const ui = useUI()
const busy = ref(false)

async function apply(values: Record<string, any>) {
  let reason: string | null = null
  if (values.status === 'Cancelled') {
    // the requesters are told why; the server refuses a cancelled request without a reason
    reason = await askCancelReason(selected.value.map((n) => store.byName[n] || { requested_by: null }))
    if (reason === null) return
  }
  busy.value = true
  try {
    const res = await store.bulk([...selected.value], values, reason)
    if (res.updated.length) ui.toast(count(res.updated.length, '{0} task updated', '{0} tasks updated'), 'success')
    selected.value = []
  } catch {
    /* toast shown by the store */
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <Transition name="pop">
    <div v-if="selected.length" class="fixed inset-x-0 bottom-20 z-30 flex justify-center px-3 sm:bottom-6">
      <div class="flex items-center gap-1 rounded-lg bg-canvas px-2 py-1.5 shadow-[var(--pop-shadow)]" role="toolbar" :aria-label="__('Bulk actions')">
        <span class="px-2 text-13 font-medium tabular">{{ __('{0} selected', selected.length) }}</span>
        <span class="mx-1 h-5 w-px bg-line" />
        <StatusPicker bulk @change="(s) => apply({ status: s })">
          <Btn variant="ghost" size="sm" :disabled="busy">{{ __('Status') }}</Btn>
        </StatusPicker>
        <AssigneePicker bulk @change="(u) => apply({ assigned_to: u })">
          <Btn variant="ghost" size="sm" :disabled="busy">{{ __('Assignee') }}</Btn>
        </AssigneePicker>
        <PriorityPicker bulk @change="(p) => apply({ priority: p })">
          <Btn variant="ghost" size="sm" :disabled="busy">{{ __('Priority') }}</Btn>
        </PriorityPicker>
        <DuePicker bulk @change="(d) => apply({ due_date: d })">
          <Btn variant="ghost" size="sm" :disabled="busy">{{ __('Due date') }}</Btn>
        </DuePicker>
        <ProjectPicker bulk @change="(p) => apply({ project: p })">
          <Btn variant="ghost" size="sm" :disabled="busy">{{ __('Project') }}</Btn>
        </ProjectPicker>
        <button type="button" class="ml-1 inline-flex size-7 items-center justify-center rounded-md text-muted hover:bg-hover" :aria-label="__('Clear selection')" @click="selected = []"><X class="size-4" /></button>
      </div>
    </div>
  </Transition>
</template>
