<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { HugeiconsIcon } from '@hugeicons/vue'
import { ArrowRight01Icon, Clock01Icon, RefreshIcon } from '@hugeicons/core-free-icons'
import { getUserRole, getUserPrivateInformation } from '@/api/auth/auth'
import { getDashboardStats } from '@/api/log/accesslog'
import { useSession } from '@/composables/useSession'
import { dashboardSnapshot, peakVisits, snapshotScope, snapshotTime } from '@/lib/dashboard'
import { menuIcon } from '@/lib/menu-icons'
import { findMenu, menuShortcuts } from '@/lib/session'
import { accessSnapshot, roleStatus, settingsFailure } from '@/lib/settings'

type State = 'loading' | 'ready' | 'error' | 'forbidden'
const { state: session } = useSession()
const router = useRouter()
const shortcuts = computed(() => menuShortcuts(session.value.menus)
  .filter(({ path }) => path !== '/console/profile' && !router.resolve({ path }).meta.placeholder))
const workspace = [
  { path: '/resumes', title: '我的简历' },
  { path: '/recruitment', title: '招聘分析', icon: 'ChartHistogramIcon' },
]
const canViewDashboard = computed(() =>
  Boolean(findMenu(session.value.menus, '/console/dashboard')),
)
const canViewProfile = computed(() => Boolean(findMenu(session.value.menus, '/console/profile')))
const snapshot = shallowRef<ReturnType<typeof dashboardSnapshot>>(null)
const access = shallowRef<ReturnType<typeof accessSnapshot> | null>(null)
const statsState = ref<State>('loading')
const currentRole = computed(() => roleStatus(access.value?.status ?? null))
const accessState = ref<State>('loading')
const pending = computed(() => statsState.value === 'loading' || accessState.value === 'loading')
const number = new Intl.NumberFormat('zh-CN')
const shortcutDescriptions: Record<string, string> = {
  '/console/dashboard': '受保护 API 快照',
  '/console/logs': '访问热力与星期规律',
  '/console/users': '查看并管理系统用户',
  '/console/roles': '管理角色与访问授权',
  '/console/menus': '维护菜单与路由',
  '/console/settings': '账户入口与服务状态',
}
const metrics = computed(() => {
  const data = snapshot.value
  const peak = data && peakVisits(data.hours)
  const peakHour = data?.hours.find(({ count }) => count === peak)
  return [
    { title: '总访问量', value: data?.visits, description: '配置日志目录内的 API 请求' },
    { title: '独立访客', value: data?.visitors, description: '按 IP 去重' },
    {
      title: '快照内峰值小时',
      value: peak,
      hour: peakHour?.label.slice(11),
      description: '该小时访问次数',
    },
  ]
})

async function loadStats() {
  snapshot.value = null
  if (!canViewDashboard.value) {
    statsState.value = 'forbidden'
    return
  }
  statsState.value = 'loading'
  try {
    snapshot.value = dashboardSnapshot(await getDashboardStats())
    statsState.value = 'ready'
  } catch (error) {
    statsState.value = settingsFailure(error)
  }
}
async function loadAccess() {
  accessState.value = 'loading'
  access.value = null
  try {
    const [role, permissions] = await Promise.all([getUserRole(), getUserPrivateInformation()])
    access.value = accessSnapshot(role, permissions)
    accessState.value = 'ready'
  } catch (error) {
    accessState.value = settingsFailure(error)
  }
}
function loadOverview() {
  return Promise.all([loadStats(), loadAccess()])
}

function refreshStats() {
  if (statsState.value === 'loading') return
  return loadStats()
}

function refresh() {
  if (pending.value) return
  return loadOverview()
}

onMounted(loadOverview)
</script>

