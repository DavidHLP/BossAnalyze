<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from 'vue'
import { formatPercentage, peakVisits, visitShare } from '@/lib/dashboard'
import type { CountRow } from '@/lib/dashboard'

const props = defineProps<{ hours: CountRow[] }>()
const rows = computed(() => props.hours.slice(-24))
const days = computed(() => {
  const groups = new Map<string, CountRow[]>()
  for (const row of rows.value) {
    const day = row.label.slice(0, 10)
    const hours = groups.get(day)
    if (hours) hours.push(row)
    else groups.set(day, [row])
  }
  return [...groups]
})
const peak = computed(() => peakVisits(rows.value))
const yTicks = computed(() => {
  const max = peak.value
  if (!max) return [0]
  const intervals = Math.min(3, max)
  return Array.from({ length: intervals + 1 }, (_, index) =>
    max * (intervals - index) / intervals,
  )
})
const xTicks = computed(() => {
  const last = rows.value.length - 1
  const intervals = Math.max(1, Math.min(6, last))
  return Array.from({ length: Math.min(7, rows.value.length) }, (_, tick) =>
    Math.round(tick * last / intervals),
  )
})
const selected = ref<string | null>(null)
watch(() => props.hours, () => { selected.value = null })
const active = computed(
  () => rows.value.find((row) => row.label === selected.value) ?? rows.value.at(-1),
)
const number = new Intl.NumberFormat('zh-CN')
const bars = useTemplateRef<HTMLDivElement>('bars')
const hourDetails = useTemplateRef<HTMLDivElement>('hourDetails')

function moveSelection(event: KeyboardEvent, index: number, controls: HTMLDivElement | null) {
  const length = rows.value.length
  let nextIndex: number
  switch (event.key) {
    case 'ArrowLeft':
    case 'ArrowUp':
      nextIndex = (index + length - 1) % length
      break
    case 'ArrowRight':
    case 'ArrowDown':
      nextIndex = (index + 1) % length
      break
    case 'Home':
      nextIndex = 0
      break
    case 'End':
      nextIndex = length - 1
      break
    default:
      return
  }
  event.preventDefault()
  selected.value = rows.value[nextIndex]?.label ?? null
  controls?.querySelectorAll('button')[nextIndex]?.focus()
}
</script>

