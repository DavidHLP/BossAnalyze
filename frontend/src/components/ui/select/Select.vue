<script setup lang="ts" generic="T">
import { RiArrowDownSLine } from '@remixicon/vue'
import { cn } from 'cn'
import type { HTMLAttributes } from 'vue'

defineOptions({ inheritAttrs: false })
withDefaults(defineProps<{
  class?: HTMLAttributes['class']
  wrapperClass?: HTMLAttributes['class']
}>(), { wrapperClass: 'w-full' })
const model = defineModel<T>()
</script>

<template>
  <span :class="cn('relative inline-flex min-w-0', wrapperClass)">
    <select
      v-model="model"
      v-bind="$attrs"
      :class="cn('h-9 w-full min-w-0 appearance-none truncate rounded-md border border-input bg-background py-1 pr-8 pl-2.5 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50', $props.class)"
    >
      <slot />
    </select>
    <RiArrowDownSLine class="pointer-events-none absolute top-1/2 right-2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
  </span>
</template>