<template>
  <section class="flex min-w-0 flex-col gap-3" aria-labelledby="workbench-title">
    <header class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div class="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 id="workbench-title" class="min-w-0 break-words text-2xl font-semibold tracking-tight">
          欢迎回来<span v-if="session.user?.name">，{{ session.user.name }}</span>
        </h1>
        <p class="text-xs text-muted-foreground">工作入口、日志概览与当前授权状态。</p>
        <UiBadge v-if="access" variant="secondary" class="max-w-full break-all font-mono">
          {{ access.name }}
        </UiBadge>
      </div>
      <UiButton variant="ghost" size="icon-sm" :aria-disabled="pending" :aria-busy="pending" aria-label="刷新全部" title="刷新全部" @click="refresh">
        <HugeiconsIcon
          :icon="RefreshIcon"
          :class="{ 'motion-safe:animate-spin': pending }"
          aria-hidden="true"
        />
      </UiButton>
    </header>

    <nav aria-label="工作空间" class="flex flex-wrap gap-2">
      <UiButton v-for="item in workspace" :key="item.path" variant="outline" size="sm" class="bg-card" as-child>
        <RouterLink :to="item.path">
          <HugeiconsIcon :icon="menuIcon(item.path, item.icon)" class="size-4" aria-hidden="true" />
          {{ item.title }}
        </RouterLink>
      </UiButton>
    </nav>

    <UiCard
      class="min-w-0 gap-2 py-3"
      role="region"
      aria-labelledby="overview-title"
      :aria-busy="canViewDashboard && statsState === 'loading'"
    >
      <UiCardHeader class="flex flex-wrap items-center justify-between gap-2 px-4">
        <h2 id="overview-title" class="text-sm font-semibold">日志访问概览</h2>
        <div v-if="canViewDashboard" class="flex flex-wrap gap-1">
          <UiButton variant="ghost" size="icon-sm" :aria-disabled="statsState === 'loading'" :aria-busy="statsState === 'loading'" aria-label="刷新概览" title="刷新概览" @click="refreshStats">
            <HugeiconsIcon :icon="RefreshIcon" aria-hidden="true" />
          </UiButton>
          <UiButton variant="secondary" size="sm" as-child>
            <RouterLink to="/console/dashboard">
              进入数据看板
              <HugeiconsIcon :icon="ArrowRight01Icon" class="size-4" aria-hidden="true" />
            </RouterLink>
          </UiButton>
        </div>
      </UiCardHeader>
      <UiCardContent class="px-4">
        <p v-if="!canViewDashboard" class="border-t pt-3 text-sm text-muted-foreground">
          当前账号未获数据看板权限，日志概览尚未开放。请联系管理员确认权限。
        </p>
        <p v-else-if="statsState === 'forbidden'" role="status" class="border-t pt-3 text-sm text-muted-foreground">
          当前账号无权读取日志概览，请联系管理员确认权限。
        </p>
        <UiAlert v-else-if="statsState === 'error'" variant="destructive" role="alert">
          <UiAlertTitle>日志概览读取失败</UiAlertTitle>
          <UiAlertDescription>请检查服务连接后重试。</UiAlertDescription>
          <UiButton variant="outline" size="sm" class="mt-2 justify-self-start" @click="refreshStats">
            重试日志概览
          </UiButton>
        </UiAlert>
        <template v-else>
          <dl class="grid gap-2 border-t py-2 sm:grid-cols-3 sm:gap-0">
            <div
              v-for="(metric, index) in metrics"
              :key="metric.title"
              class="min-w-0 space-y-0.5 border-b pb-2 last:border-b-0 last:pb-0 sm:border-b-0 sm:pb-0 sm:not-first:border-l sm:not-first:pl-3 sm:not-last:pr-3"
            >
              <dt class="text-xs text-muted-foreground">{{ metric.title }}</dt>
              <dd>
                <UiSkeleton v-if="statsState === 'loading'" class="my-0.5 h-7 w-24 max-w-full" />
                <span
                  v-else
                  class="break-words font-mono text-2xl font-semibold tabular-nums"
                  :class="{ 'text-accent-data-foreground': index === 0 }"
                >
                  <template v-if="metric.value != null">
                    <template v-if="metric.hour">{{ metric.hour }}:00 · </template>{{ number.format(metric.value) }}
                    <span v-if="metric.hour" class="text-xs font-normal text-muted-foreground">次</span>
                  </template>
                  <template v-else>—</template>
                </span>
              </dd>
              <dd class="text-xs text-muted-foreground">{{ metric.description }}</dd>
            </div>
          </dl>
          <p v-if="statsState === 'loading'" role="status" class="sr-only">正在读取日志快照…</p>
          <p v-else-if="!snapshot" role="status" class="border-t pt-2 text-sm text-muted-foreground">
            暂无可用的分析快照，请在快照生成后刷新概览。
          </p>
          <div v-else class="flex flex-wrap items-center gap-x-3 gap-y-1 border-t pt-2 text-xs text-muted-foreground">
            <p class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <HugeiconsIcon :icon="Clock01Icon" class="size-4" aria-hidden="true" />
              快照时间
              <time :datetime="snapshot.generatedAt" :title="snapshot.generatedAt" class="break-all font-mono tabular-nums">{{ snapshotTime(snapshot.generatedAt) }}</time>
            </p>
            <p class="min-w-0">{{ snapshotScope }}</p>
          </div>
        </template>
      </UiCardContent>
    </UiCard>

    <section class="min-w-0 space-y-2" aria-labelledby="shortcuts-title">
      <h2 id="shortcuts-title" class="text-sm font-semibold">授权快捷入口</h2>
      <UiCard v-if="!shortcuts.length" class="gap-2 py-2">
        <UiCardContent class="px-4 text-sm text-muted-foreground">
          当前账号暂无可用的授权快捷入口。
        </UiCardContent>
      </UiCard>
      <div v-else class="grid min-w-0 grid-cols-2 items-stretch gap-2 md:grid-cols-3 lg:grid-cols-5">
        <UiButton
          v-for="item in shortcuts"
          :key="item.path"
          variant="outline"
          class="h-full min-h-16 min-w-0 justify-start whitespace-normal border-border bg-card p-2.5 text-left"
          as-child
        >
          <RouterLink :to="item.path">
            <span class="flex w-full min-w-0 flex-col gap-1">
              <span class="flex min-w-0 items-center gap-1.5">
                <HugeiconsIcon :icon="menuIcon(item.path, item.icon)" class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span class="min-w-0 truncate font-semibold">{{ item.title }}</span>
              </span>
              <span
                v-if="shortcutDescriptions[item.path]"
                :title="shortcutDescriptions[item.path]"
                class="block w-full truncate text-xs font-normal text-muted-foreground"
              >
                {{ shortcutDescriptions[item.path] }}
              </span>
            </span>
          </RouterLink>
        </UiButton>
      </div>
    </section>

    <UiCard class="min-w-0 gap-2 py-3" :aria-busy="accessState === 'loading'">
      <UiCardHeader class="flex flex-wrap items-center justify-between gap-2 px-4">
        <h2 class="text-sm font-semibold">当前角色与权限概览</h2>
        <UiButton v-if="canViewProfile" variant="ghost" size="sm" as-child>
          <RouterLink to="/console/profile">
            查看权限明细
            <HugeiconsIcon :icon="ArrowRight01Icon" class="size-4" aria-hidden="true" />
          </RouterLink>
        </UiButton>
      </UiCardHeader>
      <UiCardContent class="px-4">
        <div v-if="accessState === 'loading'" role="status" class="min-h-16 space-y-2">
          <span class="sr-only">正在读取角色信息</span>
          <UiSkeleton class="h-4 w-36" />
          <UiSkeleton class="h-3 w-3/4" />
          <UiSkeleton class="h-3 w-20" />
        </div>
        <UiAlert v-else-if="accessState !== 'ready'" variant="destructive" role="alert">
          <UiAlertTitle>
            {{ accessState === 'forbidden' ? '当前账号无权读取角色信息' : '角色信息读取失败' }}
          </UiAlertTitle>
          <UiAlertDescription>请重新读取角色与权限。</UiAlertDescription>
          <UiButton variant="outline" size="sm" class="mt-2 justify-self-start" @click="loadAccess">
            重试角色信息
          </UiButton>
        </UiAlert>
        <div v-else-if="access" class="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.8fr)]">
          <div class="min-w-0 space-y-1">
            <div class="flex flex-wrap items-center gap-2">
              <p class="min-w-0 break-all font-mono text-sm font-semibold">{{ access.name }}</p>
              <StatusBadge :tone="currentRole.tone">{{ currentRole.label }}</StatusBadge>
            </div>
            <p class="line-clamp-2 whitespace-pre-wrap break-words text-xs text-muted-foreground">{{ access.remark || '暂无角色备注' }}</p>
          </div>
          <div class="min-w-0 space-y-1 border-t pt-2 md:border-l md:border-t-0 md:pl-4 md:pt-0">
            <p class="text-xs font-medium">
              <span class="mr-1 font-mono text-2xl font-semibold tabular-nums">{{ number.format(access.permissions.length) }}</span>
              项权限
            </p>
            <p v-if="access.permissions.length" class="text-xs leading-5 text-muted-foreground">
              已按角色授予对应菜单与操作权限。需要逐项核随时，请打开权限明细。
            </p>
            <p v-else role="status" class="text-sm text-muted-foreground">尚未分配权限。</p>
          </div>
        </div>
      </UiCardContent>
    </UiCard>
  </section>
</template>