<template>
  <UiCard class="min-w-0 gap-2 py-2">
    <UiCardHeader class="flex flex-wrap items-center justify-between gap-2 px-4">
      <div class="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
        <h2 class="text-base font-semibold">访问趋势</h2>
        <UiCardDescription class="text-xs">最近 24 个有记录的小时桶 · 缺小时不补零</UiCardDescription>
      </div>
      <div
        v-if="active"
        class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 rounded-md bg-accent-data-surface px-2 py-1 text-xs text-accent-data-foreground"
        aria-live="polite"
      >
        <span>已选中</span>
        <span class="font-mono tabular-nums">{{ active.label }}:00</span>
        <span><strong class="font-mono tabular-nums">{{ number.format(active.count) }}</strong> 次访问</span>
        <span><strong class="font-mono tabular-nums">{{ formatPercentage(visitShare(active.count, peak)) }}</strong> 占峰值</span>
      </div>
    </UiCardHeader>
    <UiCardContent class="px-4">
      <template v-if="active">
        <label class="mb-2 flex flex-col gap-1 text-sm sm:hidden">
          选择趋势时段
          <select
            :value="active.label"
            class="min-h-9 w-full rounded-md border bg-background px-2"
            @change="selected = ($event.target as HTMLSelectElement).value"
          >
            <optgroup v-for="[day, hours] in days" :key="day" :label="day">
              <option v-for="row in hours" :key="row.label" :value="row.label">
                {{ row.label.slice(11) }}:00 · {{ number.format(row.count) }} 次访问
              </option>
            </optgroup>
          </select>
        </label>
        <div class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2">
          <div
            class="flex flex-col text-right font-mono text-xs tabular-nums text-muted-foreground"
            :class="peak ? 'justify-between' : 'justify-end'"
            aria-hidden="true"
          >
            <span v-for="tick in yTicks" :key="tick" class="h-0 -translate-y-2">
              {{ number.format(Math.round(tick)) }}
            </span>
          </div>
          <div class="relative min-w-0">
            <div
              class="pointer-events-none absolute inset-0 flex flex-col"
              :class="peak ? 'justify-between' : 'justify-end'"
              aria-hidden="true"
            >
              <span v-for="tick in yTicks" :key="tick" class="border-t border-border" />
            </div>
            <div
              ref="bars"
              class="relative flex h-24 items-end gap-0.5 sm:gap-1 lg:gap-2"
              role="radiogroup"
              aria-label="每小时访问量"
            >
              <button
                v-for="(row, index) in rows"
                :key="row.label"
                type="button"
                role="radio"
                class="group relative flex h-full min-w-0 flex-1 items-end justify-center rounded-sm focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-ring"
                :aria-label="`${row.label}:00，${number.format(row.count)} 次访问`"
                :aria-checked="active.label === row.label"
                :tabindex="active.label === row.label ? 0 : -1"
                @mouseenter="selected = row.label"
                @focus="selected = row.label"
                @click="selected = row.label"
                @keydown="moveSelection($event, index, bars)"
              >
                <span
                  aria-hidden="true"
                  class="w-full max-w-7 rounded-t-sm"
                  :class="[
                    active.label === row.label ? 'bg-accent-data' : 'bg-accent-data/75',
                    { 'min-h-[3px]': row.count > 0 },
                  ]"
                  :style="{ height: `${visitShare(row.count, peak) ?? 0}%` }"
                />
                <span v-if="active.label === row.label" aria-hidden="true" class="absolute -bottom-1 h-0.5 w-2/3 max-w-7 bg-accent-data" />
              </button>
            </div>
          </div>
          <div
            class="col-start-2 grid font-mono text-xs leading-tight tabular-nums text-muted-foreground"
            :style="{ gridTemplateColumns: `repeat(${rows.length}, minmax(0, 1fr))` }"
            aria-hidden="true"
          >
            <span
              v-for="(index, position) in xTicks"
              :key="index"
              class="w-max text-center"
              :class="[
                index === 0 ? 'justify-self-start' : index === rows.length - 1 ? 'justify-self-end' : 'justify-self-center',
                { 'hidden sm:block': position !== 0 && position !== xTicks.length - 1 && position !== Math.floor(xTicks.length / 2) },
                { 'font-semibold text-accent-data-foreground': active.label === rows[index]?.label },
              ]"
              :style="{ gridColumnStart: index + 1, gridRowStart: 1 }"
            >
              {{ rows[index]?.label.slice(5, 10) }} · {{ rows[index]?.label.slice(11) }}
            </span>
          </div>
        </div>

        <details class="mt-2 border-t pt-1 text-sm">
          <summary class="min-h-7 w-fit cursor-pointer rounded-sm py-1 text-xs font-semibold marker:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
            小时明细
            <span class="ml-2 font-normal text-muted-foreground">
              {{ rows.length }} 个时段 · 可用方向键选择时段
            </span>
          </summary>
          <div ref="hourDetails" class="mt-2 max-h-72 overflow-auto border-t">
            <UiTable class="text-[13px]">
              <UiTableCaption class="sr-only">最近 {{ rows.length }} 个有记录小时桶的访问明细</UiTableCaption>
              <UiTableHeader>
                <UiTableRow class="bg-muted/50">
                  <UiTableHead class="h-auto py-1.5 text-[13px]">时段</UiTableHead>
                  <UiTableHead class="h-auto py-1.5 text-right text-[13px]">访问次数</UiTableHead>
                  <UiTableHead class="h-auto py-1.5 text-right text-[13px]">占峰值比</UiTableHead>
                </UiTableRow>
              </UiTableHeader>
              <UiTableBody>
                <UiTableRow
                  v-for="(row, index) in rows"
                  :key="row.label"
                  :class="{ 'bg-accent-data-surface font-semibold text-accent-data-foreground': active.label === row.label }"
                >
                  <UiTableCell class="py-0 font-mono text-[13px] tabular-nums">
                    <button type="button" class="flex min-h-7 w-full items-center text-left focus-visible:outline-2 focus-visible:outline-ring"
                      :aria-label="`选择 ${row.label}:00`"
                      :aria-pressed="active.label === row.label"
                      :tabindex="active.label === row.label ? 0 : -1"
                      @focus="selected = row.label"
                      @click="selected = row.label"
                      @keydown="moveSelection($event, index, hourDetails)"
                    >{{ row.label }}:00</button>
                  </UiTableCell>
                  <UiTableCell class="py-1 text-right font-mono text-[13px] tabular-nums">
                    {{ number.format(row.count) }}
                  </UiTableCell>
                  <UiTableCell class="py-1 text-right font-mono text-[13px] tabular-nums">
                    {{ formatPercentage(visitShare(row.count, peak)) }}
                  </UiTableCell>
                </UiTableRow>
              </UiTableBody>
            </UiTable>
          </div>
        </details>
      </template>
      <p v-else class="rounded-md border border-dashed py-12 text-center text-sm text-muted-foreground">
        暂无小时访问记录
      </p>
    </UiCardContent>
  </UiCard>
</template>
