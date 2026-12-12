<script setup lang="ts">
import { RiArrowRightSLine, RiComputerLine, RiMoonLine, RiRefreshLine, RiServerLine, RiSunLine } from '@remixicon/vue'
import { useEventListener, useMediaQuery, useResizeObserver } from '@vueuse/core'
import { computed, onMounted, ref, shallowRef, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { checkServiceHealth } from '@/api/log/accesslog'
import { useSession } from '@/composables/useSession'
import { useTheme } from '@/composables/useTheme'
import { healthSnapshot, settingsFailure } from '@/lib/settings'
import { findMenu } from '@/lib/session'

const route = useRoute()
const { state: session } = useSession()
const canViewProfile = computed(() => Boolean(findMenu(session.value.menus, '/console/profile')))
const sections = [
  { hash: '#account-access', label: '账户与访问' },
  { hash: '#service-status', label: '服务状态' },
  { hash: '#appearance', label: '界面显示偏好' },
]

const settings = ref<HTMLElement>()
const navigation = ref<HTMLElement>()
const narrow = useMediaQuery('(width < 64rem)')
const spansScreens = ref(false)
const showNavigation = computed(() => narrow.value || spansScreens.value)

function measureSettings() {
  const page = settings.value
  if (!page) return
  // Exclude the navigation itself so showing it cannot keep the page overflowing.
  const extra = navigation.value
    ? navigation.value.offsetHeight + parseFloat(getComputedStyle(page).rowGap)
    : 0
  spansScreens.value = page.getBoundingClientRect().bottom + window.scrollY - extra > window.innerHeight
}

useResizeObserver(settings, measureSettings)
useEventListener('resize', measureSettings)

const themeOptions = [
  { value: 'light', label: '浅色', icon: RiSunLine },
  { value: 'dark', label: '深色', icon: RiMoonLine },
  { value: 'system', label: '跟随系统', icon: RiComputerLine },
] as const

const { mode: themeMode, setMode, storageUnavailable } = useTheme()
const savedThemeMode = ref('')
watch(themeMode, () => { savedThemeMode.value = '' }, { flush: 'sync' })

function updateThemeMode(mode: unknown) {
  const option = themeOptions.find(option => option.value === mode)
  if (!option || option.value === themeMode.value) return
  setMode(option.value)
  savedThemeMode.value = option.label
}

function focusSection(hash: string) {
  if (!sections.some(section => section.hash === hash)) return
  document.getElementById(hash.slice(1))?.focus()
}

watch(() => route.hash, focusSection, { flush: 'post' })

type State = 'loading' | 'ready' | 'error' | 'forbidden'
const health = shallowRef<ReturnType<typeof healthSnapshot> | null>(null)
const healthState = ref<State>('loading')
const dateTime = new Intl.DateTimeFormat('zh-CN', {
  dateStyle: 'medium',
  timeStyle: 'medium',
})

async function loadHealth() {
  healthState.value = 'loading'
  health.value = null
  try {
    health.value = healthSnapshot(await checkServiceHealth())
    healthState.value = 'ready'
  } catch (error) {
    healthState.value = settingsFailure(error)
  }
}

function checkHealth() {
  if (healthState.value === 'loading') return
  return loadHealth()
}

onMounted(() => {
  focusSection(route.hash)
  return loadHealth()
})
</script>

<template>
  <section ref="settings" class="flex min-w-0 flex-col gap-5" aria-labelledby="settings-title">
    <h1 id="settings-title" class="text-2xl font-semibold tracking-tight">系统设置</h1>
    <nav v-if="showNavigation" ref="navigation" aria-label="设置分区" class="flex flex-wrap items-center gap-1 border-b pb-2">
      <span class="hidden text-sm text-muted-foreground lg:inline">跳至</span>
      <RouterLink
        v-for="section in sections"
        :key="section.hash"
        :to="{ hash: section.hash }"
        :aria-current-value="route.hash === section.hash ? 'location' : 'false'"
        class="inline-flex min-h-10 items-center rounded-md px-2.5 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring aria-[current=location]:bg-accent aria-[current=location]:text-accent-foreground"
      >
        {{ section.label }}
      </RouterLink>
    </nav>

    <section
      id="account-access"
      :tabindex="showNavigation ? -1 : 0"
      class="scroll-mt-6 rounded-lg focus-visible:outline-2 focus-visible:outline-ring"
      aria-labelledby="account-access-title"
    >
      <UiCard class="flex-row flex-wrap items-center justify-between gap-4 p-5">
        <div class="min-w-0 space-y-1">
          <h2 id="account-access-title" class="text-base font-semibold">账户与访问</h2>
          <p class="text-sm text-muted-foreground">
            {{ canViewProfile ? '查看账号资料、关联角色与当前权限。' : '当前账号尚未获授权访问个人中心，请联系管理员。' }}
          </p>
        </div>
        <UiButton v-if="canViewProfile" variant="outline" as-child>
          <RouterLink to="/console/profile">
            前往个人中心
            <RiArrowRightSLine class="size-4" aria-hidden="true" />
          </RouterLink>
        </UiButton>
      </UiCard>
    </section>

    <div class="grid min-w-0 items-stretch gap-5 lg:grid-cols-2">
      <section
        id="service-status"
        :tabindex="showNavigation ? -1 : 0"
        class="h-full scroll-mt-6 rounded-lg focus-visible:outline-2 focus-visible:outline-ring"
        aria-labelledby="service-status-title"
      >
        <UiCard class="h-full gap-4 py-5" :aria-busy="healthState === 'loading'">
          <UiCardHeader class="gap-1 px-5">
            <h2 id="service-status-title" class="text-base font-semibold">服务状态</h2>
            <p class="text-sm text-muted-foreground">检查网关能否连接到日志服务。</p>
          </UiCardHeader>
          <UiCardContent class="flex flex-1 flex-col gap-4 px-5">
            <div class="flex flex-wrap items-center justify-between gap-2 border-t pt-2">
              <div class="flex min-w-0 items-center gap-2">
                <RiServerLine class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div class="min-w-0">
                  <h3 class="text-sm font-semibold">日志服务</h3>
                  <p class="text-xs text-muted-foreground">Spark</p>
                </div>
              </div>
              <UiButton size="sm" variant="outline" :aria-disabled="healthState === 'loading'" @click="checkHealth">
                <RiRefreshLine
                  class="size-4"
                  :class="{ 'motion-safe:animate-spin': healthState === 'loading' }"
                  aria-hidden="true"
                />
                {{ healthState === 'loading' ? '正在检查…' : '重新检查' }}
              </UiButton>
            </div>

            <div v-if="healthState === 'loading'" role="status" class="flex flex-col gap-1">
              <span class="sr-only">正在检查日志服务连接</span>
              <UiSkeleton class="h-5 w-24" />
              <UiSkeleton class="h-4 w-56 max-w-full" />
            </div>
            <UiAlert v-else-if="healthState !== 'ready'" variant="destructive" role="alert">
              <UiAlertTitle>
                {{ healthState === 'forbidden' ? '当前账号无权检查服务状态' : '服务检查失败' }}
              </UiAlertTitle>
              <UiAlertDescription>
                {{ healthState === 'forbidden' ? '请联系管理员确认访问权限。' : '本次请求未取得有效结果，请重新检查。' }}
              </UiAlertDescription>
              <UiButton v-if="healthState === 'error'" variant="outline" size="sm" class="mt-2" @click="checkHealth">
                重试
              </UiButton>
            </UiAlert>
            <div v-else-if="health" role="status" class="space-y-1">
              <div class="flex flex-wrap items-center gap-2">
                <StatusBadge :tone="health.connected ? 'success' : 'warning'">
                  {{ health.connected ? '连接正常' : '连接降级' }}
                </StatusBadge>
                <span class="text-xs text-muted-foreground">{{ health.connected ? '网关与日志服务均正常' : '日志服务当前不可用' }}</span>
              </div>
              <p class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                检查时间（本地）
                <time class="font-mono tabular-nums text-foreground" :datetime="new Date(health.checkedAt).toISOString()">
                  {{ dateTime.format(health.checkedAt) }}
                </time>
              </p>
            </div>
            <p class="mt-auto border-t pt-2 text-xs leading-normal text-muted-foreground">
              此检查不包含招聘服务，也无法判断日志数据是否为最新。
            </p>
          </UiCardContent>
        </UiCard>
      </section>

      <section
        id="appearance"
        :tabindex="showNavigation ? -1 : 0"
        class="h-full scroll-mt-6 rounded-lg focus-visible:outline-2 focus-visible:outline-ring"
        aria-labelledby="appearance-title"
      >
        <UiCard class="h-full gap-4 py-5">
          <UiCardHeader class="gap-1 px-5">
            <h2 id="appearance-title" class="text-base font-semibold">界面显示偏好</h2>
            <p class="text-sm text-muted-foreground">选择后立即生效，仅保存到当前浏览器。</p>
          </UiCardHeader>
          <UiCardContent class="flex flex-1 flex-col px-5">
            <p v-if="storageUnavailable" role="status" class="text-sm text-muted-foreground">
              当前浏览器无法保存外观偏好，本次调整仍会生效。
            </p>
            <UiRadioGroup
              :model-value="themeMode"
              @update:model-value="updateThemeMode"
              aria-label="外观模式"
              class="grid grid-cols-3 gap-2"
            >
              <label
                v-for="option in themeOptions"
                :key="option.value"
                class="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-2 rounded-md border p-2 text-sm"
                :class="themeMode === option.value ? 'border-primary bg-accent text-accent-foreground' : 'border-border'"
              >
                <component :is="option.icon" class="size-5" aria-hidden="true" />
                {{ option.label }}
                <UiRadioGroupItem :value="option.value" />
              </label>
            </UiRadioGroup>
            <p role="status" class="mt-2 min-h-4 text-xs text-muted-foreground">{{ savedThemeMode ? `外观偏好已更新 · ${savedThemeMode}` : '' }}</p>
          </UiCardContent>
        </UiCard>
      </section>
    </div>
  </section>
</template>
