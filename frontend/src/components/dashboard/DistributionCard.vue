<script setup lang="ts">
import { computed } from 'vue'
import type { Component } from 'vue'
import { formatPercentage, visitShare } from '@/lib/dashboard'
import type { CountRow } from '@/lib/dashboard'

const props = withDefaults(defineProps<{
  title: string
  icon: Component
  rows: CountRow[]
  note: string
  totalVisits?: number
  compact?: boolean
  showDetail?: boolean
}>(), { showDetail: true })
const total = computed(() => props.totalVisits ?? props.rows.reduce((sum, row) => sum + row.count, 0))
const number = new Intl.NumberFormat('zh-CN')
</script>

<template>
  <UiCard class="min-w-0" :class="compact ? 'gap-1.5 py-2' : 'gap-3 py-3'">
    <UiCardHeader :class="compact ? 'flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-3' : 'px-5'">
      <h2 class="flex items-center gap-2 text-base font-semibold">
        <component :is="icon" class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        {{ title }}
      </h2>
      <p v-if="compact" class="text-xs text-muted-foreground">{{ note }}</p>
    </UiCardHeader>
    <UiCardContent :class="compact ? 'px-3 xl:flex xl:grow xl:flex-col' : 'space-y-3 px-5'">
      <ul v-if="rows.length" :class="compact ? 'divide-y divide-border/60 xl:grid xl:grow' : 'space-y-2'">
        <li
          v-for="(row, index) in rows"
          :key="row.label"
          class="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-2 gap-y-1 text-sm"
          :class="{ 'py-1 leading-4 xl:content-center': compact }"
        >
          <span class="wrap-anywhere font-medium" :class="{ 'font-mono': compact }" :title="row.detail || undefined">{{ row.label || '未知' }}</span>
          <span class="text-right font-mono tabular-nums">
            {{ number.format(row.count) }} 次 · {{ formatPercentage(visitShare(row.count, total)) }}
          </span>
          <div class="col-span-full overflow-hidden bg-muted" :class="compact ? 'h-1' : 'h-1.5'" aria-hidden="true">
            <div
              class="h-full"
              :class="index === 0 ? 'bg-accent-data' : 'bg-accent-data/75'"
              :style="{ width: `${visitShare(row.count, total) ?? 0}%` }"
            />
          </div>
          <p v-if="row.detail && showDetail" class="col-span-full wrap-anywhere text-xs text-muted-foreground">{{ row.detail }}</p>
        </li>
      </ul>
      <p v-else class="py-5 text-center text-sm text-muted-foreground">暂无{{ title }}数据</p>
      <p v-if="!compact" class="text-xs leading-5 text-muted-foreground">{{ note }}</p>
    </UiCardContent>
  </UiCard>
</template>
