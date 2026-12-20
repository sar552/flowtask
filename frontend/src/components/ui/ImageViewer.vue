<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { ChevronLeft, ChevronRight, Download, ImageOff, Minus, Plus, X } from '@lucide/vue'
import { __ } from '@/lib/i18n'
import { useUI } from '@/stores/ui'

/**
 * Full-screen picture viewer: zoom (buttons, + and -, wheel, double-click, two-finger pinch),
 * pan while zoomed, previous/next (arrows, buttons, swipe), download of the original, Esc to close.
 */
const ui = useUI()
const MIN = 1
const MAX = 8
const STEP = 1.5
const scale = ref(1)
const x = ref(0)
const y = ref(0)
const dragging = ref(false)
const broken = ref(false)
const stage = ref<HTMLElement | null>(null)
const closeBtn = ref<HTMLButtonElement | null>(null)
let lastFocus: HTMLElement | null = null

const open = computed(() => !!ui.viewer)
const images = computed(() => ui.viewer?.images || [])
const index = computed(() => ui.viewer?.index ?? 0)
const current = computed(() => images.value[index.value])
const round = (n: number) => Math.round(n * 1000) / 1000
const transform = computed(() => `translate(${round(x.value)}px, ${round(y.value)}px) scale(${round(scale.value)})`)

function reset() {
  scale.value = 1
  x.value = 0
  y.value = 0
  broken.value = false
}

/** Zooms to `next`, keeping the point (px, py) — relative to the stage centre — where it is. */
function zoomTo(next: number, px = 0, py = 0) {
  const s = Math.min(MAX, Math.max(MIN, next))
  if (s === MIN) return reset()
  const k = s / scale.value
  x.value = px - (px - x.value) * k
  y.value = py - (py - y.value) * k
  scale.value = s
}
function centreOffset(clientX: number, clientY: number) {
  const r = stage.value?.getBoundingClientRect()
  if (!r || !r.width) return { px: 0, py: 0 }
  return { px: clientX - (r.left + r.width / 2), py: clientY - (r.top + r.height / 2) }
}

function go(step: number) {
  const v = ui.viewer
  if (!v) return
  const i = v.index + step
  if (i >= 0 && i < v.images.length) v.index = i
}
function close() {
  ui.viewer = null
}

function onKey(e: KeyboardEvent) {
  if (!open.value) return
  const handled: Record<string, () => void> = {
    Escape: close,
    ArrowLeft: () => go(-1),
    ArrowRight: () => go(1),
    '+': () => zoomTo(scale.value * STEP),
    '=': () => zoomTo(scale.value * STEP),
    '-': () => zoomTo(scale.value / STEP),
    '0': reset,
  }
  if (e.key === 'Tab') return trapFocus(e)
  const run = handled[e.key]
  if (!run) return
  e.preventDefault()
  // the viewer sits above the drawer and dialogs: they must not react to the same key
  e.stopImmediatePropagation()
  run()
}
function trapFocus(e: KeyboardEvent) {
  const root = stage.value?.closest('[data-viewer]')
  const items = root ? [...root.querySelectorAll<HTMLElement>('button:not([disabled]),a[href]')] : []
  if (!items.length) return
  const first = items[0]
  const last = items[items.length - 1]
  if (e.shiftKey && document.activeElement === first) (e.preventDefault(), last.focus())
  else if (!e.shiftKey && document.activeElement === last) (e.preventDefault(), first.focus())
}

// pointers: one finger pans a zoomed picture or swipes to the next one, two fingers pinch
const pointers = new Map<number, { x: number; y: number }>()
let pinch: { dist: number; scale: number; px: number; py: number } | null = null
let pan: { x: number; y: number; ox: number; oy: number; moved: boolean } | null = null

