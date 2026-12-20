<script setup lang="ts">
import { computed } from 'vue'
import { Bug, Circle, FlaskConical, Flag, LifeBuoy, Sparkles, User, WandSparkles, Zap } from '@lucide/vue'
import { useSession } from '@/stores/session'
import { __ } from '@/lib/i18n'

const props = withDefaults(defineProps<{ type?: string | null; size?: number; muted?: boolean }>(), { size: 14 })
const ICONS = { circle: Circle, bug: Bug, sparkles: Sparkles, wand: WandSparkles, 'life-buoy': LifeBuoy, flask: FlaskConical, user: User, flag: Flag, zap: Zap }
const session = useSession()
const meta = computed(() => (props.type ? session.typeMap[props.type] : undefined))
const icon = computed(() => ICONS[(meta.value?.icon || 'circle') as keyof typeof ICONS] || Circle)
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
