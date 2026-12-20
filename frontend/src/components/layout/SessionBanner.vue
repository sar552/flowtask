<script setup lang="ts">
import { ref } from 'vue'
import { LogIn } from '@lucide/vue'
import Btn from '@/components/ui/Btn.vue'
import { refreshSession, sessionEnded } from '@/lib/api'
import { __ } from '@/lib/i18n'
import { useUI } from '@/stores/ui'

/**
 * Shown when the server no longer accepts this page's session. The page is not thrown
 * away: the user signs in in a new tab and comes back to what they were typing.
 */
const ui = useUI()
const checking = ref(false)
const loginUrl = '/login?redirect-to=' + encodeURIComponent('/flowtask')

async function check() {
  checking.value = true
  const ok = await refreshSession()
  checking.value = false
  if (ok) ui.toast(__('Signed in again. You can carry on.'), 'success')
  else ui.toast(__('Still signed out. Sign in in the other tab first.'), 'error')
}
</script>

<template>
  <div v-if="sessionEnded" role="alert" class="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-warning/40 bg-warning/10 px-4 py-2 text-13">
    <LogIn class="size-4 shrink-0 text-warning" aria-hidden="true" />
    <p class="min-w-0 flex-1 text-ink">{{ __('Your session has ended. Sign in again in a new tab; what you typed here stays.') }}</p>
    <a :href="loginUrl" target="_blank" rel="noopener" class="inline-flex h-8 items-center rounded-md bg-accent px-3 font-medium text-on-accent hover:bg-accent-hover">{{ __('Sign in') }}</a>
    <Btn size="sm" :loading="checking" @click="check">{{ __('I have signed in') }}</Btn>
  </div>
</template>
