<script setup lang="ts">
import { RiMoonLine, RiSunLine } from '@remixicon/vue'
import { computed } from 'vue'
import { useTheme } from '@/composables/useTheme'

const { theme, toggleTheme } = useTheme()
const label = computed(() => theme.value === 'dark' ? '切换到浅色主题' : '切换到深色主题')
</script>

<template>
  <UiButton
    type="button"
    variant="ghost"
    size="icon-lg"
    :aria-label="label"
    :title="label"
    @click="toggleTheme"
  >
    <RiSunLine class="hidden dark:block" aria-hidden="true" />
    <RiMoonLine class="dark:hidden" aria-hidden="true" />
  </UiButton>
</template>
