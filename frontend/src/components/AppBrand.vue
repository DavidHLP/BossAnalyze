<script setup lang="ts">
import { RiBriefcaseLine } from '@remixicon/vue'
</script>

<template>
  <span class="inline-flex min-w-0 items-center gap-2.5">
    <span class="grid size-8 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground">
      <RiBriefcaseLine class="size-5" aria-hidden="true" />
    </span>
    <span class="truncate font-mono text-base font-semibold tracking-tight group-data-[collapsible=icon]:sr-only">
      BossAnalyze
    </span>
  </span>
</template>
