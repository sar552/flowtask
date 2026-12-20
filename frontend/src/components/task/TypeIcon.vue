<script setup lang="ts">
import { computed } from 'vue'
import { typeIcon } from '@/lib/typeIcons'
import { useSession } from '@/stores/session'
import { __ } from '@/lib/i18n'

const props = withDefaults(defineProps<{ type?: string | null; size?: number; muted?: boolean }>(), { size: 14 })
const session = useSession()
const meta = computed(() => (props.type ? session.typeMap[props.type] : undefined))
const icon = computed(() => typeIcon(meta.value?.icon))
</script>

<template>
  <component
    :is="icon"
    :size="size"
    :stroke-width="1.8"
    class="shrink-0"
    :style="{ color: muted ? 'var(--text-3)' : meta?.color || 'var(--text-3)' }"
    role="img"
    :aria-label="__(type || 'General Task')"
  />
</template>
