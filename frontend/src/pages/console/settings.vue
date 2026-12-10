<script setup lang="ts">
import { RiArrowRightSLine, RiInformationLine, RiRefreshLine, RiServerLine } from '@remixicon/vue'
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
const themeOptions = [
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' },
  { value: 'system', label: '跟随系统' },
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
  if (!['#account-access', '#service-status', '#appearance'].includes(hash)) return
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
  <section class="flex min-w-0 flex-col gap-3" aria-labelledby="settings-title">
    <header class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <h1 id="settings-title" class="text-2xl font-semibold tracking-tight">系统设置</h1>
      <p class="text-xs text-muted-foreground">查看账户入口与 Spark 日志服务的连通性。</p>
    </header>

    <div class="grid min-w-0 gap-3">
      <div class="min-w-0 space-y-3">
        <section
          id="account-access"
          tabindex="-1"
          class="scroll-mt-6 rounded-lg focus-visible:outline-2 focus-visible:outline-ring"
          aria-labelledby="account-access-title"
        >
          <UiCard class="gap-2 py-3">
            <UiCardHeader class="flex flex-wrap items-center justify-between gap-2 px-4">
              <div class="min-w-0">
                <h2 id="account-access-title" class="text-sm font-semibold">账户与访问</h2>
                <p class="text-xs text-muted-foreground">在个人中心查看账号资料、关联角色与当前访问权限。</p>
              </div>
              <UiButton v-if="canViewProfile" variant="outline" size="sm" as-child>
                <RouterLink to="/console/profile">
                  前往个人中心
                  <RiArrowRightSLine class="size-4" aria-hidden="true" />
                </RouterLink>
              </UiButton>
            </UiCardHeader>
            <UiCardContent class="px-4">
              <div class="flex items-start gap-2 border-t pt-2 text-xs text-muted-foreground">
                <RiInformationLine class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <p v-if="canViewProfile">个人中心入口按当前账户的访问授权显示。</p>
                <p v-else>当前账号尚未获授权访问个人中心，请联系管理员。</p>
              </div>
            </UiCardContent>
          </UiCard>
        </section>

        <div class="grid min-w-0 items-stretch gap-3 md:grid-cols-2">
          <section
            id="service-status"
            tabindex="-1"
            class="h-full scroll-mt-6 rounded-lg focus-visible:outline-2 focus-visible:outline-ring"
            aria-labelledby="service-status-title"
          >
            <UiCard class="h-full gap-2 py-3" :aria-busy="healthState === 'loading'">
              <UiCardHeader class="gap-1 px-4">
                <h2 id="service-status-title" class="text-sm font-semibold">服务状态</h2>
                <p class="text-xs text-muted-foreground">网关至 Spark 日志服务的连通性。</p>
              </UiCardHeader>
              <UiCardContent class="flex flex-1 flex-col gap-2 px-4">
                <div class="flex flex-wrap items-center justify-between gap-2 border-t pt-2">
                  <div class="flex min-w-0 items-center gap-2">
                    <RiServerLine class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <div class="min-w-0">
                      <h3 class="text-sm font-semibold">Spark 日志服务</h3>
                      <p class="text-xs text-muted-foreground">网关连通检查</p>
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

                <div v-if="healthState === 'loading'" role="status" class="flex flex-wrap gap-2">
                  <span class="sr-only">正在检查日志服务连接</span>
                  <UiSkeleton class="h-5 w-24" />
                  <UiSkeleton class="h-5 w-48 max-w-full" />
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
                  仅表征网关至 Spark 日志服务的连通性，不代表招聘服务或快照新鲜度。
                </p>
              </UiCardContent>
            </UiCard>
          </section>

          <section
            id="appearance"
            tabindex="-1"
            class="h-full scroll-mt-6 rounded-lg focus-visible:outline-2 focus-visible:outline-ring"
            aria-labelledby="appearance-title"
          >
            <UiCard class="h-full gap-2 py-3">
              <UiCardHeader class="gap-1 px-4">
                <h2 id="appearance-title" class="text-sm font-semibold">界面显示偏好</h2>
                <p class="text-xs text-muted-foreground">外观偏好仅保存在当前浏览器，即时生效。</p>
              </UiCardHeader>
              <UiCardContent class="flex flex-1 flex-col px-4">
                <p v-if="storageUnavailable" role="status" class="text-sm text-muted-foreground">
                  当前浏览器无法保存外观偏好，本次调整仍会生效。
                </p>
                <UiRadioGroup
                  :model-value="themeMode"
                  @update:model-value="updateThemeMode"
                  aria-label="外观模式"
                  class="flex flex-wrap gap-2"
                >
                  <label
                    v-for="option in themeOptions"
                    :key="option.value"
                    class="flex min-h-8 cursor-pointer items-center gap-2 rounded-md border px-2.5 text-sm"
                    :class="themeMode === option.value ? 'border-primary bg-accent text-accent-foreground' : 'border-border'"
                  >
                    <UiRadioGroupItem :value="option.value" />
                    {{ option.label }}
                  </label>
                </UiRadioGroup>
                <p role="status" class="mt-2 min-h-4 text-xs text-muted-foreground">{{ savedThemeMode ? `外观偏好已更新 · ${savedThemeMode}` : '' }}</p>
              </UiCardContent>
            </UiCard>
          </section>
        </div>
      </div>
    </div>
  </section>
</template>
