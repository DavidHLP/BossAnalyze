<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from 'cn'

const props = defineProps<{
  class?: HTMLAttributes['class']
}>()
</script>

<template>
  <tr
    data-slot="table-row"
    :class="cn('hover:bg-accent data-[state=selected]:bg-accent border-b transition-colors has-aria-expanded:bg-accent', props.class)"
  >
    <slot />
  </tr>
</template>
