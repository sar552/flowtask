<script setup lang="ts">
// two roots (trigger + teleported panel): pass class and other attributes to the trigger
defineOptions({ inheritAttrs: false })
import { nextTick, onBeforeUnmount, onMounted, onUpdated, ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{ placement?: 'bottom-start' | 'bottom-end' | 'top-start'; width?: number; disabled?: boolean; popup?: 'true' | 'menu' | 'listbox' | 'dialog' }>(),
  { placement: 'bottom-start', width: 240, popup: 'true' },
)
const emit = defineEmits<{ open: []; close: [] }>()
const open = ref(false)
const trigger = ref<HTMLElement | null>(null)
const panel = ref<HTMLElement | null>(null)
const style = ref<Record<string, string>>({})

function place() {
  const el = trigger.value
  if (!el) return
  const r = el.getBoundingClientRect()
  const vw = window.innerWidth
  const vh = window.innerHeight
  const w = Math.min(props.width, vw - 16)
  let left = props.placement === 'bottom-end' ? r.right - w : r.left
  left = Math.max(8, Math.min(left, vw - w - 8))
  const h = panel.value?.offsetHeight || 280
  let top = props.placement === 'top-start' ? r.top - h - 6 : r.bottom + 6
  if (top + h > vh - 8 && r.top - h - 6 > 8) top = r.top - h - 6
  top = Math.max(8, top)
  style.value = { left: `${left}px`, top: `${top}px`, width: `${w}px` }
}

function show() {
  if (props.disabled) return
  open.value = true
  place()
  nextTick(place)
  emit('open')
}
function close() {
  if (!open.value) return
  open.value = false
  emit('close')
}
function toggle() {
  open.value ? close() : show()
}

function onDoc(e: PointerEvent) {
  const t = e.target as Node
  if (panel.value?.contains(t) || trigger.value?.contains(t)) return
  close()
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape' && open.value) {
    e.stopPropagation()
    close()
    trigger.value?.querySelector<HTMLElement>('button,[tabindex]')?.focus()
  }
}
watch(open, (v) => {
  if (v) {
    document.addEventListener('pointerdown', onDoc, true)
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
  } else {
    document.removeEventListener('pointerdown', onDoc, true)
    window.removeEventListener('keydown', onKey, true)
    window.removeEventListener('resize', place)
    window.removeEventListener('scroll', place, true)
  }
})
onBeforeUnmount(() => {
  open.value = false
  document.removeEventListener('pointerdown', onDoc, true)
  window.removeEventListener('keydown', onKey, true)
  window.removeEventListener('resize', place)
  window.removeEventListener('scroll', place, true)
})
/** The trigger's button tells a screen reader that it opens a popup, and whether it is open. */
function mark() {
  const el = trigger.value?.querySelector<HTMLElement>('button,a,[tabindex]')
  if (!el) return
  el.setAttribute('aria-haspopup', props.popup)
  el.setAttribute('aria-expanded', String(open.value))
}
onMounted(mark)
onUpdated(mark)
watch(open, () => nextTick(mark))
defineExpose({ show, close, toggle, open })
</script>

<template>
  <span ref="trigger" v-bind="$attrs" class="inline-flex min-w-0" @click.stop="toggle">
    <slot name="trigger" :open="open" />
  </span>
  <Teleport to="body">
    <Transition name="pop">
      <div
        v-if="open"
        ref="panel"
        data-popover
        class="fixed z-50 overflow-hidden rounded-lg bg-canvas text-ink shadow-[var(--pop-shadow)]"
        :style="style"
        @click.stop
      >
        <slot :close="close" />
      </div>
    </Transition>
  </Teleport>
</template>
