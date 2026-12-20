<script setup lang="ts">
import { computed } from 'vue'
import { STATUS_COLOR } from '@/lib/meta'
import { __ } from '@/lib/i18n'
import type { Status } from '@/lib/types'

const props = withDefaults(defineProps<{ status: Status; size?: number }>(), { size: 16 })
const color = computed(() => STATUS_COLOR[props.status] || 'var(--text-3)')
</script>

<template>
  <svg :width="size" :height="size" viewBox="0 0 16 16" fill="none" role="img" :aria-label="__(status)" class="shrink-0" :style="{ color }">
    <title>{{ __(status) }}</title>
    <template v-if="status === 'Inbox'">
      <circle cx="8" cy="8" r="6" stroke="currentColor" stroke-width="1.5" stroke-dasharray="2.2 2.2" />
    </template>
    <template v-else-if="status === 'To Do'">
      <circle cx="8" cy="8" r="6" stroke="currentColor" stroke-width="1.5" />
    </template>
    <template v-else-if="status === 'In Progress'">
      <circle cx="8" cy="8" r="6" stroke="currentColor" stroke-width="1.5" />
      <path d="M8 4.5a3.5 3.5 0 0 1 0 7z" fill="currentColor" />
    </template>
    <template v-else-if="status === 'Waiting'">
      <circle cx="8" cy="8" r="6" stroke="currentColor" stroke-width="1.5" />
      <path d="M6.6 5.8v4.4M9.4 5.8v4.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
    </template>
    <template v-else-if="status === 'In Review'">
      <circle cx="8" cy="8" r="6" stroke="currentColor" stroke-width="1.5" />
      <path d="M8 4.5A3.5 3.5 0 1 1 4.5 8H8z" fill="currentColor" />
    </template>
    <template v-else-if="status === 'Done'">
      <circle cx="8" cy="8" r="6.75" fill="currentColor" />
      <path d="M5.2 8.2l1.9 1.9 3.7-3.9" stroke="var(--bg)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
    </template>
    <template v-else>
      <circle cx="8" cy="8" r="6.75" fill="currentColor" opacity=".55" />
      <path d="M5.9 5.9l4.2 4.2M10.1 5.9l-4.2 4.2" stroke="var(--bg)" stroke-width="1.5" stroke-linecap="round" />
    </template>
  </svg>
</template>
