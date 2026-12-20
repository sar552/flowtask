<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'

const props = withDefaults(defineProps<{ open: boolean; width?: string; label?: string; top?: boolean }>(), { width: '560px' })
const emit = defineEmits<{ close: [] }>()
const panel = ref<HTMLElement | null>(null)
let lastFocus: HTMLElement | null = null

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    // an open menu inside the dialog closes first; the image viewer sits above everything
    if (document.querySelector('[data-popover],[data-viewer]')) return
    e.stopPropagation()
    emit('close')
  } else if (e.key === 'Tab' && panel.value) {
    const items = panel.value.querySelectorAll<HTMLElement>('button:not([disabled]),input,textarea,select,[tabindex]:not([tabindex="-1"])')
    if (!items.length) return
    const first = items[0]
    const last = items[items.length - 1]
    if (e.shiftKey && document.activeElement === first) (e.preventDefault(), last.focus())
    else if (!e.shiftKey && document.activeElement === last) (e.preventDefault(), first.focus())
  }
}
watch(
  () => props.open,
  (v) => {
    if (v) {
      lastFocus = document.activeElement as HTMLElement
      window.addEventListener('keydown', onKey, true)
      nextTick(() => panel.value?.querySelector<HTMLElement>('[autofocus],input,textarea')?.focus())
    } else {
      window.removeEventListener('keydown', onKey, true)
      lastFocus?.focus?.()
    }
  },
  { immediate: true },
)
onBeforeUnmount(() => window.removeEventListener('keydown', onKey, true))
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="open" class="fixed inset-0 z-40 flex justify-center bg-[var(--overlay)] sm:px-4" :class="top ? 'items-start sm:pt-[12vh]' : 'items-end sm:items-center'" @pointerdown.self="emit('close')">
        <div
          ref="panel"
          role="dialog"
          aria-modal="true"
          :aria-label="label"
          class="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-xl bg-canvas shadow-[var(--pop-shadow)] sm:rounded-lg"
          :style="{ maxWidth: width }"
        >
          <slot />
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
