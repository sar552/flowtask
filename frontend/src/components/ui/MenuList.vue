<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useId, watch, type Component } from 'vue'
import { Check, Search } from '@lucide/vue'
import { __ } from '@/lib/i18n'

export interface MenuOption {
  value: string
  label: string
  icon?: Component
  iconProps?: Record<string, any>
  hint?: string
  keywords?: string
  danger?: boolean
  disabled?: boolean
}

const props = withDefaults(defineProps<{ options: MenuOption[]; selected?: string | string[] | null; searchable?: boolean; placeholder?: string; emptyText?: string }>(), {
  searchable: false,
})
const emit = defineEmits<{ pick: [value: string]; search: [q: string] }>()
const q = ref('')
const active = ref(0)
const input = ref<HTMLInputElement | null>(null)
const list = ref<HTMLElement | null>(null)
/** Option ids, so the focused list or search box can say which option is highlighted. */
const uid = useId()
const activeId = computed(() => (shown.value.length ? `${uid}-${active.value}` : undefined))

const shown = computed(() => {
  const s = q.value.trim().toLowerCase()
  if (!s) return props.options
  return props.options.filter((o) => (o.label + ' ' + (o.keywords || '') + ' ' + o.value).toLowerCase().includes(s))
})
const isSelected = (v: string) => (Array.isArray(props.selected) ? props.selected.includes(v) : props.selected === v)

watch(q, (v) => {
  active.value = 0
  emit('search', v)
})
watch(shown, () => (active.value = Math.min(active.value, Math.max(0, shown.value.length - 1))))

function move(d: number) {
  const n = shown.value.length
  if (!n) return
  active.value = (active.value + d + n) % n
  nextTick(() => list.value?.children[active.value]?.scrollIntoView({ block: 'nearest' }))
}
function pick(o?: MenuOption) {
  if (o && !o.disabled) emit('pick', o.value)
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'ArrowDown') (e.preventDefault(), move(1))
  else if (e.key === 'ArrowUp') (e.preventDefault(), move(-1))
  else if (e.key === 'Enter') (e.preventDefault(), e.stopPropagation(), pick(shown.value[active.value]))
  else if (/^[1-9]$/.test(e.key) && !e.metaKey && !e.ctrlKey && e.target !== input.value) {
    // the number shown next to an option picks it
    const o = shown.value.find((x) => x.hint === e.key)
    if (o) (e.preventDefault(), pick(o))
  }
}
onMounted(() => {
  const i = props.options.findIndex((o) => isSelected(o.value))
  if (i >= 0) active.value = i
  nextTick(() => (props.searchable ? input.value?.focus() : list.value?.focus()))
})
</script>

<template>
  <div class="flex max-h-80 flex-col" @keydown="onKey">
    <div v-if="searchable" class="flex items-center gap-2 border-b border-line px-2.5">
      <Search class="size-3.5 text-faint" aria-hidden="true" />
      <input
        ref="input"
        v-model="q"
        role="combobox"
        aria-expanded="true"
        aria-autocomplete="list"
        :aria-controls="`${uid}-list`"
        :aria-activedescendant="activeId"
        :aria-label="placeholder || __('Search…')"
        :placeholder="placeholder || __('Search…')"
        class="h-9 w-full bg-transparent text-13 outline-none placeholder:text-faint"
      />
    </div>
    <div :id="`${uid}-list`" ref="list" tabindex="-1" role="listbox" :aria-activedescendant="activeId" class="overflow-y-auto p-1 outline-none">
      <button
        v-for="(o, i) in shown"
        :id="`${uid}-${i}`"
        :key="o.value"
        type="button"
        role="option"
        tabindex="-1"
        :aria-selected="isSelected(o.value)"
        :disabled="o.disabled"
        class="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-13 disabled:opacity-40"
        :class="[i === active ? 'bg-hover' : '', o.danger ? 'text-danger' : 'text-ink']"
        @mouseenter="active = i"
        @click="pick(o)"
      >
        <slot name="icon" :option="o">
          <component :is="o.icon" v-if="o.icon" class="size-4 shrink-0" v-bind="o.iconProps" />
        </slot>
        <span class="min-w-0 flex-1 truncate">{{ o.label }}</span>
        <span v-if="o.hint" class="shrink-0 text-meta text-faint">{{ o.hint }}</span>
        <Check v-if="isSelected(o.value)" class="size-3.5 shrink-0 text-accent" aria-hidden="true" />
      </button>
      <p v-if="!shown.length" class="px-2 py-3 text-13 text-faint">{{ emptyText || __('Nothing found') }}</p>
    </div>
    <slot name="footer" />
  </div>
</template>
