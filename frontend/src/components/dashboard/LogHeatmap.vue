<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { heatLevel } from '@/lib/log-analysis'

const props = defineProps<{
  buckets: { hours: { label: string; count: number }[]; minutes: { label: string; count: number }[] } | null
}>()
const mode = ref<'hours' | 'minutes'>('hours')
const minuteHour = ref('')
const selected = ref('')
const cells = computed(() => new Map(props.buckets?.[mode.value].map(({ label, count }) => [label, count])))
const dates = computed(() => [...new Set(props.buckets?.hours.map(({ label }) => label.slice(0, 10)))].slice(-7))
const minuteHours = computed(() => [...new Set(props.buckets?.minutes.map(({ label }) => label.slice(0, 13)))].reverse())
const twoDigits = (value: number) => String(value).padStart(2, '0')
const hourColumns = Array.from({ length: 24 }, (_, hour) => twoDigits(hour))
const minuteColumns = Array.from({ length: 10 }, (_, offset) => offset)
const axis = computed(() => mode.value === 'hours' ? hourColumns : minuteColumns)
const rows = computed(() => {
  if (mode.value === 'hours') return dates.value.map(date => ({
    label: date.slice(5),
    title: date,
    keys: hourColumns.map(hour => date + ' ' + hour),
  }))
  if (!minuteHour.value) return []
  return Array.from({ length: 6 }, (_, row) => {
    const start = row * minuteColumns.length
    const range = twoDigits(start) + '–' + twoDigits(start + minuteColumns.length - 1)
    return {
      label: ':' + range,
      title: minuteHour.value + ':' + range,
      keys: minuteColumns.map(offset => minuteHour.value + ':' + twoDigits(start + offset)),
    }
  })
})
const tones = [
  'border-dashed bg-muted/55', 'bg-background', 'bg-chart-1/15 dark:bg-chart-1/20',
  'bg-chart-1/30 dark:bg-chart-1/38', 'bg-chart-1/50 dark:bg-chart-1/58',
  'bg-chart-1/70 dark:bg-chart-1/78', 'bg-chart-1',
]
const labels = computed(() => mode.value === 'hours'
  ? ['无记录', '0', '1–99', '100–399', '400–799', '800–1,499', '≥1,500']
  : ['无记录', '0', '1–4', '5–14', '15–29', '30–59', '≥60'])
const count = new Intl.NumberFormat('zh-CN')
const description = (value: string) => {
  const visits = cells.value.get(value)
  return value + ' · ' + (visits === undefined ? '无记录' : count.format(visits) + ' 次访问')
}
watch(minuteHours, (items) => {
  if (!items.includes(minuteHour.value)) minuteHour.value = items[0] ?? ''
}, { immediate: true })
watch([rows, mode, cells], () => {
  const keys = mode.value === 'hours' ? rows.value.at(-1)?.keys ?? [] : rows.value.flatMap(row => row.keys)
  selected.value = keys.find(value => cells.value.has(value)) ?? keys[0] ?? ''
}, { immediate: true })

function move(event: KeyboardEvent, rowIndex: number, columnIndex: number) {
  const offset = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[event.key]
  if (!offset) return
  event.preventDefault()
  const nextRow = rowIndex + offset[0]!
  const nextColumn = columnIndex + offset[1]!
  if (!rows.value[nextRow]?.keys[nextColumn]) return
  const table = (event.currentTarget as HTMLElement).closest('table')
  table?.querySelector<HTMLButtonElement>(`[data-row="${nextRow}"][data-col="${nextColumn}"]`)?.focus()
}
</script>

