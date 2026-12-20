<script setup lang="ts">
import { __ } from '@/lib/i18n'
import type { Priority } from '@/lib/types'

withDefaults(defineProps<{ priority?: Priority | null; size?: number }>(), { size: 16 })
const level: Record<string, number> = { High: 3, Medium: 2, Low: 1 }
</script>

<template>
  <svg :width="size" :height="size" viewBox="0 0 16 16" role="img" :aria-label="__(priority || 'No Priority')" class="shrink-0">
    <title>{{ __(priority || 'No Priority') }}</title>
    <template v-if="priority === 'Urgent'">
      <rect x="1.5" y="1.5" width="13" height="13" rx="3" fill="var(--danger)" />
      <path d="M8 4.5v4.2" stroke="var(--bg)" stroke-width="1.8" stroke-linecap="round" />
      <circle cx="8" cy="11.3" r="1.05" fill="var(--bg)" />
    </template>
    <template v-else-if="priority && level[priority]">
      <rect v-for="i in 3" :key="i" :x="1.5 + (i - 1) * 4.75" :y="12 - i * 3.2" width="3.2" :height="i * 3.2 + 1.5" rx="1" :fill="i <= level[priority] ? 'var(--text-2)' : 'var(--border-strong)'" />
    </template>
    <template v-else>
      <rect v-for="i in 3" :key="i" :x="1.5 + (i - 1) * 4.75" y="7.25" width="3.2" height="1.5" rx="0.75" fill="var(--text-3)" />
    </template>
  </svg>
</template>
