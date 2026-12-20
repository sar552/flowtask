<script setup lang="ts">
import { X } from '@lucide/vue'
import Dialog from '@/components/ui/Dialog.vue'
import Kbd from '@/components/ui/Kbd.vue'
import { __ } from '@/lib/i18n'
import { modKey } from '@/lib/shortcuts'
import { useUI } from '@/stores/ui'

const ui = useUI()
const groups = [
  { title: 'General', items: [[['C'], 'Create task'], [[modKey, 'K'], 'Command palette'], [['/'], 'Search'], [['?'], 'Show shortcuts'], [['Esc'], 'Close dialog or panel']] },
  { title: 'Task list', items: [[['J'], 'Next task'], [['K'], 'Previous task'], [['↵'], 'Open task'], [['X'], 'Select task'], [['Shift', 'X'], 'Select a range']] },
  { title: 'Forms', items: [[[modKey, '↵'], 'Submit']] },
  { title: 'Board', items: [[['Shift', '←', '→'], 'Move a board card'], [['Shift', '↑', '↓'], 'Reorder a board card']] },
  { title: 'Calendar', items: [[['Shift', '←', '→'], 'Move a task by a day'], [['Shift', '↑', '↓'], 'Move a task by a week']] },
] as const
</script>

<template>
  <Dialog :open="ui.help" width="460px" :label="__('Keyboard shortcuts')" @close="ui.help = false">
    <header class="flex h-12 items-center border-b border-line pr-2 pl-5">
      <h2 class="flex-1 text-body font-semibold">{{ __('Keyboard shortcuts') }}</h2>
      <button type="button" class="inline-flex size-8 items-center justify-center rounded-md text-muted hover:bg-hover" :aria-label="__('Close')" @click="ui.help = false"><X class="size-4" /></button>
    </header>
    <div class="flex flex-col gap-5 overflow-y-auto p-5">
      <section v-for="g in groups" :key="g.title">
        <h3 class="mb-2 text-meta font-medium text-faint">{{ __(g.title) }}</h3>
        <dl class="flex flex-col gap-1.5">
          <div v-for="[keys, label] in g.items" :key="label" class="flex items-center justify-between text-13">
            <dt class="text-ink">{{ __(label) }}</dt>
            <dd class="flex gap-1"><Kbd v-for="k in keys" :key="k">{{ k }}</Kbd></dd>
          </div>
        </dl>
      </section>
    </div>
  </Dialog>
</template>
