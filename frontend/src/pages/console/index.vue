<script setup lang="ts">
import { RiArrowRightSLine, RiBarChartGroupedLine, RiFileEditLine, RiRefreshLine, RiTimeLine } from '@remixicon/vue'
import { computed, onMounted, ref, shallowRef } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { getUserRole, getUserPrivateInformation } from '@/api/auth/auth'
import { getDashboardStats } from '@/api/log/accesslog'
import { listResumes } from '@/api/resume/resume'
import { recentResume } from '@/lib/workbench'
import { useSession } from '@/composables/useSession'
import { dashboardSnapshot, peakVisits, snapshotScope, snapshotTime } from '@/lib/dashboard'
import { menuIcon } from '@/lib/menu-icons'
import { findMenu, menuShortcuts } from '@/lib/session'
import { accessSnapshot, roleStatus, settingsFailure } from '@/lib/settings'

type State = 'loading' | 'ready' | 'error' | 'forbidden'
const { state: session, capture, owns } = useSession()
const router = useRouter()
const shortcuts = computed(() => menuShortcuts(session.value.menus)
  .filter(({ path }) => !['/console/profile', '/console/dashboard', '/resumes', '/recruitment'].includes(path) && !router.resolve({ path }).meta.placeholder))
const resume = shallowRef<ReturnType<typeof recentResume>>(null)
const resumeState = ref<State>('loading')
const canViewDashboard = computed(() =>
  Boolean(findMenu(session.value.menus, '/console/dashboard')),
)
const canViewProfile = computed(() => Boolean(findMenu(session.value.menus, '/console/profile')))
const snapshot = shallowRef<ReturnType<typeof dashboardSnapshot>>(null)
const access = shallowRef<ReturnType<typeof accessSnapshot> | null>(null)
const statsState = ref<State>('loading')
const currentRole = computed(() => roleStatus(access.value?.status ?? null))
const accessState = ref<State>('loading')
const pending = computed(() => resumeState.value === 'loading' || statsState.value === 'loading' || accessState.value === 'loading')
const number = new Intl.NumberFormat('zh-CN')
const metrics = computed(() => {
  const data = snapshot.value
  const peak = data && peakVisits(data.hours)
  const peakHour = data?.hours.find(({ count }) => count === peak)
  return [
    { title: '总访问量', value: data?.visits, description: '配置日志目录内的 API 请求' },
    { title: '独立访客', value: data?.visitors, description: '按 IP 去重' },
    {
      title: '全快照峰值小时',
      value: peak,
      unit: '次',
      description: peakHour ? `${peakHour.label}:00（记录时区未知）` : '该小时访问次数',
    },
  ]
})

