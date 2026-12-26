<script setup lang="ts">
import { computed, ref } from 'vue'
import { Download, FileText, Mic, Paperclip, Trash2, Upload } from '@lucide/vue'
import AudioPlayer from '@/components/ui/AudioPlayer.vue'
import PendingFiles from './PendingFiles.vue'
import { call } from '@/lib/api'
import { __ } from '@/lib/i18n'
import { fileSize, isAudio, isImage } from '@/lib/text'
import { acceptList, useUploads } from '@/lib/useUploads'
import { useUI } from '@/stores/ui'
import type { FileInfo } from '@/lib/types'

const props = defineProps<{
  files: FileInfo[]
  doctype: string
  docname: string
  canUpload?: boolean
  compact?: boolean
  /** used when the server did not say (older answers); the server's `can_delete` wins */
  canDelete?: (f: FileInfo) => boolean
}>()
const emit = defineEmits<{ changed: [] }>()
const ui = useUI()
const over = ref(false)
const input = ref<HTMLInputElement | null>(null)
const uploads = useUploads()

const picture = (f: FileInfo) => f.is_image ?? isImage(f.file_name)
const sound = (f: FileInfo) => !picture(f) && isAudio(f.file_name)
const images = computed(() => props.files.filter(picture))
const deletable = (f: FileInfo) => f.can_delete ?? props.canDelete?.(f) ?? false

async function send(list: FileList | File[] | null | undefined) {
  uploads.add(list)
  const done = await uploads.send({ doctype: props.doctype, docname: props.docname })
  if (done.length) emit('changed')
}
async function retry(item: (typeof uploads.items.value)[number]) {
  if (await uploads.retry(item)) emit('changed')
}
function pick(e: Event) {
  const el = e.target as HTMLInputElement
  send(el.files)
  el.value = ''
}
function onDrop(e: DragEvent) {
  over.value = false
  if (e.dataTransfer?.files?.length) send(e.dataTransfer.files)
}
function view(f: FileInfo) {
  ui.openImages(
    images.value.map((i) => ({ url: i.file_url, name: i.file_name })),
    images.value.indexOf(f),
  )
}
async function remove(f: FileInfo) {
  const ok = await ui.ask({ title: __('Delete file'), text: f.file_name, confirmLabel: __('Delete'), danger: true })
  if (ok === null) return
  try {
    await call('tasks.remove_attachment', { file: f.name })
    emit('changed')
  } catch (e) {
    ui.error(e)
  }
}
/** browse: the panel's "+ File" button; uploading: the hidden empty section shows while files go up */
const uploading = computed(() => uploads.items.value.length > 0)
defineExpose({ send, browse: () => input.value?.click(), uploading })
</script>

<template>
  <div
    class="rounded-md"
    :class="over && 'ring-2 ring-accent'"
    @dragover.prevent="canUpload && (over = true)"
    @dragleave.self="over = false"
    @drop.prevent="canUpload && onDrop($event)"
  >
    <ul v-if="files.length" class="grid gap-2" :class="compact ? 'grid-cols-[repeat(auto-fill,minmax(112px,1fr))]' : 'grid-cols-[repeat(auto-fill,minmax(150px,1fr))]'">
      <li v-for="f in files" :key="f.name" class="group relative overflow-hidden rounded-md border border-line bg-surface" :class="sound(f) && 'col-span-full'">
        <button v-if="picture(f)" type="button" class="block w-full text-left" :aria-label="__('View {0}', f.file_name)" @click="view(f)">
          <img :src="f.file_url" :alt="f.file_name" class="w-full bg-canvas object-cover" :class="compact ? 'h-20' : 'h-24'" loading="lazy" />
          <span class="block truncate px-2 pt-1 text-meta text-ink">{{ f.file_name }}</span>
          <span class="block px-2 pb-1 text-[11px] text-faint">{{ fileSize(f.file_size) }}</span>
        </button>
        <div v-else-if="sound(f)" class="flex flex-col gap-1.5 py-2 pr-18 pl-2.5">
          <span class="flex min-w-0 items-center gap-1.5 text-meta text-ink"><Mic class="size-3.5 shrink-0 text-accent" /><span class="truncate">{{ f.file_name }}</span><span class="shrink-0 text-[11px] text-faint">{{ fileSize(f.file_size) }}</span></span>
          <AudioPlayer :src="f.file_url" :label="f.file_name" class="max-w-md" />
        </div>
        <a v-else :href="f.file_url" target="_blank" rel="noopener" class="block" :title="__('Open {0}', f.file_name)">
          <span class="flex items-center justify-center text-faint" :class="compact ? 'h-20' : 'h-24'"><FileText class="size-6" /></span>
          <span class="block truncate px-2 pt-1 text-meta text-ink">{{ f.file_name }}</span>
          <span class="block px-2 pb-1 text-[11px] text-faint">{{ fileSize(f.file_size) }}</span>
        </a>
        <!-- always visible on touch screens and when reached by keyboard, on hover otherwise -->
        <div class="absolute top-1 right-1 flex gap-1 opacity-100 transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:opacity-0">
          <a :href="f.file_url" :download="f.file_name" class="inline-flex size-7 items-center justify-center rounded bg-canvas/90 text-muted hover:text-ink" :aria-label="__('Download {0}', f.file_name)" :title="__('Download')"><Download class="size-3.5" /></a>
          <button v-if="deletable(f)" type="button" class="inline-flex size-7 items-center justify-center rounded bg-canvas/90 text-muted hover:text-danger" :aria-label="__('Delete {0}', f.file_name)" :title="__('Delete file')" @click="remove(f)"><Trash2 class="size-3.5" /></button>
        </div>
      </li>
    </ul>
    <PendingFiles :items="uploads.items.value" :class="files.length && 'mt-2'" @remove="uploads.remove" @retry="retry" />
    <button v-if="canUpload" type="button" class="mt-2 inline-flex min-h-8 items-center gap-1.5 rounded-md px-1.5 py-1 text-13 text-muted hover:bg-hover hover:text-ink" @click="input?.click()">
      <component :is="files.length ? Paperclip : Upload" class="size-3.5" />{{ __('Attach files') }}
      <span class="hidden text-meta text-faint sm:inline">· {{ __('drop or paste') }}</span>
    </button>
    <input ref="input" type="file" multiple :accept="acceptList()" class="hidden" @change="pick" />
  </div>
</template>
