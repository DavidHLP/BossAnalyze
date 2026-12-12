<script setup lang="ts">
import { RiErrorWarningLine } from '@remixicon/vue'
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import { useSession } from '@/composables/useSession'
import AuthPasswordInput from '@/components/AuthPasswordInput.vue'
import { loginDestination, loginFailure } from '@/lib/session'

const session = useSession()
const route = useRoute()
const router = useRouter()
const email = ref('')
const password = ref('')
const action = ref<'login' | 'restore' | null>(null)
const pending = computed(() => action.value !== null)
const error = ref('')
const emailError = ref('')
const passwordError = ref('')
const canRestore = ref(false)
let active = true
let leaveCount = 0

function validateEmail(field: HTMLInputElement) {
  if (pending.value) return
  emailError.value = field.validity.valueMissing ? '请输入邮箱地址。'
    : field.validity.typeMismatch ? '请输入有效的邮箱地址。' : ''
}

function updateRestoreAvailability() {
  canRestore.value = Boolean(localStorage.getItem('token'))
}

onMounted(updateRestoreAvailability)
onUnmounted(() => { active = false })
onBeforeRouteLeave(() => { leaveCount++ })
watch(() => session.state.value.invalidated, (invalidated) => {
  if (invalidated) updateRestoreAvailability()
})

function authenticationReturn() {
  const startPath = route.path
  const startLeaveCount = leaveCount
  return () => {
    if (active && router.currentRoute.value.path === startPath && leaveCount === startLeaveCount) {
      return router.replace(loginDestination(route.query.redirect, session.state.value.menus))
    }
  }
}

async function retrySession() {
  if (pending.value) return
  const returnAfterAuthentication = authenticationReturn()
  action.value = 'restore'
  error.value = ''
  try {
    if (await session.restore()) {
      await returnAfterAuthentication()
    } else {
      error.value = '会话已失效，请重新登录。'
    }
  } catch (cause) {
    error.value = cause && typeof cause === 'object' && 'code' in cause && cause.code === 401
      ? '会话已失效，请重新登录。'
      : '暂时无法恢复会话，请重试。'
  } finally {
    updateRestoreAvailability()
    action.value = null
  }
}

async function submit(event: SubmitEvent) {
  if (pending.value) return
  const fields = (event.currentTarget as HTMLFormElement).elements
  const address = fields.namedItem('email') as HTMLInputElement
  const secret = fields.namedItem('password') as HTMLInputElement
  validateEmail(address)
  passwordError.value = secret.validity.valueMissing ? '请输入密码。' : ''
  if (emailError.value || passwordError.value) {
    await nextTick()
    const first = emailError.value ? address : secret
    first.focus()
    return
  }
  const returnAfterAuthentication = authenticationReturn()
  action.value = 'login'
  error.value = ''
  try {
    await session.signIn(email.value.trim(), password.value)
    password.value = ''
    updateRestoreAvailability()
    await returnAfterAuthentication()
  } catch (cause) {
    updateRestoreAvailability()
    error.value = canRestore.value
      ? '登录凭据已获取，但会话恢复失败，请重试恢复。'
      : loginFailure(cause)
  } finally {
    action.value = null
  }
}
</script>

<template>
  <section class="flex flex-col gap-5" aria-labelledby="login-title">
    <div class="flex flex-col gap-2">
      <h1 id="login-title" class="text-3xl font-semibold tracking-tight">登录你的账号</h1>
      <p class="text-sm text-muted-foreground">使用邮箱和密码登录。</p>
    </div>

    <form novalidate :aria-busy="pending" @submit.prevent="submit">
      <UiFieldGroup class="gap-3">
        <UiField class="gap-1">
          <UiFieldLabel for="email" class="text-sm">邮箱</UiFieldLabel>
          <UiInput
            id="email"
            v-model="email"
            name="email"
            type="email"
            autocomplete="username"
            :aria-invalid="Boolean(emailError)"
            :aria-describedby="emailError ? 'login-email-error' : error ? 'login-error' : undefined"
            @blur="validateEmail($event.target as HTMLInputElement)"
            @input="emailError = ''"
            placeholder="请输入邮箱"
            required
            :readonly="pending"
            :aria-disabled="pending"
          />
          <UiFieldError class="min-h-5" id="login-email-error">{{ emailError }}</UiFieldError>
        </UiField>
        <UiField class="gap-1">
          <UiFieldLabel for="password" class="text-sm">密码</UiFieldLabel>
          <AuthPasswordInput
            id="password"
            v-model="password"
            name="password"
            autocomplete="current-password"
            :aria-invalid="Boolean(passwordError)"
            :aria-describedby="passwordError ? 'login-password-error' : error ? 'login-error' : undefined"
            @blur="!pending && (passwordError = password ? '' : '请输入密码。')"
            @input="passwordError = ''"
            placeholder="请输入密码"
            required
            :pending="pending"
          />
          <UiFieldError class="min-h-5" id="login-password-error">{{ passwordError }}</UiFieldError>
        </UiField>
        <p
          v-if="error"
          id="login-error"
          role="alert"
          class="flex items-start gap-2 rounded-md bg-status-danger-surface p-3 text-sm text-status-danger-foreground"
        >
          <RiErrorWarningLine class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{{ error }}</span>
        </p>
        <p
          v-else-if="route.query.logout === 'unconfirmed'"
          role="status"
          class="rounded-md bg-status-warning-surface p-3 text-sm text-status-warning-foreground"
        >
          本机登录已清除，但服务器会话未能确认撤销。共享设备请手动联系管理员处理。
        </p>
        <p
          v-else-if="route.query.reason === 'expired'"
          role="status"
          class="rounded-md bg-status-neutral-surface p-3 text-sm text-status-neutral-foreground"
        >
          会话已失效，请重新登录。
        </p>

        <UiButton type="submit" size="lg" class="w-full" :aria-disabled="pending" :loading="action === 'login'">
          {{ action === 'login' ? '正在登录…' : '登录' }}
        </UiButton>
        <p class="text-center text-sm text-muted-foreground">
          没有账号？
          <RouterLink class="font-medium text-foreground underline underline-offset-4" :to="{ path: '/register', query: { redirect: route.query.redirect } }">注册账号</RouterLink>
        </p>
        <p class="text-center text-xs text-muted-foreground">如需系统分配账号或调整访问权限，请联系系统管理员。</p>
      </UiFieldGroup>
    </form>

    <div v-if="canRestore" class="space-y-3 rounded-lg border bg-card p-4" :aria-busy="action === 'restore'">
      <p class="text-sm text-card-foreground">本机已有登录凭据</p>
      <UiButton
        type="button"
        variant="outline"
        class="w-full"
        :aria-disabled="pending"
        @click="retrySession"
      >
        {{ action === 'restore' ? '正在恢复会话…' : '重试恢复会话' }}
      </UiButton>
    </div>

  </section>
</template>
