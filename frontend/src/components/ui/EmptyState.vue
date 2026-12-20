<script setup lang="ts">
import type { Component } from 'vue'
defineProps<{ icon?: Component; title: string; text?: string }>()
</script>

<template>
  <div class="flex flex-col items-center justify-center px-6 py-16 text-center">
    <component :is="icon" v-if="icon" class="mb-3 size-6 text-faint" aria-hidden="true" />
    <p class="text-body font-medium text-ink">{{ title }}</p>
    <p v-if="text" class="mt-1 max-w-sm text-13 text-muted">{{ text }}</p>
    <div v-if="$slots.default" class="mt-4"><slot /></div>
  </div>
</template>