function distance() {
  const [a, b] = [...pointers.values()]
  return Math.hypot(a.x - b.x, a.y - b.y) || 1
}
function onPointerDown(e: PointerEvent) {
  if (e.button > 0) return
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  ;(e.target as Element).setPointerCapture?.(e.pointerId)
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()]
    const { px, py } = centreOffset((a.x + b.x) / 2, (a.y + b.y) / 2)
    pinch = { dist: distance(), scale: scale.value, px, py }
    pan = null
  } else if (pointers.size === 1) {
    pan = { x: e.clientX, y: e.clientY, ox: x.value, oy: y.value, moved: false }
  }
  dragging.value = true
}
function onPointerMove(e: PointerEvent) {
  if (!pointers.has(e.pointerId)) return
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (pinch && pointers.size >= 2) {
    zoomTo(pinch.scale * (distance() / pinch.dist), pinch.px, pinch.py)
  } else if (pan) {
    const dx = e.clientX - pan.x
    const dy = e.clientY - pan.y
    if (Math.abs(dx) + Math.abs(dy) > 4) pan.moved = true
    if (scale.value > 1) {
      x.value = pan.ox + dx
      y.value = pan.oy + dy
    }
  }
}
function onPointerUp(e: PointerEvent) {
  if (!pointers.has(e.pointerId)) return
  pointers.delete(e.pointerId)
  if (pan && scale.value === 1 && pointers.size === 0) {
    const dx = e.clientX - pan.x
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(e.clientY - pan.y)) go(dx < 0 ? 1 : -1)
  }
  if (pointers.size < 2) pinch = null
  if (pointers.size === 0) {
    pan = null
    dragging.value = false
  }
}
function onWheel(e: WheelEvent) {
  const { px, py } = centreOffset(e.clientX, e.clientY)
  zoomTo(scale.value * Math.exp(-e.deltaY * 0.0015), px, py)
}
function onDoubleClick(e: MouseEvent) {
  const { px, py } = centreOffset(e.clientX, e.clientY)
  scale.value > 1 ? reset() : zoomTo(2.5, px, py)
}

