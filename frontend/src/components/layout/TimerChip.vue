<script setup lang="ts">
import { Square } from '@lucide/vue'
import { __ } from '@/lib/i18n'
import { clock } from '@/lib/dates'
import { useOpenTask } from '@/lib/nav'
import { useTimer } from '@/stores/timer'
import { useUI } from '@/stores/ui'

const timer = useTimer()
const ui = useUI()
const openTask = useOpenTask()

async function stop() {
  try {
    await timer.stop()
    ui.toast(__('Timer stopped'), 'success')
  } catch (e) {
    ui.error(e)
  }
}
</script>

<template>
  <div v-if="timer.entry" class="flex h-8 items-center rounded-md bg-accent-soft text-13 text-accent">
    <button type="button" class="flex h-full min-w-0 items-center gap-2 rounded-l-md pr-1 pl-2.5 hover:bg-accent-soft" :title="timer.entry.task_title" @click="openTask(timer.entry.task)">
      <span class="relative flex size-2"><span class="absolute inline-flex size-full animate-ping rounded-full bg-current opacity-50 motion-reduce:hidden" /><span class="relative inline-flex size-2 rounded-full bg-current" /></span>
      <span class="hidden max-w-36 truncate sm:inline">{{ timer.entry.task }}</span>
      <span class="font-medium tabular">{{ clock(timer.seconds) }}</span>
    </button>
    <button type="button" class="inline-flex h-full items-center rounded-r-md px-2 hover:bg-accent-soft" :disabled="timer.busy" :aria-label="__('Stop timer')" :title="__('Stop timer')" @click="stop"><Square class="size-3 fill-current" /></button>
  </div>
</template>
