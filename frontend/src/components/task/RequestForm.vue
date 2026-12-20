<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { FileText, ImagePlus, X } from '@lucide/vue'
import Btn from '@/components/ui/Btn.vue'
import TypeIcon from './TypeIcon.vue'
import { useSession } from '@/stores/session'
import { useTasks } from '@/stores/tasks'
import { useUI } from '@/stores/ui'
import { upload } from '@/lib/api'
import { URGENCIES } from '@/lib/meta'
import { modKey } from '@/lib/shortcuts'
import { __ } from '@/lib/i18n'
import { fileSize } from '@/lib/text'
import { useOpenTask } from '@/lib/nav'

const props = defineProps<{ inDialog?: boolean }>()
const emit = defineEmits<{ done: [name: string]; cancel: [] }>()
const session = useSession()
const store = useTasks()
const ui = useUI()
const openTask = useOpenTask()
const DRAFT = 'flowtask:request-draft'
const form = reactive({ title: '', description: '', task_type: 'General Task', requested_urgency: 'Medium' })
const files = ref<{ file: File; url: string | null }[]>([])
const over = ref(false)
const busy = ref(false)
const input = ref<HTMLInputElement | null>(null)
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

function add(list: FileList | File[]) {
  for (const f of Array.from(list)) {
    const file = f.name ? f : new File([f], `screenshot-${Date.now()}.png`, { type: f.type })
    if (file.size > 25 * 1024 * 1024) {
      ui.toast(__('{0} is larger than 25 MB', file.name), 'error')
      continue
    }
    files.value.push({ file, url: file.type.startsWith('image/') ? URL.createObjectURL(file) : null })
  }
}
function remove(i: number) {
  const [f] = files.value.splice(i, 1)
  if (f?.url) URL.revokeObjectURL(f.url)
}
function onPaste(e: ClipboardEvent) {
  const list = Array.from(e.clipboardData?.files || [])
  if (list.length) {
    e.preventDefault()
    add(list)
  }
}

async function submit() {
  if (!form.title.trim() || busy.value) return
  busy.value = true
  try {
    const task = await store.create({ ...form, title: form.title.trim() })
    for (const f of files.value) await upload(f.file, { doctype: 'FlowTask Task', docname: task.name }).catch((e) => ui.error(e))
    files.value.forEach((f) => f.url && URL.revokeObjectURL(f.url))
    files.value = []
    Object.assign(form, { title: '', description: '', task_type: 'General Task', requested_urgency: 'Medium' })
    localStorage.removeItem(DRAFT)
    ui.toast(__('Request {0} sent. We will keep you posted here.', task.name), 'success')
    emit('done', task.name)
    openTask(task.name)
  } catch (e) {
    ui.error(e)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <form
    class="flex flex-col"
    @submit.prevent="submit"
    @keydown.meta.enter.prevent="submit"
    @keydown.ctrl.enter.prevent="submit"
    @paste="onPaste"
    @dragover.prevent="over = true"
    @dragleave.self="over = false"
    @drop.prevent="((over = false), $event.dataTransfer && add($event.dataTransfer.files))"
  >
    <div class="px-4 pt-4" :class="over && 'ring-2 ring-inset ring-accent'">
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
      <div v-if="files.length" class="mb-2 flex flex-wrap gap-2">
        <div v-for="(f, i) in files" :key="i" class="relative flex w-28 flex-col overflow-hidden rounded-md border border-line bg-surface">
          <img v-if="f.url" :src="f.url" alt="" class="h-16 w-full object-cover" />
          <span v-else class="flex h-16 items-center justify-center text-faint"><FileText class="size-5" /></span>
          <span class="truncate px-1.5 py-0.5 text-[11px]">{{ f.file.name }}</span>
          <span class="px-1.5 pb-1 text-[10px] text-faint">{{ fileSize(f.file.size) }}</span>
          <button type="button" class="absolute top-1 right-1 rounded bg-canvas/90 p-0.5 text-muted hover:text-ink" :aria-label="__('Remove')" @click="remove(i)"><X class="size-3" /></button>
        </div>
      </div>
    </div>
    <div class="flex flex-wrap items-center gap-2 px-4 pb-3">
      <label class="inline-flex h-7 items-center gap-1.5 rounded-md border border-line px-2 text-13">
        <TypeIcon :type="form.task_type" />
        <select v-model="form.task_type" class="bg-transparent outline-none" :aria-label="__('Request type')">
          <option v-for="t in types" :key="t.name" :value="t.name">{{ __(t.type_name) }}</option>
        </select>
      </label>
      <label class="inline-flex h-7 items-center gap-1.5 rounded-md border border-line px-2 text-13">
        <span class="text-muted">{{ __('Urgency') }}</span>
        <select v-model="form.requested_urgency" class="bg-transparent outline-none" :aria-label="__('Urgency')">
          <option v-for="u in URGENCIES" :key="u" :value="u">{{ __(u) }}</option>
        </select>
      </label>
      <button type="button" class="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-13 text-muted hover:bg-hover hover:text-ink" @click="input?.click()"><ImagePlus class="size-3.5" />{{ __('Attach') }}</button>
      <input ref="input" type="file" multiple class="hidden" @change="($event.target as HTMLInputElement).files && add(($event.target as HTMLInputElement).files!)" />
    </div>
    <div class="flex items-center gap-2 border-t border-line px-4 py-2.5">
      <span class="hidden text-meta text-faint sm:inline">{{ modKey }}+Enter</span>
      <Btn v-if="inDialog" class="ml-auto" variant="ghost" @click="emit('cancel')">{{ __('Cancel') }}</Btn>
      <Btn type="submit" variant="primary" :class="!inDialog && 'ml-auto'" :disabled="!form.title.trim()" :loading="busy">{{ __('Send request') }}</Btn>
    </div>
  </form>
</template>
