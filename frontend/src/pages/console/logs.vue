<script setup lang="ts">
import { RiPlayLine, RiRefreshLine, RiTerminalBoxLine } from '@remixicon/vue'
import { computed, onMounted, ref, shallowReactive, watch } from 'vue'
import { useIntervalFn } from '@vueuse/core'
import { getCompleteLogStats, getDashboardStats, getHeatMapData, getIpStatistics, triggerLogAnalysis } from '@/api/log/accesslog'
import LogHeatmap from '@/components/dashboard/LogHeatmap.vue'
import DistributionCard from '@/components/dashboard/DistributionCard.vue'
import { useLogTrigger } from '@/composables/useLogTrigger'
import { useSession } from '@/composables/useSession'
import { formatPercentage, httpMethodDistribution, snapshotTime, visitShare } from '@/lib/dashboard'
import { heatBuckets, ipDistribution, logReadStatus, logTotals, weekdayAverages, weekdayDistribution } from '@/lib/log-analysis'
import type { LogReadResult } from '@/lib/log-analysis'
import { permissionDenied } from '@/lib/rbac-mutations'
import { withSessionOwner } from '@/lib/session'

const session = useSession()
const owner = session.capture()
const user = session.state.value.user
const account = user?.id != null ? `id:${user.id}` : user?.email ? `email:${user.email.toLowerCase()}` : null
const allowed = computed(() => session.owns(owner) && session.state.value.permissions.includes('logs.analysis.trigger'))
const trigger = useLogTrigger(account)
const starting = computed(() => trigger.status.value === 'pending')
const remaining = trigger.remaining
const receipt = computed(() => trigger.status.value === 'accepted')
const unconfirmed = computed(() => trigger.status.value === 'unconfirmed')
const startError = trigger.error

function logResource<T>(read: () => Promise<T | null>, version?: (value: T) => string) {
  const state = shallowReactive<{
    data: T | null
    loading: boolean
    error: string
    result: LogReadResult
  }>({ data: null, loading: false, error: '', result: null })
  async function load() {
    if (state.loading || !session.owns(owner)) return
    state.loading = true
    state.error = ''
    try {
      const result = await withSessionOwner(owner, read).catch(cause => {
        if (cause && typeof cause === 'object' && 'code' in cause && cause.code === 204) return null
        throw cause
      })
      if (!session.owns(owner)) return
      const previousVersion = state.data && version?.(state.data)
      state.result = result === null ? 'empty'
        : previousVersion && version?.(result) === previousVersion ? 'unchanged' : 'updated'
      state.data = result
    } catch (cause) {
      if (session.owns(owner)) {
        const forbidden = permissionDenied(cause)
        if (forbidden) state.data = null
        state.result = forbidden ? 'forbidden' : 'error'
        state.error = forbidden ? '当前账号缺少日志读取权限。' : '日志服务暂时不可用，请重试读取。'
      }
    } finally {
      state.loading = false
    }
  }
  return { state, load }
}

const { state: snapshot, load: readSnapshot } = logResource(async () => {
  const data = await getDashboardStats()
  return data === null ? null : {
    ...weekdayDistribution(data),
    methods: httpMethodDistribution(data.httpMethodStatistics),
  }
}, data => data.time)
const { state: totals, load: readTotals } = logResource(async () => logTotals(await getCompleteLogStats()))
const { state: heat, load: readHeat } = logResource(async () => heatBuckets(await getHeatMapData()))
const { state: geo, load: readGeo } = logResource(async () => ipDistribution(await getIpStatistics()))
const parts = [snapshot, totals, heat, geo]
const refreshPending = computed(() => parts.some(part => part.loading))
const peak = computed(() => heat.data?.hours.reduce<{ label: string; count: number } | null>(
  (highest, point) => !highest || point.count > highest.count ? point : highest, null,
))
const averages = computed(() => weekdayAverages(heat.data?.hours ?? []))
const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 })
const display = (value: number | null | undefined) => value == null ? '—' : number.format(value)
const weekdayPeak = computed(() => Math.max(0, ...(snapshot.data?.days.map(day => day.count ?? 0) ?? [])))
const readStatus = computed(() => logReadStatus(parts))
const metrics = computed(() => [
  { source: totals, name: '快照总访问量', value: display(totals.data?.visits), note: '快照累计访问次数' },
  { source: totals, name: '独立 IP 数', value: display(totals.data?.ips), note: '按来源 IP 去重' },
  { source: heat, name: '全快照峰值小时', value: peak.value ? peak.value.label.slice(11) + ':00' : '—', note: peak.value ? `${peak.value.label.slice(0, 10)} · ${display(peak.value.count)} 次访问` : '按小时访问量统计' },
  { source: geo, name: '覆盖地理区域', value: geo.data?.records.length ? display(geo.data.known) : '—', note: '已知国家 / 地区，不含内网' },
])
const groups = computed(() => [
  { name: '国家 / 地区', items: geo.data?.countries ?? [] },
  { name: '城市', items: geo.data?.cities ?? [] },
])
const geoCount = computed(() => geo.data?.records.reduce((total, row) => total + row.count, 0) ?? 0)
function refresh() {
  void Promise.all([readSnapshot(), readTotals(), readHeat(), readGeo()])
}

