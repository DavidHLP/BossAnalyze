<script setup lang="ts">
import { RiDatabase2Line, RiGlobalLine, RiRefreshLine, RiTerminalBoxLine, RiTimeLine } from '@remixicon/vue'
import { computed, onMounted, ref, shallowRef } from 'vue'
import { DialogTrigger } from '@/components/ui/dialog'
import { getDashboardStats } from '@/api/log/accesslog'
import { settingsFailure } from '@/lib/settings'
import { dashboardSnapshot, formatPercentage, peakVisits, snapshotScope, snapshotTime, visitShare } from '@/lib/dashboard'
import type { DashboardSnapshot } from '@/lib/dashboard'
import DistributionCard from '@/components/dashboard/DistributionCard.vue'
import VisitChart from '@/components/dashboard/VisitChart.vue'

const snapshot = shallowRef<DashboardSnapshot | null>(null)
const pending = ref(true)
const failed = ref<false | 'error' | 'forbidden'>(false)
const number = new Intl.NumberFormat('zh-CN')
const metrics = computed(() => {
  const data = snapshot.value
  const peak = data && peakVisits(data.hours)
  const peakHour = data?.hours.find(({ count }) => count === peak)
  return [
    { title: '总访问量', value: data?.visits ?? null, note: '快照累计访问次数' },
    { title: '独立访客', value: data?.visitors ?? null, note: '按 IP 去重' },
    {
      title: '全快照峰值小时',
      value: peak,
      unit: ' 次',
      note: peakHour ? `${peakHour.label}:00（时区未标注）` : '峰值小时内访问次数',
    },
    {
      title: '活跃小时数',
      value: data?.hours.filter((row) => row.count > 0).length ?? null,
      note: '访问量大于零的小时',
    },
  ]
})

async function load() {
  pending.value = true
  failed.value = false
  snapshot.value = null
  try {
    snapshot.value = dashboardSnapshot(await getDashboardStats())
  } catch (error) {
    failed.value = settingsFailure(error)
  } finally {
    pending.value = false
  }
}

function refresh() {
  if (pending.value) return
  return load()
}

onMounted(load)
</script>

