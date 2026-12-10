<script setup lang="ts">
import { computed } from 'vue'
import { HugeiconsIcon } from '@hugeicons/vue'
import { formatPercentage, visitShare } from '@/lib/dashboard'
import type { CountRow } from '@/lib/dashboard'

const props = withDefaults(defineProps<{
  title: string
  icon: InstanceType<typeof HugeiconsIcon>['$props']['icon']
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
    <UiCardHeader :class="compact ? 'flex flex-nowrap items-baseline justify-between gap-x-3 px-3' : 'px-5'">
      <h2 class="flex shrink-0 items-center gap-2 text-base font-semibold">
        <HugeiconsIcon :icon="icon" class="size-4 text-muted-foreground" aria-hidden="true" />
        {{ title }}
      </h2>
      <p v-if="compact" class="min-w-0 flex-1 truncate text-right text-xs text-muted-foreground" :title="note">{{ note }}</p>
    </UiCardHeader>
    <UiCardContent :class="compact ? 'px-3' : 'space-y-3 px-5'">
      <ul v-if="rows.length" :class="compact ? 'grid grid-cols-[fit-content(25%)_minmax(0,1fr)_max-content_2rem] gap-x-2' : 'space-y-2'">
        <li
          v-for="(row, index) in rows"
          :key="row.label"
          class="min-w-0 text-[13px]"
          :class="compact
            ? 'col-span-full grid grid-cols-subgrid items-center border-b border-border/60 py-0.5 leading-4 last:border-b-0'
            : 'grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-2 gap-y-1'"
        >
          <div :class="compact ? 'contents' : 'min-w-0 break-words'">
            <span :class="compact ? 'col-start-1 row-start-1 font-mono font-semibold [overflow-wrap:anywhere]' : 'font-medium'" :title="row.detail || undefined">{{ row.label || '未知' }}</span>
            <p v-if="row.detail && showDetail" class="text-muted-foreground" :class="compact ? 'col-start-2 row-start-1 min-w-0 text-xs [overflow-wrap:anywhere]' : ''">{{ row.detail }}</p>
          </div>
          <span class="text-right font-mono tabular-nums" :class="compact ? 'col-start-3 row-start-1' : ''">
            {{ number.format(row.count) }} 次 · {{ formatPercentage(visitShare(row.count, total)) }}
          </span>
          <div class="overflow-hidden bg-muted" :class="compact ? 'col-start-4 row-start-1 h-1' : 'col-span-full h-1.5'" aria-hidden="true">
            <div
              class="h-full"
              :class="index === 0 ? 'bg-accent-data' : 'bg-accent-data/75'"
              :style="{ width: `${visitShare(row.count, total) ?? 0}%` }"
            />
          </div>
        </li>
      </ul>
      <p v-else class="py-5 text-center text-sm text-muted-foreground">暂无{{ title }}数据</p>
      <p v-if="!compact" class="text-xs leading-5 text-muted-foreground">{{ note }}</p>
    </UiCardContent>
  </UiCard>
</template>
