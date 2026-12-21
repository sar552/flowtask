<script setup lang="ts">
import { AlertCircle, FileText, Mic, RotateCw, X } from '@lucide/vue'
import AudioPlayer from '@/components/ui/AudioPlayer.vue'
import { __ } from '@/lib/i18n'
import { fileSize } from '@/lib/text'
import type { UploadItem } from '@/lib/useUploads'

defineProps<{ items: UploadItem[] }>()
const emit = defineEmits<{ remove: [item: UploadItem]; retry: [item: UploadItem] }>()
</script>

<template>
  <ul v-if="items.length" class="flex flex-wrap gap-2" :aria-label="__('Files to attach')">
    <li
      v-for="f in items"
      :key="f.id"
      class="relative flex flex-col overflow-hidden rounded-md border bg-surface"
      :class="[f.error ? 'border-danger/50' : 'border-line', f.audio ? 'w-72 max-w-full' : 'w-32']"
    >
      <img v-if="f.preview" :src="f.preview" alt="" class="h-16 w-full object-cover" />
      <span v-else-if="f.audio" class="flex flex-col gap-1 px-1.5 pt-1.5 pr-8">
        <span class="flex items-center gap-1 text-[11px] font-medium text-accent"><Mic class="size-3" />{{ __('Voice message') }}</span>
        <AudioPlayer :src="f.audio" :label="f.name" />
      </span>
      <span v-else class="flex h-16 items-center justify-center" :class="f.error ? 'text-danger' : 'text-faint'">
        <AlertCircle v-if="f.error" class="size-5" /><FileText v-else class="size-5" />
      </span>
      <span class="truncate px-1.5 pt-0.5 text-[11px]" :title="f.name">{{ f.name }}</span>
      <span
        v-if="f.state === 'uploading'"
        class="mx-1.5 my-1 h-1 overflow-hidden rounded bg-canvas"
        role="progressbar"
        :aria-valuenow="f.pct"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-label="__('Uploading {0}', f.name)"
      >
        <span class="block h-full bg-accent transition-[width] duration-150" :style="{ width: f.pct + '%' }" />
      </span>
      <span v-else-if="f.error" class="px-1.5 pb-1 text-[11px] leading-snug text-danger" role="alert">{{ f.error }}</span>
      <span v-else class="px-1.5 pb-1 text-[10px] text-faint">{{ fileSize(f.size) }}</span>
      <button
        v-if="f.state === 'failed'"
        type="button"
        data-test="retry"
        class="mx-1.5 mb-1.5 inline-flex h-7 items-center justify-center gap-1 rounded border border-line bg-canvas text-meta hover:bg-hover"
        @click="emit('retry', f)"
      >
        <RotateCw class="size-3" />{{ __('Retry') }}
      </button>
      <button
        type="button"
        class="absolute top-1 right-1 inline-flex size-6 items-center justify-center rounded bg-canvas/90 text-muted hover:text-ink"
        :aria-label="f.state === 'uploading' ? __('Cancel upload of {0}', f.name) : __('Remove {0}', f.name)"
        :title="f.state === 'uploading' ? __('Cancel upload') : __('Remove')"
        @click="emit('remove', f)"
      >
        <X class="size-3.5" />
      </button>
    </li>
  </ul>
</template>
