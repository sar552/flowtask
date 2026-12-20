<script setup lang="ts">
import { SearchX } from '@lucide/vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import Btn from '@/components/ui/Btn.vue'
import { __ } from '@/lib/i18n'
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <PageHeader :title="__('Page not found')" />
    <EmptyState :icon="SearchX" :title="__('This page does not exist.')" :text="__('The link may be old, or you may not have access to it.')">
      <RouterLink to="/"><Btn variant="primary">{{ __('Go to start') }}</Btn></RouterLink>
    </EmptyState>
  </div>
</template>
