<script setup lang="ts">
import { computed, ref } from 'vue'
import { Check, Plus, X } from '@lucide/vue'
import { useTasks } from '@/stores/tasks'
import { __ } from '@/lib/i18n'
import type { ChecklistItem } from '@/lib/types'

const props = defineProps<{ task: string; items: ChecklistItem[]; editable: boolean }>()
const store = useTasks()
const adding = ref('')
const addInput = ref<HTMLInputElement | null>(null)
/** the panel's "+ Checklist" button opens the list with the cursor here */
defineExpose({ focus: () => addInput.value?.focus() })
const done = computed(() => props.items.filter((i) => i.done).length)

function save(items: ChecklistItem[]) {
  store.update(props.task, { checklist: items }).catch(() => undefined)
}
function toggle(i: number) {
  save(props.items.map((it, j) => (j === i ? { ...it, done: it.done ? 0 : 1 } : it)))
}
function remove(i: number) {
  save(props.items.filter((_, j) => j !== i))
}
function add() {
  const title = adding.value.trim()
  if (!title) return
  save([...props.items, { title, done: 0 }])
  adding.value = ''
}
</script>

<template>
  <div v-if="items.length || editable">
    <div class="mb-1.5 flex items-center gap-2">
      <h3 class="text-13 font-medium text-muted">{{ __('Checklist') }}</h3>
      <span v-if="items.length" class="text-meta text-faint tabular">{{ done }}/{{ items.length }}</span>
      <span v-if="items.length" class="h-1 max-w-24 flex-1 overflow-hidden rounded-full bg-surface"><span class="block h-full bg-success transition-all" :style="{ width: (done / items.length) * 100 + '%' }" /></span>
    </div>
    <ul>
      <li v-for="(it, i) in items" :key="it.name || i" class="group flex min-h-8 items-center gap-2 rounded-md px-1 hover:bg-hover/60">
        <button
          type="button"
          :disabled="!editable"
          class="flex size-4 shrink-0 items-center justify-center rounded border"
          :class="it.done ? 'border-success bg-success text-white' : 'border-line-strong'"
          :aria-label="it.done ? __('Mark as not done') : __('Mark as done')"
          @click="toggle(i)"
        >
          <Check v-if="it.done" class="size-3" :stroke-width="3" />
        </button>
        <span class="flex-1 text-body" :class="it.done ? 'text-muted line-through' : ''">{{ it.title }}</span>
        <button v-if="editable" type="button" class="text-faint hover:text-danger group-hover:block group-focus-within:block [@media(hover:hover)]:hidden" :aria-label="__('Remove')" @click="remove(i)"><X class="size-3.5" /></button>
      </li>
    </ul>
    <form v-if="editable" class="mt-1 flex items-center gap-2 px-1" @submit.prevent="add">
      <Plus class="size-4 text-faint" aria-hidden="true" />
      <input ref="addInput" v-model="adding" :placeholder="__('Add an item')" class="h-8 flex-1 bg-transparent text-body outline-none placeholder:text-faint" :aria-label="__('Add an item')" />
    </form>
  </div>
</template>