watch(index, reset)
watch(open, (v) => {
  if (v) {
    lastFocus = document.activeElement as HTMLElement
    reset()
    window.addEventListener('keydown', onKey, true)
    nextTick(() => closeBtn.value?.focus())
  } else {
    window.removeEventListener('keydown', onKey, true)
    pointers.clear()
    lastFocus?.focus?.()
  }
}, { immediate: true })
onBeforeUnmount(() => window.removeEventListener('keydown', onKey, true))
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="open && current" data-viewer role="dialog" aria-modal="true" :aria-label="__('Picture viewer')" class="fixed inset-0 z-[80] flex flex-col bg-black/92 text-white">
        <header class="flex h-14 shrink-0 items-center gap-1 px-2 pt-[env(safe-area-inset-top)] sm:px-4">
          <div class="min-w-0 flex-1 px-1">
            <p class="truncate text-13 font-medium" :title="current.name">{{ current.name }}</p>
            <p v-if="images.length > 1" class="text-meta text-white/60 tabular">{{ index + 1 }} / {{ images.length }}</p>
          </div>
          <button type="button" data-test="zoom-out" class="viewer-btn" :disabled="scale <= 1" :aria-label="__('Zoom out')" :title="__('Zoom out') + ' (−)'" @click="zoomTo(scale / 1.5)"><Minus class="size-4" /></button>
          <button type="button" class="viewer-btn hidden w-14 text-meta tabular sm:inline-flex" :aria-label="__('Actual size')" :title="__('Actual size') + ' (0)'" @click="reset">{{ Math.round(scale * 100) }}%</button>
          <button type="button" data-test="zoom-in" class="viewer-btn" :disabled="scale >= 8" :aria-label="__('Zoom in')" :title="__('Zoom in') + ' (+)'" @click="zoomTo(scale * 1.5)"><Plus class="size-4" /></button>
          <a :href="current.url" :download="current.name" class="viewer-btn" :aria-label="__('Download {0}', current.name)" :title="__('Download original')"><Download class="size-4" /></a>
          <button ref="closeBtn" type="button" class="viewer-btn" :aria-label="__('Close') + ' (Esc)'" :title="__('Close') + ' (Esc)'" @click="close"><X class="size-5" /></button>
        </header>
        <div
          ref="stage"
          data-test="stage"
          class="relative flex min-h-0 flex-1 touch-none items-center justify-center overflow-hidden select-none"
          :class="scale > 1 ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in'"
          @pointerdown="onPointerDown"
          @pointermove="onPointerMove"
          @pointerup="onPointerUp"
          @pointercancel="onPointerUp"
          @wheel.prevent="onWheel"
          @dblclick="onDoubleClick"
          @click.self="scale === 1 && !dragging && close()"
        >
          <img
            v-if="!broken"
            :key="current.url"
            :src="current.url"
            :alt="current.name"
            draggable="false"
            class="viewer-image max-h-full max-w-full object-contain will-change-transform motion-safe:transition-transform"
            :class="dragging ? 'duration-0' : 'duration-150'"
            :style="{ transform }"
            @error="broken = true"
          />
          <div v-else class="flex flex-col items-center gap-3 text-center text-white/80">
            <ImageOff class="size-8" />
            <p class="text-13">{{ __('This picture cannot be shown here.') }}</p>
            <a :href="current.url" :download="current.name" class="rounded-md bg-white/10 px-3 py-1.5 text-13 hover:bg-white/20">{{ __('Download original') }}</a>
          </div>
          <button v-if="images.length > 1" type="button" data-test="prev" class="viewer-nav left-2 sm:left-4" :disabled="index === 0" :aria-label="__('Previous picture')" @pointerdown.stop @click.stop="go(-1)"><ChevronLeft class="size-6" /></button>
          <button v-if="images.length > 1" type="button" data-test="next" class="viewer-nav right-2 sm:right-4" :disabled="index === images.length - 1" :aria-label="__('Next picture')" @pointerdown.stop @click.stop="go(1)"><ChevronRight class="size-6" /></button>
        </div>
        <div v-if="images.length > 1" class="flex shrink-0 justify-center gap-1.5 overflow-x-auto px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button
            v-for="(im, i) in images"
            :key="im.url"
            type="button"
            class="size-12 shrink-0 overflow-hidden rounded border-2 transition-opacity"
            :class="i === index ? 'border-white opacity-100' : 'border-transparent opacity-60 hover:opacity-100'"
            :aria-label="__('Picture {0} of {1}', i + 1, images.length)"
            :aria-current="i === index"
            @click="ui.viewer && (ui.viewer.index = i)"
          >
            <img :src="im.url" alt="" class="size-full object-cover" loading="lazy" draggable="false" />
          </button>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.viewer-btn {
  display: inline-flex;
  height: 2.5rem;
  min-width: 2.5rem;
  align-items: center;
  justify-content: center;
  border-radius: 0.375rem;
  color: rgb(255 255 255 / 0.85);
}
.viewer-btn:hover:not(:disabled) {
  background: rgb(255 255 255 / 0.12);
  color: #fff;
}
.viewer-btn:disabled {
  opacity: 0.35;
}
.viewer-btn:focus-visible,
.viewer-nav:focus-visible {
  outline: 2px solid #fff;
  outline-offset: 2px;
}
.viewer-nav {
  position: absolute;
  top: 50%;
  display: inline-flex;
  height: 2.75rem;
  width: 2.75rem;
  transform: translateY(-50%);
  align-items: center;
  justify-content: center;
  border-radius: 9999px;
  background: rgb(0 0 0 / 0.45);
  color: #fff;
}
.viewer-nav:hover:not(:disabled) {
  background: rgb(0 0 0 / 0.7);
}
.viewer-nav:disabled {
  opacity: 0.25;
}
</style>