<template>
  <UiCard class="min-w-0 gap-2 p-3">
    <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
      <h2 class="text-base font-semibold text-balance" title="按服务端小时或分钟查看访问集中时段。">访问时间热力图</h2>
      <div v-if="buckets" class="ms-auto flex gap-1" role="group" aria-label="时间粒度">
        <UiButton size="sm" :variant="mode === 'hours' ? 'secondary' : 'outline'" :aria-pressed="mode === 'hours'" @click="mode = 'hours'">小时热力</UiButton>
        <UiButton size="sm" :variant="mode === 'minutes' ? 'secondary' : 'outline'" :aria-pressed="mode === 'minutes'" @click="mode = 'minutes'">分钟热力</UiButton>
      </div>
      <UiSelect v-if="mode === 'minutes' && minuteHours.length" v-model="minuteHour" wrapper-class="w-auto" class="h-8" aria-label="选择分钟热力的小时">
        <option v-for="hour in minuteHours" :key="hour" :value="hour">{{ hour }} 时</option>
      </UiSelect>
    </div>
    <p v-if="rows.length" class="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
      <span v-if="mode === 'hours'" class="tabular-nums">
        {{ dates[0] }}<template v-if="dates.length > 1"> 至 {{ dates.at(-1) }}</template> ·
        {{ dates.length === 7 ? '最近 7' : dates.length }} 个有记录日期
      </span>
      <span>记录未标注时区</span>
    </p>
    <slot />
    <p v-if="buckets && !rows.length" role="status" class="text-sm text-muted-foreground">当前粒度没有可展示的缓存数据。</p>
    <template v-if="rows.length">
      <label class="flex flex-col gap-1 text-sm sm:hidden">
        选择热力图时段
        <UiSelect v-model="selected">
          <optgroup v-for="row in rows" :key="row.title" :label="row.title">
            <option v-for="key in row.keys" :key="key" :value="key">
              {{ description(key) }}
            </option>
          </optgroup>
        </UiSelect>
      </label>
      <p v-if="mode === 'hours'" class="text-xs text-muted-foreground md:hidden">左右滑动查看更多时间</p>
      <div tabindex="0" role="region" aria-label="访问热力表" class="max-w-full overflow-auto scroll-ps-30">
        <table
          class="w-full table-fixed border-separate border-spacing-x-0.5 border-spacing-y-0.5 text-xs tabular-nums"
          :class="{ 'max-lg:min-w-[42rem] pointer-coarse:min-w-[42rem]': mode === 'hours' }"
        >
          <caption class="sr-only">访问时间热力图，使用方向键浏览时间桶</caption>
          <thead><tr>
            <th
              scope="col"
              class="sticky left-0 z-10 bg-card px-0.5 text-left font-medium"
              :class="mode === 'minutes' ? 'w-12 sm:w-14' : 'w-11'"
            >{{ mode === 'hours' ? '日期' : '分钟' }}</th>
            <th v-for="column in axis" :key="column" scope="col" class="text-[0.625rem] font-normal text-muted-foreground">{{ column }}</th>
          </tr></thead>
          <tbody><tr v-for="(row, ri) in rows" :key="row.title">
            <th scope="row" :title="row.title" :aria-label="row.title" class="sticky left-0 z-10 bg-card whitespace-nowrap px-0.5 text-left font-normal">{{ row.label }}</th>
            <td v-for="(key, ci) in row.keys" :key="key">
              <button type="button" :data-row="ri" :data-col="ci" :tabindex="selected === key ? 0 : -1"
                :title="description(key)" :aria-label="description(key)"
                class="block h-7 w-full border border-input/45 focus-visible:outline-2 focus-visible:outline-offset-1"
                :class="tones[heatLevel(cells.get(key), mode)]"
                @focus="selected = key" @click="selected = key" @keydown="move($event, ri, ci)" />
            </td>
          </tr></tbody>
        </table>
      </div>
      <div class="flex flex-wrap gap-x-2.5 gap-y-1 text-xs text-muted-foreground" aria-label="访问次数色阶">
        <span v-for="(label, index) in labels" :key="label" class="inline-flex items-center gap-1"><span class="size-3 border border-input/45" :class="tones[index]" aria-hidden="true" />{{ label }}</span>
      </div>
      <p v-if="selected" role="status" class="text-xs leading-4 tabular-nums">当前焦点 · {{ description(selected) }}</p>
    </template>
  </UiCard>
</template>