<template>
  <section class="flex min-w-0 flex-col gap-3" aria-labelledby="dashboard-title">
    <header class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div class="flex min-w-0 flex-wrap items-center gap-1">
        <h1 id="dashboard-title" class="text-2xl font-semibold tracking-tight">数据看板</h1>
        <UiDialog>
          <DialogTrigger as-child><UiButton type="button" variant="ghost" size="sm">统计口径</UiButton></DialogTrigger>
          <UiDialogContent>
            <UiDialogHeader>
              <UiDialogTitle>统计口径</UiDialogTitle>
              <UiDialogDescription>{{ snapshotScope }}</UiDialogDescription>
            </UiDialogHeader>
          </UiDialogContent>
        </UiDialog>
      </div>
      <div class="flex flex-wrap gap-2">
        <UiButton as-child variant="outline" size="sm"><RouterLink to="/console/logs">扩展日志分析</RouterLink></UiButton>
        <UiButton variant="ghost" size="icon-sm" :aria-disabled="pending" :aria-busy="pending" aria-label="刷新快照" title="刷新快照" @click="refresh">
          <RiRefreshLine
            :class="{ 'motion-safe:animate-spin': pending }"
            aria-hidden="true"
          />
        </UiButton>
      </div>
      <p v-if="snapshot" class="flex basis-full flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <RiTimeLine class="size-4" aria-hidden="true" />
        快照生成时间
        <time :datetime="snapshot.generatedAt" :title="snapshot.generatedAt" class="font-mono tabular-nums text-foreground">
          {{ snapshotTime(snapshot.generatedAt) }}
        </time>
        <span>数据截止时间未知</span>
      </p>
    </header>

    <UiAlert v-if="failed" variant="destructive" role="alert">
      <UiAlertTitle>
        {{ failed === 'forbidden' ? '无权读取看板数据' : '看板数据读取失败' }}
      </UiAlertTitle>
      <UiAlertDescription>
        {{ failed === 'forbidden' ? '当前账号未获授权，请联系管理员。' : '暂时无法获取统计数据。' }}
      </UiAlertDescription>
      <UiButton v-if="failed === 'error'" size="sm" variant="outline" class="mt-2" @click="refresh">
        重试
      </UiButton>
    </UiAlert>
    <UiAlert v-else-if="!pending && !snapshot" role="status">
      <RiDatabase2Line aria-hidden="true" />
      <UiAlertTitle>暂无可用的分析快照</UiAlertTitle>
      <UiAlertDescription>日志服务尚未返回分析快照，请在快照生成后刷新。</UiAlertDescription>
    </UiAlert>

    <dl
      v-if="!failed"
      :aria-busy="pending"
      class="grid grid-cols-2 gap-px border border-border bg-border lg:grid-cols-4"
    >
      <div v-for="(metric, index) in metrics" :key="metric.title" class="flex min-w-0 flex-col bg-card px-3 py-2 sm:p-4 xl:py-2">
        <dt class="text-sm font-medium text-muted-foreground">{{ metric.title }}</dt>
        <dd
          class="flex min-h-7 min-w-0 items-center break-words font-mono text-xl font-semibold sm:text-2xl tabular-nums"
          :class="{ 'text-accent-data-foreground': index === 0 }"
        >
          <UiSkeleton v-if="pending" class="h-6 w-24 motion-reduce:animate-none" />
          <template v-else>
            <template v-if="metric.value != null">
              <span>{{ number.format(metric.value) }}{{ metric.unit }}</span>
            </template>
            <template v-else>
              <span aria-hidden="true">—</span>
              <span class="sr-only">暂无数据</span>
            </template>
          </template>
        </dd>
        <dd class="text-xs leading-normal text-muted-foreground">{{ metric.note }}</dd>
      </div>
    </dl>

    <div v-if="pending" role="status" class="space-y-4">
      <span class="sr-only">正在加载看板数据</span>
      <UiSkeleton class="h-56" />
      <div class="grid gap-4 lg:grid-cols-2">
        <UiSkeleton class="h-40" />
        <UiSkeleton class="h-40" />
      </div>
    </div>
    <template v-else-if="snapshot">
      <VisitChart :hours="snapshot.hours" />

      <div class="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <DistributionCard
          compact
          title="浏览器分布"
          :icon="RiGlobalLine"
          note="按快照的浏览器分类统计"
          :rows="snapshot.browsers"
        />
        <DistributionCard
          compact
          :show-detail="false"
          title="HTTP 请求方法分布"
          :icon="RiTerminalBoxLine"
          note="按请求次数计算占比"
          :rows="snapshot.methods"
        />
        <section
          v-if="snapshot.countries.length || snapshot.otherSources.length || snapshot.missingInternalBreakdown"
          aria-label="地域与内网来源"
          class="grid min-w-0 content-start gap-3 sm:col-span-2 xl:col-span-1"
        >
          <DistributionCard
            v-if="snapshot.countries.length"
            compact
            title="国家 / 地区分布"
            :icon="RiGlobalLine"
            note="占快照总访问量（含内网）"
            :rows="snapshot.countries"
            :total-visits="snapshot.visits"
          />
          <DistributionCard
            v-if="snapshot.otherSources.length"
            compact
            title="内网及未定位来源"
            :icon="RiGlobalLine"
            note="占快照总访问量（含内网）"
            :rows="snapshot.otherSources"
            :total-visits="snapshot.visits"
          />
          <p v-if="snapshot.missingInternalBreakdown" class="text-sm text-muted-foreground">
            {{ snapshot.countries.length ? '快照未单列内网访问量。' : '快照未提供可定位的国家或地区，也未单列内网访问量。' }}
            <RouterLink to="/console/logs" class="text-primary underline underline-offset-4">查看扩展日志中的 IP 地理分布</RouterLink>
          </p>
        </section>
      </div>

      <UiCard class="min-w-0 gap-1 py-1.5">
        <UiCardHeader class="px-4">
          <h2 class="text-sm font-semibold">热门访问路径 Top 10</h2>
        </UiCardHeader>
        <UiCardContent class="px-4">
          <UiTable v-if="snapshot.pages.length" class="text-xs leading-normal max-sm:block">
            <UiTableCaption class="sr-only">当前分析快照中的热门访问路径</UiTableCaption>
            <UiTableHeader class="max-sm:sr-only">
              <UiTableRow class="bg-muted/50">
                <UiTableHead class="h-6 w-12 py-0.5">序号</UiTableHead>
                <UiTableHead class="h-6 py-0.5">API 请求路径</UiTableHead>
                <UiTableHead class="h-6 py-0.5 text-right">访问次数</UiTableHead>
                <UiTableHead class="h-6 py-0.5 text-right">占快照总访问量</UiTableHead>
              </UiTableRow>
            </UiTableHeader>
            <UiTableBody class="max-sm:block">
              <UiTableRow v-for="(row, index) in snapshot.pages" :key="row.label" class="max-sm:grid max-sm:grid-cols-[auto_1fr_auto] max-sm:gap-x-2 max-sm:py-1.5">
                <UiTableCell class="py-0.5 font-mono tabular-nums text-muted-foreground max-sm:row-span-2 max-sm:px-0">
                  {{ String(index + 1).padStart(2, '0') }}
                </UiTableCell>
                <UiTableCell class="py-0.5 whitespace-normal wrap-anywhere font-mono font-medium max-sm:col-span-2 max-sm:px-0">
                  {{ row.label }}
                </UiTableCell>
                <UiTableCell class="py-0.5 text-right font-mono tabular-nums max-sm:px-0 max-sm:text-left">
                  {{ number.format(row.count) }}<span class="sm:hidden"> 次访问</span>
                </UiTableCell>
                <UiTableCell class="py-0.5 text-right font-mono tabular-nums text-muted-foreground max-sm:px-0">
                  <span class="sm:hidden">占快照 </span>{{ formatPercentage(visitShare(row.count, snapshot.visits)) }}
                </UiTableCell>
              </UiTableRow>
            </UiTableBody>
          </UiTable>
          <p v-else class="py-8 text-center text-sm text-muted-foreground">暂无访问路径数据</p>
        </UiCardContent>
      </UiCard>
    </template>
  </section>
</template>
