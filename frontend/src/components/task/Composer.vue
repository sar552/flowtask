<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { Lock, Paperclip, X } from '@lucide/vue'
import Btn from '@/components/ui/Btn.vue'
import Avatar from '@/components/ui/Avatar.vue'
import { call, upload } from '@/lib/api'
import { __ } from '@/lib/i18n'
import { modKey } from '@/lib/shortcuts'
import { useUI } from '@/stores/ui'
import { useTasks } from '@/stores/tasks'
import type { UserCard } from '@/lib/types'

const props = defineProps<{ task: string; canInternal: boolean; placeholder?: string; initialInternal?: boolean }>()
const emit = defineEmits<{ posted: [] }>()
const ui = useUI()
const store = useTasks()
const text = ref('')
const internal = ref(!!props.initialInternal)
const files = ref<File[]>([])
const busy = ref(false)
const area = ref<HTMLTextAreaElement | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)
const mention = ref<{ start: number; q: string } | null>(null)
const people = ref<UserCard[]>([])
const mentionIndex = ref(0)
let timer: number | undefined

const draftKey = computed(() => `flowtask:draft:${props.task}:${internal.value ? 'note' : 'comment'}`)
try {
  text.value = localStorage.getItem(draftKey.value) || ''
} catch {
  /* ignore */
}
function saveDraft() {
  try {
    text.value ? localStorage.setItem(draftKey.value, text.value) : localStorage.removeItem(draftKey.value)
  } catch {
    /* ignore */
  }
}

function autosize() {
  const el = area.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = Math.min(el.scrollHeight, 240) + 'px'
}

function onInput() {
  autosize()
  saveDraft()
  const el = area.value!
  const before = el.value.slice(0, el.selectionStart)
  const m = /(^|\s)@([^\s@]{0,30})$/.exec(before)
  if (m) {
    mention.value = { start: el.selectionStart - m[2].length - 1, q: m[2] }
    window.clearTimeout(timer)
    timer = window.setTimeout(async () => {
      people.value = await call<UserCard[]>('workspace.people', { q: m[2], purpose: internal.value ? 'note' : 'mention', task: props.task, limit: 6 }).catch(() => [])
      mentionIndex.value = 0
    }, 150)
  } else mention.value = null
}

function insertMention(u: UserCard) {
  const el = area.value!
  const m = mention.value!
  const token = `@[${u.full_name}](${u.name}) `
  text.value = text.value.slice(0, m.start) + token + text.value.slice(el.selectionStart)
  mention.value = null
  store.addUsers({ [u.name]: u })
  nextTick(() => {
    const pos = m.start + token.length
    el.focus()
    el.setSelectionRange(pos, pos)
    autosize()
  })
}

function onKey(e: KeyboardEvent) {
  if (mention.value && people.value.length) {
    if (e.key === 'ArrowDown') return (e.preventDefault(), (mentionIndex.value = (mentionIndex.value + 1) % people.value.length))
    if (e.key === 'ArrowUp') return (e.preventDefault(), (mentionIndex.value = (mentionIndex.value - 1 + people.value.length) % people.value.length))
    if (e.key === 'Enter' || e.key === 'Tab') return (e.preventDefault(), insertMention(people.value[mentionIndex.value]))
    if (e.key === 'Escape') return (e.stopPropagation(), (mention.value = null))
  }
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
    e.preventDefault()
    submit()
  }
}

function onPaste(e: ClipboardEvent) {
  const items = Array.from(e.clipboardData?.files || [])
  if (items.length) {
    e.preventDefault()
    files.value.push(...items.map((f, i) => (f.name ? f : new File([f], `screenshot-${Date.now()}-${i}.png`, { type: f.type }))))
  }
}

async function submit() {
  if (busy.value || (!text.value.trim() && !files.value.length)) return
  busy.value = true
  try {
    const content = text.value.trim() || (files.value.length ? __('Attached {0} files', files.value.length) : '')
    const res = await call<{ name: string }>('comments.add_comment', { task: props.task, content, internal: internal.value ? 1 : 0 })
    for (const f of files.value) {
      await upload(f, { doctype: internal.value ? 'FlowTask Internal Note' : 'FlowTask Comment', docname: res.name }).catch((e) => ui.error(e))
    }
    text.value = ''
    files.value = []
    saveDraft()
    nextTick(autosize)
    emit('posted')
  } catch (e) {
    ui.error(e)
  } finally {
    busy.value = false
  }
}
defineExpose({ focus: () => area.value?.focus() })
</script>

<template>
  <div class="relative rounded-lg border bg-canvas transition-colors" :class="internal ? 'border-warning/50 bg-warning/5' : 'border-line focus-within:border-line-strong'">
    <div v-if="mention && people.length" class="absolute bottom-full left-2 z-10 mb-1 w-64 overflow-hidden rounded-lg bg-canvas p-1 shadow-[var(--pop-shadow)]" role="listbox">
      <button v-for="(u, i) in people" :key="u.name" type="button" class="flex h-8 w-full items-center gap-2 rounded-md px-2 text-13" :class="i === mentionIndex && 'bg-hover'" @mousedown.prevent="insertMention(u)">
        <Avatar :user="u" :size="18" /><span class="truncate">{{ u.full_name }}</span>
      </button>
    </div>
    <textarea
      ref="area"
      v-model="text"
      rows="2"
      :placeholder="internal ? __('Internal note — only developers see it') : placeholder || __('Write a comment… Use @ to mention')"
      class="block max-h-60 w-full resize-none bg-transparent px-3 pt-2.5 text-body outline-none placeholder:text-faint"
      :aria-label="internal ? __('Internal note') : __('Comment')"
      @input="onInput"
      @keydown="onKey"
      @paste="onPaste"
    />
    <div v-if="files.length" class="flex flex-wrap gap-1 px-3 pt-1">
      <span v-for="(f, i) in files" :key="i" class="inline-flex max-w-48 items-center gap-1 rounded bg-surface px-1.5 py-0.5 text-meta">
        <span class="truncate">{{ f.name }}</span>
        <button type="button" class="text-faint hover:text-ink" :aria-label="__('Remove')" @click="files.splice(i, 1)"><X class="size-3" /></button>
      </span>
    </div>
    <div class="flex items-center gap-1 px-2 pt-1 pb-2">
      <button type="button" class="inline-flex size-7 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-ink" :aria-label="__('Attach files')" :title="__('Attach files')" @click="fileInput?.click()"><Paperclip class="size-3.5" /></button>
      <input ref="fileInput" type="file" multiple class="hidden" @change="files.push(...Array.from(($event.target as HTMLInputElement).files || []))" />
      <button
        v-if="canInternal"
        type="button"
        class="inline-flex h-7 items-center gap-1 rounded-md px-2 text-meta"
        :class="internal ? 'bg-warning/15 font-medium text-warning' : 'text-muted hover:bg-hover'"
        :aria-pressed="internal"
        @click="internal = !internal"
      >
        <Lock class="size-3" />{{ __('Internal') }}
      </button>
      <span class="ml-auto hidden text-meta text-faint sm:inline">{{ modKey }}+Enter</span>
      <Btn variant="primary" size="sm" :loading="busy" :disabled="!text.trim() && !files.length" @click="submit">{{ internal ? __('Add note') : __('Comment') }}</Btn>
    </div>
  </div>
</template>
