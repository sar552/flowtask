<script setup lang="ts">
import { computed } from 'vue'
import { PROJECT_ICONS, projectIcon } from '@/lib/projectIcons'

// A project's icon in its colour; `size` in px.
const props = withDefaults(defineProps<{ icon?: string | null; color?: string | null; size?: number }>(), { size: 14 })
const key = computed(() => (props.icon && PROJECT_ICONS[props.icon] ? props.icon : 'folder'))
</script>

<template>
  <component :is="projectIcon(key)" :data-project-icon="key" aria-hidden="true" class="shrink-0" :style="{ color: color || 'var(--accent)', width: size + 'px', height: size + 'px' }" :stroke-width="2.25" />
</template>
