<script setup lang="ts">
import { CloudOff } from '@lucide/vue'
import Btn from './Btn.vue'
import { __ } from '@/lib/i18n'

defineProps<{ error?: unknown; compact?: boolean }>()
const emit = defineEmits<{ retry: [] }>()
const message = (e: unknown) => (e instanceof Error && e.message) || __('Something went wrong. Please try again.')
</script>

<template>
  <div class="flex flex-col items-center justify-center text-center" :class="compact ? 'gap-2 px-3 py-6' : 'gap-3 px-6 py-16'" role="alert">
    <CloudOff class="size-5 text-faint" aria-hidden="true" />
    <div>
      <p class="text-body font-medium text-ink">{{ __('Could not load this') }}</p>
      <p class="mt-1 max-w-sm text-13 text-muted">{{ message(error) }}</p>
    </div>
    <Btn size="sm" @click="emit('retry')">{{ __('Try again') }}</Btn>
  </div>
</template>
