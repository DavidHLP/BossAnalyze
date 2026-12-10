<script setup lang="ts">
import type { PrimitiveProps } from 'reka-ui'
import type { HTMLAttributes } from 'vue'
import type { ButtonVariants } from '.'
import { RiLoader4Line } from '@remixicon/vue'
import { cn } from 'cn'
import { Primitive } from 'reka-ui'
import { buttonVariants } from '.'

defineOptions({ inheritAttrs: false })

interface Props extends PrimitiveProps {
  loading?: boolean
  variant?: ButtonVariants['variant']
  size?: ButtonVariants['size']
  class?: HTMLAttributes['class']
}

const props = withDefaults(defineProps<Props>(), {
  as: 'button',
})

function guardClick(event: MouseEvent) {
  if (!props.loading) return
  event.preventDefault()
  event.stopImmediatePropagation()
}
</script>

<template>
  <Primitive
    data-slot="button"
    :data-variant="variant"
    :data-size="size"
    :as="as"
    :as-child="asChild"
    :class="cn(buttonVariants({ variant, size }), props.class)"
    @click.capture="guardClick"
    v-bind="{ ...$attrs, ...(loading ? { 'aria-busy': true, 'aria-disabled': true } : {}) }"
  >
    <RiLoader4Line v-if="loading && !asChild" aria-hidden="true" class="motion-safe:animate-spin" />
    <slot />
  </Primitive>
</template>
