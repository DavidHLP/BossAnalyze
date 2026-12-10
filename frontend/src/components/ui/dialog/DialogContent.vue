<script setup lang="ts">
import type { DialogContentEmits, DialogContentProps } from 'reka-ui'

import type { HTMLAttributes } from 'vue'
import { RiCloseLine } from '@remixicon/vue'
import { reactiveOmit } from '@vueuse/core'
import { cn } from 'cn'
import {
  DialogClose,
  DialogContent,
  DialogPortal,
  useForwardPropsEmits,
} from 'reka-ui'
import { Button } from '@/components/ui/button'
import DialogOverlay from './DialogOverlay.vue'

defineOptions({
  inheritAttrs: false,
})

const props = withDefaults(defineProps<DialogContentProps & { class?: HTMLAttributes['class'], showCloseButton?: boolean }>(), {
  showCloseButton: true,
})
const emits = defineEmits<DialogContentEmits>()

const delegatedProps = reactiveOmit(props, 'class', 'showCloseButton')

const forwarded = useForwardPropsEmits(delegatedProps, emits)
</script>

<template>
  <DialogPortal>
    <DialogOverlay />
    <div class="pointer-events-none fixed inset-0 z-50 grid grid-rows-[1fr_auto_1fr] justify-items-center p-4 sm:grid-rows-[38.2fr_auto_61.8fr]">
      <DialogContent
        data-slot="dialog-content"
        v-bind="{ ...$attrs, ...forwarded }"
        :class="cn(
          'pointer-events-auto relative row-start-2 grid max-h-[calc(100dvh-2rem)] w-full content-start gap-6 overflow-y-auto overscroll-contain sm:max-w-md',
          'bg-popover text-popover-foreground ring-foreground/5 rounded-4xl p-6 text-sm ring-1 outline-none',
          'data-open:animate-in data-closed:animate-out data-closed:fade-out-0 data-open:fade-in-0 data-closed:zoom-out-95 data-open:zoom-in-95 duration-100 motion-reduce:animate-none',
          props.class,
        )"
      >
        <slot />

        <DialogClose
          v-if="showCloseButton"
          data-slot="dialog-close"
          as-child
        >
          <Button variant="ghost" class="absolute top-4 right-4" size="icon-sm">
            <RiCloseLine />
            <span class="sr-only">关闭</span>
          </Button>
        </DialogClose>
      </DialogContent>
    </div>
  </DialogPortal>
</template>