async function loadResume() {
  const owner = capture()
  resumeState.value = 'loading'
  resume.value = null
  try {
    const rows = await listResumes()
    if (!owns(owner)) {
      resumeState.value = 'forbidden'
      return
    }
    resume.value = recentResume(rows, session.value.user?.id)
    resumeState.value = 'ready'
  } catch (error) {
    resumeState.value = settingsFailure(error)
  }
}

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
  return Promise.all([loadResume(), loadStats(), loadAccess()])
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
  <section class="flex min-w-0 flex-col gap-4 md:gap-5" aria-labelledby="workbench-title">
    <header class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <h1 id="workbench-title" class="min-w-0 flex-1 break-words text-2xl font-semibold tracking-tight">
        欢迎回来<span v-if="session.user?.name">，{{ session.user.name }}</span>
      </h1>
      <UiButton variant="ghost" size="icon-sm" :aria-disabled="pending" :aria-busy="pending" aria-label="刷新工作台概览" title="刷新工作台概览" @click="refresh">
        <RiRefreshLine
          :class="{ 'motion-safe:animate-spin': pending }"
          aria-hidden="true"
        />
      </UiButton>
    </header>

    <UiCard role="group" aria-label="简历与招聘" class="grid min-w-0 gap-0 py-0 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <section class="flex min-h-44 min-w-0 flex-col items-start gap-3 p-5" aria-labelledby="resume-title" :aria-busy="resumeState === 'loading'">
        <h2 id="resume-title" class="flex items-center gap-2 font-medium text-muted-foreground">
          <RiFileEditLine class="size-5" aria-hidden="true" />
          最近更新的简历
        </h2>
        <p v-if="resumeState === 'loading'" role="status" class="text-muted-foreground">正在读取简历…</p>
        <p v-else-if="resumeState === 'forbidden'" role="status">当前账号无权读取简历。</p>
        <p v-else-if="resumeState === 'error'" role="alert" class="text-destructive">暂时无法读取简历。</p>
        <div v-else-if="resume" class="w-full space-y-1">
          <p class="line-clamp-2 break-all text-xl font-semibold" :title="resume.title">{{ resume.title || '未命名简历' }}</p>
          <p class="text-xs tabular-nums text-muted-foreground">{{ resume.time === '—' ? '更新时间未知' : resume.time }}</p>
        </div>
        <p v-else class="text-muted-foreground">还没有简历，可在「我的简历」中新建。</p>
        <div v-if="resumeState !== 'forbidden'" class="mt-auto flex flex-wrap items-center gap-2">
          <UiButton v-if="resume" as-child>
            <RouterLink :to="`/resumes/${resume.id}/edit`">继续编辑<RiArrowRightSLine aria-hidden="true" /></RouterLink>
          </UiButton>
          <UiButton v-else-if="resumeState === 'error'" variant="outline" @click="loadResume">重试简历</UiButton>
          <UiButton :variant="resumeState === 'ready' && !resume ? 'default' : 'ghost'" as-child>
            <RouterLink to="/resumes">我的简历</RouterLink>
          </UiButton>
        </div>
      </section>
      <section class="flex min-w-0 flex-col items-start gap-3 border-t p-5 md:border-t-0 md:border-l" aria-labelledby="recruitment-title">
        <h2 id="recruitment-title" class="flex items-center gap-2 text-base font-semibold">
          <RiBarChartGroupedLine class="size-5" aria-hidden="true" />
          招聘分析
        </h2>
        <p class="max-w-xs text-sm leading-6 text-muted-foreground">按城市和职位比较薪资、学历与经验分布。</p>
        <UiButton variant="outline" class="mt-auto" as-child>
          <RouterLink to="/recruitment">选择城市与职位<RiArrowRightSLine aria-hidden="true" /></RouterLink>
        </UiButton>
      </section>
    </UiCard>

    <UiCard
      v-if="canViewDashboard"
      class="min-w-0 gap-3 py-4"
      role="region"
      aria-labelledby="overview-title"
      :aria-busy="canViewDashboard && statsState === 'loading'"
    >
      <UiCardHeader class="flex flex-wrap items-center justify-between gap-2 px-4">
        <h2 id="overview-title" class="text-base font-semibold">日志访问概览</h2>
        <UiButton variant="outline" size="sm" as-child>
          <RouterLink to="/console/dashboard">
            进入数据看板
            <RiArrowRightSLine class="size-4" aria-hidden="true" />
          </RouterLink>
        </UiButton>
      </UiCardHeader>
      <UiCardContent class="px-4">
        <p v-if="statsState === 'forbidden'" role="status" class="border-t pt-3 text-sm text-muted-foreground">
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
          <dl class="grid gap-2 border-t py-2 sm:grid-cols-3 sm:gap-0 sm:py-4">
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
                    {{ number.format(metric.value) }}
                    <span v-if="metric.unit" class="text-xs font-normal text-muted-foreground">{{ metric.unit }}</span>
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
              <RiTimeLine class="size-4" aria-hidden="true" />
              快照生成时间
              <time :datetime="snapshot.generatedAt" :title="snapshot.generatedAt" class="break-all font-mono tabular-nums">{{ snapshotTime(snapshot.generatedAt) }}</time>
              <span>数据截止时间未知</span>
            </p>
            <p class="min-w-0">{{ snapshotScope }}</p>
          </div>
        </template>
      </UiCardContent>
    </UiCard>

    <section class="min-w-0 divide-y border bg-card px-4 text-sm" aria-label="账号与授权">
      <nav
        v-if="shortcuts.length || !canViewDashboard"
        aria-labelledby="shortcuts-title"
        class="flex flex-wrap items-center gap-x-3 gap-y-1 py-2"
        :class="{ 'lg:group-has-[[data-slot=sidebar][data-state=expanded]]/sidebar-wrapper:hidden': shortcuts.length }"
      >
        <h2 id="shortcuts-title" class="font-medium text-muted-foreground">授权快捷入口</h2>
        <p v-if="!shortcuts.length" class="text-xs text-muted-foreground">当前账号暂无可用的授权快捷入口。</p>
        <UiButton v-for="item in shortcuts" :key="item.path" variant="ghost" size="sm" class="max-w-full" as-child>
          <RouterLink :to="item.path">
            <component :is="menuIcon(item.path, item.icon)" aria-hidden="true" />
            <span class="truncate">{{ item.title }}</span>
          </RouterLink>
        </UiButton>
      </nav>
      <div class="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 py-2" :aria-busy="accessState === 'loading'">
        <h2 class="font-medium text-muted-foreground">当前角色</h2>
        <span v-if="accessState === 'loading'" role="status">正在读取角色信息…</span>
        <template v-else-if="accessState !== 'ready'">
          <span role="alert" class="text-destructive">{{ accessState === 'forbidden' ? '当前账号无权读取角色信息' : '角色信息读取失败' }}</span>
          <UiButton variant="outline" size="sm" @click="loadAccess">重试角色信息</UiButton>
        </template>
        <template v-else-if="access">
          <span class="break-all font-medium">{{ access.name }}</span>
          <StatusBadge :tone="currentRole.tone">{{ currentRole.label }}</StatusBadge>
          <span class="tabular-nums text-muted-foreground">{{ number.format(access.permissions.length) }} 项权限</span>
        </template>
        <UiButton v-if="canViewProfile" variant="ghost" size="sm" class="ml-auto" as-child>
          <RouterLink to="/console/profile">查看权限明细<RiArrowRightSLine aria-hidden="true" /></RouterLink>
        </UiButton>
      </div>
      <p v-if="!canViewDashboard" class="py-2 text-xs text-muted-foreground">当前账号未获数据看板权限。如需访问，请联系管理员。</p>
    </section>
  </section>
</template>