const observedSnapshot = ref(false)
const snapshotWaitExpired = ref(false)
// Only a confirmed empty cache has a null baseline. Failed reads and restored receipts are unknown.
let refreshOnBaseline = false
let expectedAfter: string | null | undefined
let refreshUntil = 0
const { pause, resume, isActive: checkingSnapshot } = useIntervalFn(async () => {
  if (!allowed.value) {
    pause()
    return
  }
  if (Date.now() >= refreshUntil) {
    snapshotWaitExpired.value = true
    pause()
    return
  }
  if (!document.hidden) await readSnapshot()
}, 10_000, { immediate: false })
watch(() => snapshot.data?.time, (time) => {
  if (!checkingSnapshot.value || !time) return
  if (expectedAfter === undefined) {
    expectedAfter = time
    if (!refreshOnBaseline) return
  } else {
    if (expectedAfter !== null && time <= expectedAfter) return
    observedSnapshot.value = true
    pause()
  }
  void Promise.all([readTotals(), readHeat(), readGeo()])
})
const confirmation = ref(false)
watch(trigger.status, (status, previous) => {
  if (!status || !allowed.value) return
  confirmation.value = false
  pause()
  observedSnapshot.value = false
  snapshotWaitExpired.value = false
  if (status !== 'accepted') return
  const freshRequest = previous === 'pending' && !snapshot.loading
  refreshOnBaseline = freshRequest && snapshot.result === 'error'
  expectedAfter = snapshot.data?.time ?? (freshRequest && snapshot.result === 'empty' ? null : undefined)
  refreshUntil = Date.now() + 120_000
  resume()
})

function start() {
  if (!confirmation.value || !allowed.value || !session.owns(owner)) return
  confirmation.value = false
  void trigger.start(
    () => allowed.value && session.owns(owner),
    () => withSessionOwner(owner, triggerLogAnalysis),
  )
}
onMounted(refresh)
</script>

