<script setup lang="ts">
import { computed } from 'vue'
import { avatarColor, hue, initials } from '@/lib/text'
import type { UserCard } from '@/lib/types'

const props = withDefaults(defineProps<{ user?: UserCard | null; name?: string | null; size?: number }>(), { size: 20 })
const label = computed(() => props.user?.full_name || props.name || '')
const bg = computed(() => avatarColor(hue(props.user?.name || props.name || '?')))
</script>

<template>
  <span
    class="inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full font-semibold text-white"
    :style="{ width: size + 'px', height: size + 'px', fontSize: Math.max(9, Math.round(size * 0.42)) + 'px', background: user?.image ? 'var(--surface)' : bg }"
    :title="label"
    role="img"
    :aria-label="label"
  >
    <img v-if="user?.image" :src="user.image" alt="" class="size-full object-cover" loading="lazy" />
    <template v-else>{{ initials(label || '?') }}</template>
  </span>
</template>
