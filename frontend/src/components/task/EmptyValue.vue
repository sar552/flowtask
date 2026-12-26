<script setup lang="ts">
import { Plus } from '@lucide/vue'
import { __ } from '@/lib/i18n'

/** How the task panel shows a field with no value: an invitation when it can be set, a dash when not.
 *  `text` names the field where its label is not on screen (the narrow panel's pills). */
defineProps<{ disabled?: boolean; text?: string }>()
</script>

<template>
  <span v-if="disabled" class="text-faint">{{ text ? `${text} —` : '—' }}</span>
  <span v-else class="inline-flex items-center gap-1 text-faint"><Plus class="size-3.5 shrink-0" data-empty-plus aria-hidden="true" />{{ text || __('Choose') }}</span>
</template>
