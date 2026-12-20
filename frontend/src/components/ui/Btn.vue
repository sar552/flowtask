<script setup lang="ts">
withDefaults(
  defineProps<{
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
    size?: 'sm' | 'md'
    loading?: boolean
    disabled?: boolean
    type?: 'button' | 'submit'
    block?: boolean
  }>(),
  { variant: 'secondary', size: 'md', type: 'button' },
)
</script>

<template>
  <button
    :type="type"
    :disabled="disabled || loading"
    class="inline-flex select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-md font-medium transition-colors duration-[var(--dur)] disabled:opacity-50"
    :class="[
      size === 'sm' ? 'h-7 px-2.5 text-13' : 'h-8 px-3 text-body',
      block && 'w-full',
      variant === 'primary' && 'bg-accent text-on-accent hover:bg-accent-hover',
      variant === 'secondary' && 'border border-line bg-canvas text-ink hover:bg-hover',
      variant === 'ghost' && 'text-muted hover:bg-hover hover:text-ink',
      variant === 'danger' && 'bg-danger text-white hover:opacity-90',
    ]"
  >
    <svg v-if="loading" class="size-3.5 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-opacity=".25" stroke-width="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" stroke-width="3" stroke-linecap="round" />
    </svg>
    <slot />
  </button>
</template>
