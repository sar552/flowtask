<script setup lang="ts">
import { X } from '@lucide/vue'
import { useUI } from '@/stores/ui'
import { __ } from '@/lib/i18n'
const ui = useUI()
</script>

<template>
  <div class="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-4 sm:bottom-5 sm:items-end sm:pr-5" aria-live="polite">
    <TransitionGroup name="pop">
      <div
        v-for="t in ui.toasts"
        :key="t.id"
        class="pointer-events-auto flex max-w-sm items-start gap-3 rounded-lg bg-ink px-3.5 py-2.5 text-13 text-canvas shadow-[var(--pop-shadow)]"
        :role="t.kind === 'error' ? 'alert' : 'status'"
      >
        <span v-if="t.kind === 'error'" class="mt-1 size-2 shrink-0 rounded-full bg-danger" aria-hidden="true" />
        <span v-else-if="t.kind === 'success'" class="mt-1 size-2 shrink-0 rounded-full bg-success" aria-hidden="true" />
        <span class="min-w-0 flex-1 whitespace-pre-line">{{ t.text }}</span>
        <button v-if="t.action" type="button" class="shrink-0 font-semibold text-accent-hover hover:underline" @click="(t.action.run(), ui.dismiss(t.id))">{{ t.action.label }}</button>
        <button type="button" class="shrink-0 opacity-60 hover:opacity-100" :aria-label="__('Close')" @click="ui.dismiss(t.id)"><X class="size-3.5" /></button>
      </div>
    </TransitionGroup>
  </div>
</template>
