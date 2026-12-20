<script setup lang="ts">
defineProps<{ rows?: number }>()
</script>

<template>
  <div aria-hidden="true">
    <div v-for="i in rows || 8" :key="i" class="flex h-11 items-center gap-3 border-b border-line px-4">
      <span class="skeleton size-4 rounded-full" />
      <span class="skeleton h-3 w-14" />
      <span class="skeleton h-3" :style="{ width: 30 + ((i * 37) % 40) + '%' }" />
      <span class="ml-auto skeleton h-3 w-12" />
    </div>
  </div>
</template>
