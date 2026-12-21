<script setup lang="ts">
import { ref } from 'vue'

/**
 * The browser's own audio player. A recording made in Chrome carries no length, so the player
 * would show no duration and could not seek: jumping far ahead once makes the browser read it.
 */
defineProps<{ src: string; label?: string }>()
const el = ref<HTMLAudioElement | null>(null)

function readLength() {
  const a = el.value
  if (!a || Number.isFinite(a.duration)) return
  const back = () => {
    a.removeEventListener('timeupdate', back)
    a.currentTime = 0
  }
  a.addEventListener('timeupdate', back)
  a.currentTime = 1e7
}
</script>

<template>
  <audio ref="el" controls preload="metadata" :src="src" :aria-label="label" class="h-9 w-full min-w-0" @loadedmetadata="readLength" />
</template>