<template>
  <section class="flex min-w-0 flex-col gap-3" aria-labelledby="logs-title">
    <section aria-label="快照指标" class="flex min-w-0 flex-col gap-2">
      <header class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div class="flex min-w-0 flex-col gap-1">
          <h1 id="logs-title" class="text-2xl font-semibold tracking-tight text-balance">扩展日志分析</h1>
          <p v-if="snapshot.data?.time" class="flex flex-wrap gap-x-3 gap-y-1 text-xs leading-normal text-muted-foreground">
            <span>快照生成时间 <time :datetime="snapshot.data.time" :title="snapshot.data.time" class="tabular-nums">{{ snapshotTime(snapshot.data.time) }}</time></span>
            <span>未提供数据截止时间</span>
          </p>
        </div>
        <div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <p role="status" class="text-xs leading-normal text-muted-foreground">{{ readStatus }}</p>
          <div class="flex items-center gap-1">
            <UiButton
              variant="ghost"
              size="icon-sm"
              :disabled="refreshPending"
              :aria-busy="refreshPending"
              aria-label="刷新缓存"
              title="刷新缓存"
              @click="refresh"
            >
              <RiRefreshLine :class="{ 'motion-safe:animate-spin': refreshPending }" aria-hidden="true" />
            </UiButton>
            <UiButton size="sm" class="tabular-nums" :disabled="!allowed || !trigger.available || (!starting && remaining > 0)" :loading="starting" @click="confirmation = true">
              <RiPlayLine v-if="!starting" data-icon="inline-start" aria-hidden="true" />
              {{ starting ? '正在触发…' : remaining ? `冷却中 · ${remaining}s` : '手动触发日志分析' }}
            </UiButton>
          </div>
          <span v-if="!allowed" class="text-xs text-muted-foreground">缺少触发权限</span>
          <span v-else-if="!trigger.available" class="text-xs text-muted-foreground">当前浏览器环境无法在标签页间安全触发。</span>
        </div>
      </header>

      <UiAlert v-if="allowed && (receipt || checkingSnapshot || observedSnapshot || snapshotWaitExpired)" role="status">
        <UiAlertTitle>{{ observedSnapshot ? '已读取到更新的日志快照' : '后台分析任务已受理' }}</UiAlertTitle>
        <UiAlertDescription v-if="checkingSnapshot">正在自动检查新快照。</UiAlertDescription>
        <UiAlertDescription v-else-if="snapshotWaitExpired">等待期间未读取到更新。可稍后刷新缓存。</UiAlertDescription>
      </UiAlert>
      <UiAlert v-else-if="allowed && starting" role="status"><UiAlertDescription>正在等待后台受理回执。</UiAlertDescription></UiAlert>
      <UiAlert v-else-if="allowed && unconfirmed" role="alert" variant="destructive"><UiAlertDescription>启动结果未确认。请稍后刷新缓存，避免重复触发。</UiAlertDescription></UiAlert>
      <UiAlert v-if="startError" role="alert" variant="destructive"><UiAlertDescription>{{ startError }}</UiAlertDescription></UiAlert>
      <UiAlert v-if="totals.error" role="alert" variant="destructive">
        <UiAlertTitle>访问概览暂不可用</UiAlertTitle>
        <UiAlertDescription class="flex flex-wrap items-center gap-2">{{ totals.error }}<UiButton variant="outline" size="sm" @click="readTotals">重试读取概览</UiButton></UiAlertDescription>
      </UiAlert>

      <p v-if="totals.result === 'empty' && snapshot.result !== 'empty'" class="text-sm text-muted-foreground">暂无访问概览缓存。</p>
      <dl class="grid grid-cols-2 gap-px border border-border bg-border lg:grid-cols-4" :aria-busy="refreshPending">
        <div v-for="metric in metrics" :key="metric.name" class="flex min-w-0 flex-col bg-card px-3 py-2 sm:px-4 sm:py-3">
          <dt class="text-sm font-medium text-muted-foreground">{{ metric.name }}</dt>
          <dd class="flex min-h-8 min-w-0 flex-1 items-center [overflow-wrap:anywhere] font-mono text-xl font-semibold tabular-nums sm:text-2xl">
            <UiSkeleton v-if="metric.source.loading && !metric.source.data && metric.source.result === null" class="h-6 w-24 max-w-full motion-reduce:animate-none" />
            <template v-else>{{ metric.value }}</template>
          </dd>
          <dd class="text-xs leading-normal text-muted-foreground">{{ metric.note }}</dd>
        </div>
      </dl>
    </section>

    <div class="grid min-w-0 items-start gap-3 xl:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]">
      <div class="flex min-w-0 flex-col gap-3">
        <LogHeatmap :buckets="heat.data">
          <UiAlert v-if="heat.error" role="alert" variant="destructive"><UiAlertDescription class="flex flex-wrap items-center gap-2">{{ heat.error }}<UiButton variant="outline" size="sm" @click="readHeat">重试读取热力图</UiButton></UiAlertDescription></UiAlert>
          <UiSkeleton v-if="heat.loading && !heat.data" class="h-40 motion-reduce:animate-none" role="status" aria-label="正在读取热力图" />
          <p v-else-if="heat.result === 'empty'" class="text-sm text-muted-foreground">暂无热力图缓存。</p>
        </LogHeatmap>

        <UiCard class="min-w-0 gap-2 p-3">
          <UiCardHeader class="px-0"><h2 class="text-base font-semibold text-balance">星期访问规律</h2></UiCardHeader>
          <UiCardContent class="min-w-0 space-y-2 px-0">
            <UiAlert v-if="snapshot.error" role="alert" variant="destructive"><UiAlertDescription class="flex flex-wrap items-center gap-2">{{ snapshot.error }}<UiButton variant="outline" size="sm" @click="readSnapshot">重试读取星期规律</UiButton></UiAlertDescription></UiAlert>
            <UiSkeleton v-if="snapshot.loading && !snapshot.data" class="h-36 motion-reduce:animate-none" role="status" aria-label="正在读取星期规律" />
            <template v-else-if="snapshot.data">
              <UiTable
                role="region"
                aria-label="星期访问明细"
                tabindex="0"
                class="text-xs leading-normal tabular-nums [&_td]:px-2 [&_td]:py-0.5 xl:[&_td]:py-1.5 [&_th]:px-2 [&_thead_th]:h-6"
              >
                <UiTableHeader>
                  <UiTableRow>
                    <UiTableHead>星期</UiTableHead>
                    <UiTableHead class="text-right">访问量</UiTableHead>
                    <UiTableHead class="w-1/3 text-right">总访问占比</UiTableHead>
                    <UiTableHead class="text-right">小时均值</UiTableHead>
                  </UiTableRow>
                </UiTableHeader>
                <UiTableBody>
                  <UiTableRow v-for="day in snapshot.data.days" :key="day.name">
                    <th scope="row" class="whitespace-nowrap text-left font-medium">
                      {{ day.name }}
                      <span v-if="day.isWorkday || day.isWeekend" class="ml-1 text-muted-foreground">{{ day.isWeekend ? '周末' : '工作日' }}</span>
                    </th>
                    <UiTableCell class="text-right">{{ display(day.count) }}</UiTableCell>
                    <UiTableCell>
                      <div class="flex items-center justify-end gap-2">
                        <span class="h-1 min-w-8 flex-1 overflow-hidden bg-muted" aria-hidden="true">
                          <span class="block h-full bg-chart-1" :style="{ width: `${visitShare(day.count ?? 0, weekdayPeak) ?? 0}%` }" />
                        </span>
                        <span class="min-w-12 text-right">{{ formatPercentage(day.percentage) }}</span>
                      </div>
                    </UiTableCell>
                    <UiTableCell class="text-right">{{ display(day.avgHourlyVisits) }}</UiTableCell>
                  </UiTableRow>
                </UiTableBody>
              </UiTable>
              <p class="text-xs leading-normal text-muted-foreground">占比按快照总访问量计算，横条按各星期项中的最高访问量缩放。小时均值为各星期累计访问次数 ÷ 24。</p>
            </template>
            <p v-else-if="snapshot.result === 'empty'" role="status" class="text-sm text-muted-foreground">尚未生成快照。生成后可刷新读取。</p>
            <div v-if="heat.data" class="flex flex-wrap gap-x-4 gap-y-1 border-t pt-2 text-xs leading-normal">
              <dl class="flex flex-wrap gap-x-4 gap-y-1">
                <div class="flex items-baseline gap-1">
                  <dt class="text-muted-foreground">工作日日均</dt>
                  <dd class="font-semibold tabular-nums">{{ display(averages.workdays) }}</dd>
                </div>
                <div class="flex items-baseline gap-1">
                  <dt class="text-muted-foreground">周末日均</dt>
                  <dd class="font-semibold tabular-nums">{{ display(averages.weekends) }}</dd>
                </div>
              </dl>
              <p class="text-muted-foreground">按热力图中有记录的日期计算</p>
            </div>
          </UiCardContent>
        </UiCard>
      </div>

      <div class="flex min-w-0 flex-col gap-3">
        <UiCard class="min-w-0 gap-2 p-3">
          <UiCardHeader class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-0">
            <h2 class="text-base font-semibold text-balance">IP 地理分布</h2>
            <p v-if="geo.data?.records.length" class="text-xs text-muted-foreground">占 IP 分布总访问量（含内网及未知来源）</p>
          </UiCardHeader>
          <UiCardContent class="min-w-0 space-y-2 px-0">
            <UiAlert v-if="geo.error" role="alert" variant="destructive"><UiAlertDescription class="flex flex-wrap items-center gap-2">{{ geo.error }}<UiButton variant="outline" size="sm" @click="readGeo">重试读取 IP 分布</UiButton></UiAlertDescription></UiAlert>
            <template v-if="geo.data?.records.length">
              <p v-if="geo.data.internalVisits != null" class="flex flex-wrap justify-between gap-2 border-b pb-2 text-sm">
                <strong>内部网络</strong>
                <span class="font-mono tabular-nums">{{ display(geo.data.internalVisits) }} 次 · {{ formatPercentage(visitShare(geo.data.internalVisits, geoCount)) }}</span>
              </p>
              <div v-if="geo.data.countries.length" class="grid min-w-0 gap-3 sm:grid-cols-2">
                <section v-for="group in groups" :key="group.name" class="min-w-0">
                  <h3 class="mb-1 text-sm font-semibold">{{ group.name }}</h3>
                  <ul :aria-label="group.name + '访问排名'" class="space-y-1 text-xs leading-normal tabular-nums">
                    <li
                      v-for="item in group.items.slice(0, 6)"
                      :key="item.key"
                      class="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-2 gap-y-0.5"
                    >
                      <span class="min-w-0 break-words">{{ item.name }}</span>
                      <span class="text-right">{{ formatPercentage(visitShare(item.count, geoCount)) }}</span>
                      <span class="col-span-full h-1 overflow-hidden bg-muted" aria-hidden="true">
                        <span class="block h-full bg-chart-1" :style="{ width: `${visitShare(item.count, geoCount) ?? 0}%` }" />
                      </span>
                    </li>
                  </ul>
                </section>
              </div>
              <div class="min-w-0 space-y-1 border-t pt-2">
                <h3 class="text-sm font-semibold">高频访问 IP</h3>
                <UiTable
                  role="region"
                  aria-label="高频访问 IP 明细"
                  aria-describedby="logs-ip-note"
                  tabindex="0"
                  class="text-xs leading-5 tabular-nums [&_td]:px-2 [&_td]:py-0 xl:[&_td]:py-1 [&_th]:h-6 [&_th]:px-2"
                >
                  <UiTableHeader>
                    <UiTableRow>
                      <UiTableHead>IP 地址</UiTableHead>
                      <UiTableHead>网络来源</UiTableHead>
                      <UiTableHead>地理位置</UiTableHead>
                      <UiTableHead class="text-right">访问次数</UiTableHead>
                      <UiTableHead class="text-right">占比</UiTableHead>
                    </UiTableRow>
                  </UiTableHeader>
                  <UiTableBody>
                    <UiTableRow v-for="entry in geo.data.records.slice(0, 10)" :key="entry.ip">
                      <UiTableCell class="font-mono">{{ entry.ip }}</UiTableCell>
                      <UiTableCell class="text-muted-foreground">{{ entry.internal ? '内部网络' : entry.isLocal === null ? '—' : '非本地网络' }}</UiTableCell>
                      <UiTableCell>{{ entry.internal ? '—' : [entry.country, entry.province, entry.city].filter(Boolean).join(' / ') }}</UiTableCell>
                      <UiTableCell class="text-right">{{ display(entry.count) }}</UiTableCell>
                      <UiTableCell class="text-right">{{ formatPercentage(visitShare(entry.count, totals.data?.visits)) }}</UiTableCell>
                    </UiTableRow>
                  </UiTableBody>
                </UiTable>
                <p id="logs-ip-note" class="text-xs leading-normal text-muted-foreground">占比以所读快照总访问量为分母。无法定位的 IP 显示为未知。</p>
              </div>
            </template>
            <p v-else-if="geo.data || geo.result === 'empty'" role="status" class="text-sm text-muted-foreground">当前分项没有可展示的缓存数据。</p>
            <UiSkeleton v-else-if="geo.loading" class="h-32 motion-reduce:animate-none" role="status" aria-label="正在读取 IP 分布" />
          </UiCardContent>
        </UiCard>

        <DistributionCard
          v-if="snapshot.data?.methods.length"
          compact
          title="HTTP 请求方法分布"
          :icon="RiTerminalBoxLine"
          note="占比以该组所示请求次数为分母。"
          :rows="snapshot.data.methods"
        />
      </div>
    </div>
    <p class="text-xs leading-normal text-muted-foreground">受保护 API 访问日志全量快照，无响应状态码或耗时。</p>

    <UiDialog :open="confirmation" @update:open="confirmation = $event">
      <UiDialogContent class="sm:max-w-[400px]" @interact-outside.prevent>
        <UiDialogHeader><UiDialogTitle>手动触发日志分析</UiDialogTitle><UiDialogDescription>这会在后台启动 Spark 日志重算。受理后将自动检查新快照，最多等待两分钟。</UiDialogDescription></UiDialogHeader>
        <UiDialogFooter>
          <UiButton variant="outline" @click="confirmation = false">取消</UiButton>
          <UiButton :disabled="!allowed || (!starting && remaining > 0)" :loading="starting" @click="start">确认触发</UiButton>
        </UiDialogFooter>
      </UiDialogContent>
    </UiDialog>
  </section>
</template>
