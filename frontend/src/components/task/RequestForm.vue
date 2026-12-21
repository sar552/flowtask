<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { CheckCircle2, ImagePlus } from '@lucide/vue'
import Btn from '@/components/ui/Btn.vue'
import TypeIcon from './TypeIcon.vue'
import PendingFiles from './PendingFiles.vue'
import VoiceRecorder from './VoiceRecorder.vue'
import { useSession } from '@/stores/session'
import { useTasks } from '@/stores/tasks'
import { useUI } from '@/stores/ui'
import { URGENCIES } from '@/lib/meta'
import { modKey } from '@/lib/shortcuts'
import { __ } from '@/lib/i18n'
import { acceptList, useCreateWithFiles, useUploads } from '@/lib/useUploads'
import { useOpenTask } from '@/lib/nav'

const props = defineProps<{ inDialog?: boolean }>()
const emit = defineEmits<{ done: [name: string]; cancel: [] }>()
const session = useSession()
const store = useTasks()
const ui = useUI()
const openTask = useOpenTask()
const DRAFT = 'flowtask:request-draft'
const form = reactive({ title: '', description: '', task_type: 'General Task', requested_urgency: 'Medium' })
const uploads = useUploads()
const { items, remove, pick, onPaste, onDrop, retry } = uploads
const creation = useCreateWithFiles(uploads)
const over = ref(false)
const busy = ref(false)
const input = ref<HTMLInputElement | null>(null)
/** the microphone is on: the message is not in the list yet, so sending would leave it out */
const recording = ref(false)
const types = computed(() => session.taskTypes.filter((t) => t.requester_can_select && !t.disabled && !t.is_personal))

onMounted(() => {
  try {
    Object.assign(form, JSON.parse(localStorage.getItem(DRAFT) || '{}'))
  } catch {
    /* ignore */
  }
})
watch(form, (v) => {
  try {
    v.title || v.description ? localStorage.setItem(DRAFT, JSON.stringify(v)) : localStorage.removeItem(DRAFT)
  } catch {
    /* ignore */
  }
})

function finish(name: string) {
  Object.assign(form, { title: '', description: '', task_type: 'General Task', requested_urgency: 'Medium' })
  try {
    localStorage.removeItem(DRAFT)
  } catch {
    /* ignore */
  }
  creation.reset()
  ui.toast(__('Request {0} sent. We will keep you posted here.', name), 'success')
  emit('done', name)
  openTask(name)
}

async function submit() {
  if (!form.title.trim() || busy.value || recording.value || creation.created.value) return
  busy.value = true
  try {
    const res = await creation.submit((defer) => store.create({ ...form, title: form.title.trim(), defer_notify: defer ? 1 : undefined }))
    try {
      localStorage.removeItem(DRAFT)
    } catch {
      /* ignore */
    }
    // a file that did not go up stays on screen with Retry; the request itself is already sent
    if (!res.failed) finish(res.name)
  } catch (e) {
    ui.error(e)
  } finally {
    busy.value = false
  }
}

async function retryFile(item: (typeof items.value)[number]) {
  await retry(item)
  if (creation.created.value && !uploads.failed.value.length && !uploads.rejected.value.length && !uploads.busy.value) finish(creation.created.value)
}
function skipFailed() {
  if (creation.created.value) finish(creation.created.value)
}
</script>

<template>
  <form
    class="flex flex-col"
    @submit.prevent="submit"
    @keydown.meta.enter.prevent="submit"
    @keydown.ctrl.enter.prevent="submit"
    @paste="!creation.created.value && onPaste($event)"
    @dragover.prevent="over = true"
    @dragleave.self="over = false"
    @drop.prevent="((over = false), !creation.created.value && onDrop($event))"
  >
    <div v-if="creation.created.value" class="flex flex-col gap-3 px-4 py-4" role="status">
      <p class="flex items-center gap-2 text-body font-medium"><CheckCircle2 class="size-4 text-success" />{{ __('Request {0} sent', creation.created.value) }}</p>
      <p class="text-13 text-muted">{{ __('Some files were not attached. Retry them, or open the request and attach them later.') }}</p>
      <PendingFiles :items="items" @remove="remove" @retry="retryFile" />
    </div>
    <div v-else class="px-4 pt-4" :class="over && 'ring-2 ring-inset ring-accent'">
      <p class="text-meta font-medium text-muted">{{ __('New request') }}</p>
      <input
        v-model="form.title"
        :autofocus="inDialog"
        maxlength="240"
        required
        :placeholder="__('What do you need? e.g. Invoice will not submit')"
        :aria-label="__('Title')"
        class="mt-1 w-full bg-transparent py-1 text-section font-medium outline-none placeholder:text-faint"
      />
      <textarea
        v-model="form.description"
        rows="4"
        :placeholder="__('Details (optional): what happened, where, what you expected. You can paste a screenshot.')"
        :aria-label="__('Description')"
        class="mt-1 w-full resize-none bg-transparent py-1 text-body outline-none placeholder:text-faint"
      />
      <PendingFiles :items="items" class="mb-2" @remove="remove" @retry="retryFile" />
    </div>
    <div v-if="!creation.created.value" class="flex flex-wrap items-center gap-2 px-4 pb-3">
      <label class="inline-flex h-7 items-center gap-1.5 rounded-md border border-line px-2 text-13 has-[select:focus-visible]:outline-2 has-[select:focus-visible]:outline-accent">
        <TypeIcon :type="form.task_type" />
        <select v-model="form.task_type" class="bg-transparent outline-none" :aria-label="__('Request type')">
          <option v-for="t in types" :key="t.name" :value="t.name">{{ __(t.type_name) }}</option>
        </select>
      </label>
      <label class="inline-flex h-7 items-center gap-1.5 rounded-md border border-line px-2 text-13 has-[select:focus-visible]:outline-2 has-[select:focus-visible]:outline-accent">
        <span class="text-muted">{{ __('Urgency') }}</span>
        <select v-model="form.requested_urgency" class="bg-transparent outline-none" :aria-label="__('Urgency')">
          <option v-for="u in URGENCIES" :key="u" :value="u">{{ __(u) }}</option>
        </select>
      </label>
      <button type="button" class="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-13 text-muted hover:bg-hover hover:text-ink" @click="input?.click()"><ImagePlus class="size-3.5" />{{ __('Attach') }}</button>
      <input ref="input" type="file" multiple :accept="acceptList()" class="hidden" @change="pick" />
      <VoiceRecorder v-model:recording="recording" @recorded="(f) => uploads.add([f])" />
    </div>
    <div v-if="creation.created.value" class="flex items-center justify-end gap-2 border-t border-line px-4 py-2.5">
      <Btn variant="primary" :disabled="uploads.busy.value" @click="skipFailed">{{ __('Open request') }}</Btn>
    </div>
    <div v-else class="flex items-center gap-2 border-t border-line px-4 py-2.5">
      <span class="hidden text-meta text-faint sm:inline">{{ modKey }}+Enter</span>
      <Btn v-if="inDialog" class="ml-auto" variant="ghost" @click="emit('cancel')">{{ __('Cancel') }}</Btn>
      <Btn type="submit" variant="primary" :class="!inDialog && 'ml-auto'" :disabled="!form.title.trim() || recording" :loading="busy">{{ __('Send request') }}</Btn>
    </div>
  </form>
</template>
