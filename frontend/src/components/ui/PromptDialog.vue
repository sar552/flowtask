<script setup lang="ts">
import { ref, watch } from 'vue'
import { useUI } from '@/stores/ui'
import { __ } from '@/lib/i18n'
import Dialog from './Dialog.vue'
import Btn from './Btn.vue'

const ui = useUI()
const text = ref('')
watch(
  () => ui.prompt,
  () => (text.value = ''),
)
function submit() {
  const p = ui.prompt
  if (!p) return
  if (p.needText && !text.value.trim()) return
  p.resolve(text.value.trim())
}
</script>

<template>
  <Dialog :open="!!ui.prompt" width="440px" :label="ui.prompt?.title" @close="ui.prompt?.resolve(null)">
    <form v-if="ui.prompt" class="flex flex-col gap-3 p-4" @submit.prevent="submit">
      <h2 class="text-section font-semibold">{{ ui.prompt.title }}</h2>
      <p v-if="ui.prompt.text" class="text-13 text-muted">{{ ui.prompt.text }}</p>
      <textarea
        v-if="ui.prompt.placeholder !== undefined"
        v-model="text"
        autofocus
        rows="3"
        :placeholder="ui.prompt.placeholder"
        class="w-full resize-none rounded-md border border-line bg-canvas px-3 py-2 text-body outline-none focus:border-accent"
        @keydown.meta.enter.prevent="submit"
        @keydown.ctrl.enter.prevent="submit"
      />
      <div class="flex justify-end gap-2">
        <Btn variant="ghost" @click="ui.prompt.resolve(null)">{{ __('Cancel') }}</Btn>
        <Btn type="submit" :variant="ui.prompt.danger ? 'danger' : 'primary'" :disabled="ui.prompt.needText && !text.trim()">{{ ui.prompt.confirmLabel }}</Btn>
      </div>
    </form>
  </Dialog>
</template>
