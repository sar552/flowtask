<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { Lock, Paperclip } from '@lucide/vue'
import Btn from '@/components/ui/Btn.vue'
import Avatar from '@/components/ui/Avatar.vue'
import PendingFiles from './PendingFiles.vue'
import VoiceRecorder from './VoiceRecorder.vue'
import { call } from '@/lib/api'
import { __ } from '@/lib/i18n'
import { modKey } from '@/lib/shortcuts'
import { acceptList, useUploads } from '@/lib/useUploads'
import { useUI } from '@/stores/ui'
import { useTasks } from '@/stores/tasks'
import { useSession } from '@/stores/session'
import type { UserCard } from '@/lib/types'

const props = defineProps<{ task: string; canInternal: boolean; placeholder?: string; initialInternal?: boolean }>()
const emit = defineEmits<{ posted: [] }>()
const ui = useUI()
const store = useTasks()
const session = useSession()
const text = ref('')
const internal = ref(!!props.initialInternal && props.canInternal)
const uploads = useUploads()
const recording = ref(false)
const busy = ref(false)
const over = ref(false)
const area = ref<HTMLTextAreaElement | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)
const mention = ref<{ start: number; q: string } | null>(null)
const people = ref<UserCard[]>([])
const mentionIndex = ref(0)
let timer: number | undefined

// One draft per person, task and kind: an internal note is never offered as a public comment,
// and someone else signing in on this browser does not see it.
type Mode = 'comment' | 'note'
const keyFor = (mode: Mode, task = props.task) => `flowtask:draft:${session.user.name}:${task}:${mode}`
const mode = (): Mode => (internal.value ? 'note' : 'comment')
function readDraft(m: Mode, task = props.task) {
  try {
    return localStorage.getItem(keyFor(m, task)) || ''
  } catch {
    return ''
  }
}
function writeDraft(m: Mode, value: string, task = props.task) {
  try {
    value ? localStorage.setItem(keyFor(m, task), value) : localStorage.removeItem(keyFor(m, task))
  } catch {
    /* storage may be blocked */
  }
}
function saveDraft() {
  writeDraft(mode(), text.value)
}
text.value = readDraft(mode())

watch(
  () => props.task,
  (task, old) => {
    if (old) writeDraft(mode(), text.value, old)
    text.value = readDraft(mode(), task)
    nextTick(autosize)
  },
)

/** Public → internal takes the typed text along (it only becomes more private); internal → public never does. */
function toggleInternal() {
  if (!props.canInternal) return
  const typed = text.value
  writeDraft(mode(), typed)
  const toNote = !internal.value
  internal.value = toNote
  if (toNote && typed && !readDraft('note')) {
    writeDraft('comment', '')
    writeDraft('note', typed)
  }
  text.value = readDraft(mode())
  mention.value = null
  nextTick(autosize)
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
  uploads.onPaste(e)
}

async function submit() {
  const files = uploads.queued.value
  if (busy.value || recording.value || (!text.value.trim() && !files.length)) return
  busy.value = true
  const sentMode = mode()
  const asNote = internal.value
  try {
    // a comment of only files keeps no text: readers see "Attached N files" in their own language
    const res = await call<{ name: string }>('comments.add_comment', { task: props.task, content: text.value.trim(), internal: asNote ? 1 : 0, files: files.length })
    text.value = ''
    writeDraft(sentMode, '')
    nextTick(autosize)
    // the comment is saved; a file that fails stays below with Retry for this same comment
    await uploads.send({ doctype: asNote ? 'FlowTask Internal Note' : 'FlowTask Comment', docname: res.name })
    emit('posted')
  } catch (e) {
    ui.error(e)
  } finally {
    busy.value = false
  }
}
async function retry(item: (typeof uploads.items.value)[number]) {
  if (await uploads.retry(item)) emit('posted')
}
function onDrop(e: DragEvent) {
  over.value = false
  uploads.onDrop(e)
}
defineExpose({ focus: () => area.value?.focus() })
</script>

<template>
  <div
    class="relative rounded-lg border bg-canvas transition-colors"
    :class="[internal ? 'border-warning/50 bg-warning/5' : 'border-line focus-within:border-line-strong', over && 'ring-2 ring-accent']"
    @dragover.prevent="over = true"
    @dragleave.self="over = false"
    @drop.prevent="onDrop"
  >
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
    <PendingFiles :items="uploads.items.value" class="px-3 pt-1" @remove="uploads.remove" @retry="retry" />
    <div class="flex items-center gap-1 px-2 pt-1 pb-2">
      <button type="button" class="inline-flex size-7 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-ink" :aria-label="__('Attach files')" :title="__('Attach files')" @click="fileInput?.click()"><Paperclip class="size-3.5" /></button>
      <input ref="fileInput" type="file" multiple :accept="acceptList()" class="hidden" @change="uploads.pick" />
      <VoiceRecorder look="icon" v-model:recording="recording" @recorded="(f) => uploads.add([f])" />
      <button
        v-if="canInternal"
        type="button"
        class="inline-flex h-7 items-center gap-1 rounded-md px-2 text-meta"
        :class="internal ? 'bg-warning/15 font-medium text-warning' : 'text-muted hover:bg-hover'"
        :aria-pressed="internal"
        @click="toggleInternal"
      >
        <Lock class="size-3" />{{ __('Internal') }}
      </button>
      <span class="ml-auto hidden text-meta text-faint sm:inline">{{ modKey }}+Enter</span>
      <Btn variant="primary" size="sm" data-test="send" :loading="busy" :disabled="recording || (!text.trim() && !uploads.queued.value.length)" @click="submit">{{ internal ? __('Add note') : __('Comment') }}</Btn>
    </div>
  </div>
</template>
