<script setup lang="ts">
defineProps<{ label: string; active?: boolean; size?: 'sm' | 'md' }>()
</script>

<template>
  <button
    type="button"
    :aria-label="label"
    :title="label"
    class="inline-flex shrink-0 items-center justify-center rounded-md text-muted transition-colors duration-[var(--dur)] hover:bg-hover hover:text-ink"
    :class="[size === 'sm' ? 'size-7' : 'size-8', active && 'bg-hover text-ink']"
  >
    <slot />
  </button>
</template>
