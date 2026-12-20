<script setup lang="ts">
import { computed } from 'vue'

/** Horizontal bars for one measure: label, bar, value. Values are always printed, so colour never carries the number. */
const props = defineProps<{ rows: { key: string; label: string; value: number; color?: string | null }[]; emptyText: string }>()
const max = computed(() => Math.max(1, ...props.rows.map((r) => r.value)))
</script>

<template>
  <p v-if="!rows.length" class="py-6 text-center text-13 text-muted">{{ emptyText }}</p>
  <ul v-else class="flex flex-col gap-2">
    <li v-for="r in rows" :key="r.key" class="grid grid-cols-[minmax(0,9rem)_1fr_2.5rem] items-center gap-3 text-13" :title="`${r.label}: ${r.value}`">
      <span class="truncate text-muted">{{ r.label }}</span>
      <span class="h-2 rounded-r-[4px] bg-surface">
        <span class="block h-full rounded-r-[4px]" :style="{ width: Math.max(2, (r.value / max) * 100) + '%', background: r.color || 'var(--series-1)' }" />
      </span>
      <span class="text-right text-ink tabular">{{ r.value }}</span>
    </li>
  </ul>
</template>
