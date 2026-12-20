<script setup lang="ts">
import { ref } from 'vue'
import { FileText, Paperclip, Trash2, Upload } from '@lucide/vue'
import { call, upload } from '@/lib/api'
import { __ } from '@/lib/i18n'
import { fileSize, isImage } from '@/lib/text'
import { useUI } from '@/stores/ui'
import type { FileInfo } from '@/lib/types'

const props = defineProps<{ files: FileInfo[]; doctype: string; docname: string; canUpload?: boolean; compact?: boolean; canDelete?: (f: FileInfo) => boolean }>()
const emit = defineEmits<{ changed: [] }>()
const ui = useUI()
const over = ref(false)
const uploading = ref<{ name: string; pct: number }[]>([])
const input = ref<HTMLInputElement | null>(null)

async function send(list: FileList | File[]) {
  for (const file of Array.from(list)) {
    if (file.size > 25 * 1024 * 1024) {
      ui.toast(__('{0} is larger than 25 MB', file.name), 'error')
      continue
    }
    const item = { name: file.name || 'screenshot.png', pct: 0 }
    uploading.value.push(item)
    try {
      await upload(file, { doctype: props.doctype, docname: props.docname }, (p) => (item.pct = p))
    } catch (e) {
      ui.error(e)
    } finally {
      uploading.value = uploading.value.filter((u) => u !== item)
    }
  }
  emit('changed')
}
function onDrop(e: DragEvent) {
  over.value = false
  if (e.dataTransfer?.files?.length) send(e.dataTransfer.files)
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
defineExpose({ send })
</script>

<template>
  <div
    class="rounded-md"
    :class="over && 'ring-2 ring-accent'"
    @dragover.prevent="canUpload && (over = true)"
    @dragleave="over = false"
    @drop.prevent="canUpload && onDrop($event)"
  >
    <div v-if="files.length || uploading.length" class="grid gap-2" :class="compact ? 'grid-cols-[repeat(auto-fill,minmax(120px,1fr))]' : 'grid-cols-[repeat(auto-fill,minmax(150px,1fr))]'">
      <div v-for="f in files" :key="f.name" class="group relative overflow-hidden rounded-md border border-line bg-surface">
        <a :href="f.file_url" target="_blank" rel="noopener" class="block">
          <img v-if="isImage(f.file_name)" :src="f.file_url" :alt="f.file_name" class="h-20 w-full object-cover" loading="lazy" />
          <span v-else class="flex h-20 items-center justify-center text-faint"><FileText class="size-6" /></span>
          <span class="block truncate px-2 py-1 text-meta text-ink">{{ f.file_name }}</span>
          <span class="block px-2 pb-1 text-[11px] text-faint">{{ fileSize(f.file_size) }}</span>
        </a>
        <button v-if="canDelete?.(f)" type="button" class="absolute top-1 right-1 hidden size-6 items-center justify-center rounded bg-canvas/90 text-muted hover:text-danger group-hover:flex" :aria-label="__('Delete file')" @click="remove(f)"><Trash2 class="size-3.5" /></button>
      </div>
      <div v-for="u in uploading" :key="u.name" class="flex h-[106px] flex-col justify-end rounded-md border border-dashed border-line p-2">
        <span class="truncate text-meta">{{ u.name }}</span>
        <span class="mt-1 h-1 overflow-hidden rounded bg-surface"><span class="block h-full bg-accent transition-all" :style="{ width: u.pct + '%' }" /></span>
      </div>
    </div>
    <button v-if="canUpload" type="button" class="mt-2 inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 text-13 text-muted hover:bg-hover hover:text-ink" @click="input?.click()">
      <component :is="files.length ? Paperclip : Upload" class="size-3.5" />{{ __('Attach files') }}
      <span class="hidden text-meta text-faint sm:inline">· {{ __('drop or paste') }}</span>
    </button>
    <input ref="input" type="file" multiple class="hidden" @change="($event.target as HTMLInputElement).files && send(($event.target as HTMLInputElement).files!)" />
  </div>
</template>
