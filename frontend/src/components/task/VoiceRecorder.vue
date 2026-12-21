<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { Mic, Square, X } from '@lucide/vue'
import Btn from '@/components/ui/Btn.vue'
import { clock } from '@/lib/dates'
import { __ } from '@/lib/i18n'
import { MAX_SECONDS, extensionFor, microphoneError, recordingFormat, voiceFileName } from '@/lib/voice'
import { useUI } from '@/stores/ui'

defineOptions({ name: 'VoiceRecorder' })

/**
 * Records a voice message with the microphone and hands it over as an audio file, which then goes
 * the same way as a pasted screenshot: into the list of files to attach, playable before sending.
 * look: icon (comment box), text (employee request), button (developer New task).
 */
withDefaults(defineProps<{ look?: 'icon' | 'text' | 'button' }>(), { look: 'text' })
const emit = defineEmits<{ recorded: [file: File]; 'update:recording': [on: boolean] }>()
const ui = useUI()
const state = ref<'idle' | 'starting' | 'recording'>('idle')
const seconds = ref(0)
let recorder: MediaRecorder | null = null
let stream: MediaStream | null = null
let chunks: Blob[] = []
let startedAt = 0
let ticker: number | undefined
let keep = false
let gone = false

function release() {
  window.clearInterval(ticker)
  ticker = undefined
  stream?.getTracks().forEach((t) => t.stop())
  stream = null
  recorder = null
  if (state.value === 'recording') emit('update:recording', false)
  state.value = 'idle'
  seconds.value = 0
}

async function start() {
  if (state.value !== 'idle') return
  if (!navigator.mediaDevices?.getUserMedia) {
    ui.toast(__('Voice recording works only on a secure (https) page.'), 'error', undefined, 7000)
    return
  }
  state.value = 'starting'
  let mic: MediaStream
  try {
    mic = await navigator.mediaDevices.getUserMedia({ audio: true })
  } catch (e) {
    state.value = 'idle'
    if (!gone) ui.toast(microphoneError(e), 'error', undefined, 7000)
    return
  }
  if (gone || state.value !== 'starting') {
    mic.getTracks().forEach((t) => t.stop()) // closed while the browser was asking for permission
    return
  }
  stream = mic
  const format = recordingFormat()
  try {
    recorder = new MediaRecorder(mic, format.mime ? { mimeType: format.mime } : undefined)
  } catch (e) {
    release()
    ui.toast(microphoneError(e), 'error', undefined, 7000)
    return
  }
  chunks = []
  keep = false
  recorder.ondataavailable = (e: BlobEvent) => {
    if (e.data?.size) chunks.push(e.data)
  }
  recorder.onstop = () => finish(format)
  recorder.start(1000)
  startedAt = Date.now()
  seconds.value = 0
  state.value = 'recording'
  emit('update:recording', true)
  ticker = window.setInterval(() => {
    seconds.value = Math.floor((Date.now() - startedAt) / 1000)
    if (seconds.value >= MAX_SECONDS) {
      ui.toast(__('The recording stopped at {0} minutes.', MAX_SECONDS / 60))
      stop()
    }
  }, 250)
}

function finish(format: { mime: string; ext: string }) {
  const type = recorder?.mimeType || format.mime || 'audio/webm'
  const blob = new Blob(chunks, { type })
  chunks = []
  const wanted = keep && !gone
  release()
  if (!wanted) return
  if (!blob.size) {
    ui.toast(__('Nothing was recorded. Check the microphone and try again.'), 'error')
    return
  }
  emit('recorded', new File([blob], voiceFileName(extensionFor(type, format.ext)), { type }))
}

function stop() {
  if (!recorder || recorder.state === 'inactive') return
  keep = true
  recorder.stop()
}

function cancel() {
  keep = false
  if (recorder && recorder.state !== 'inactive') recorder.stop()
  else release()
}

onBeforeUnmount(() => {
  gone = true
  cancel()
})
</script>

<template>
  <span v-if="state === 'recording'" class="inline-flex h-7 items-center gap-0.5 rounded-md bg-danger/10 pr-0.5 pl-2 text-13 text-danger">
    <span role="timer" :aria-label="__('Recording {0}', clock(seconds))" class="inline-flex items-center gap-1.5 pr-1 tabular-nums">
      <span class="size-2 animate-pulse rounded-full bg-danger motion-reduce:animate-none" aria-hidden="true" />{{ clock(seconds) }}
    </span>
    <button type="button" class="inline-flex h-6 items-center gap-1 rounded px-1.5 font-medium hover:bg-danger/15" :aria-label="__('Stop and attach')" :title="__('Stop and attach')" @click="stop">
      <Square class="size-3 fill-current" />{{ __('Stop') }}
    </button>
    <button type="button" class="inline-flex size-6 items-center justify-center rounded hover:bg-danger/15" :aria-label="__('Cancel recording')" :title="__('Cancel recording')" @click="cancel">
      <X class="size-3.5" />
    </button>
  </span>
  <Btn v-else-if="look === 'button'" size="sm" data-test="voice" :disabled="state === 'starting'" :aria-label="__('Record a voice message')" :title="__('Record a voice message')" @click="start">
    <Mic class="size-3.5" />{{ __('Voice') }}
  </Btn>
  <button
    v-else
    type="button"
    data-test="voice"
    :disabled="state === 'starting'"
    class="inline-flex items-center rounded-md text-muted hover:bg-hover hover:text-ink disabled:opacity-50"
    :class="look === 'icon' ? 'size-7 justify-center' : 'h-7 gap-1.5 px-2 text-13'"
    :aria-label="__('Record a voice message')"
    :title="__('Record a voice message')"
    @click="start"
  >
    <Mic class="size-3.5" /><template v-if="look === 'text'">{{ __('Voice') }}</template>
  </button>
</template>
