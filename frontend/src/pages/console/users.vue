<script setup lang="ts">
import { RiAddLine, RiArrowRightSLine, RiRefreshLine, RiSearchLine } from '@remixicon/vue'
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, shallowRef, watch } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import { useMediaQuery } from '@vueuse/core'
import { getUserManageInfo } from '@/api/user/user'
import { getRoleList } from '@/api/role/role'
import { userPage, userPageNumber, userRoles, userTime } from '@/lib/users'
import type { ManagedUser, UserRole } from '@/lib/users'
import { checkReadAccess, listPage, listSize, listStatus, permissionDenied, restoreActionFocus, sessionChangedMessage, unknownWriteMessage } from '@/lib/rbac-mutations'
import { withSessionOwner } from '@/lib/session'
import type { UserBaseInfo } from '@/api/auth/auth.d'
import { useSession } from '@/composables/useSession'
import DeleteUserDialog from '@/components/users/DeleteUserDialog.vue'
import RolePicker from '@/components/users/RolePicker.vue'
import UserEditor from '@/components/users/UserEditor.vue'

const session = useSession()
const owner = session.capture()
const sessionChanged = computed(() => !session.owns(owner))
const route = useRoute()
const router = useRouter()
const mobile = useMediaQuery('(max-width: 639.98px)')
const compactList = useMediaQuery('(max-width: 1023.98px)')
const filtersExpanded = ref(false)
const queryRole = Number(route.query.roleId)
const filters = reactive({
  name: typeof route.query.name === 'string' ? route.query.name.trim().slice(0, 50) : '',
  roleId: typeof route.query.roleId === 'string' && Number.isSafeInteger(queryRole) &&
    queryRole > 0 ? queryRole : null,
  status: listStatus(route.query.status),
})
function userFilters(): UserBaseInfo {
  return {
    ...(filters.name.trim() ? { name: filters.name.trim() } : {}),
    ...(filters.roleId === null ? {} : { roleId: filters.roleId }),
    ...(filters.status === 'all' ? {} : { status: Number(filters.status) }),
  }
}
const applied = shallowRef(userFilters())
const extraFilterCount = computed(() => Number(applied.value.roleId !== undefined) + Number(applied.value.status !== undefined))
const emptyFilters = { name: '', roleId: null, status: 'all' } as const
const users = shallowRef<ManagedUser[]>([])
const roles = shallowRef<UserRole[]>([])
const size = ref(listSize(route.query.size))
const page = ref(listPage(route.query.page, size.value))
watch([applied, page, size], () => {
  if (sessionChanged.value) return
  void router.replace({ query: {
    ...route.query,
    name: applied.value.name || undefined,
    roleId: applied.value.roleId?.toString(),
    status: applied.value.status?.toString(),
    page: page.value > 1 ? String(page.value) : undefined,
    size: size.value !== 10 ? String(size.value) : undefined,
  } })
})
const total = ref(0)
const pending = ref(true)
const failed = ref(false)
const restricted = ref(false)
const rolePending = ref(true)
const roleFailed = ref(false)
const roleRestricted = ref(false)
const rolesUnavailable = computed(
  () => rolePending.value || roleFailed.value || !roles.value.length,
)
const unconfirmedWrite = ref<{ self: boolean; userId?: number; targetMissing: boolean } | null>(null)
const editingUnavailable = computed(
  () => pending.value || rolesUnavailable.value || restricted.value || sessionChanged.value || unconfirmedWrite.value !== null,
)
const filtered = computed(() => Object.values(applied.value).some((value) => value !== undefined))
const filterSummary = computed(() => {
  const { name, roleId, status } = applied.value
  const role = roles.value.find(item => item.id === roleId)
  return [
    status === 1 ? '启用' : status === 0 ? '停用' : '',
    roleId ? role?.roleName || `角色 #${roleId}` : '',
    name,
  ].filter(Boolean).join(' · ') || '全部'
})
const notice = ref('')
const editorOpen = ref(false)
const editorMode = ref<'view' | 'create' | 'edit'>('view')
const selected = shallowRef<ManagedUser | null>(null)
const deletion = shallowRef<ManagedUser | null>(null)
const number = new Intl.NumberFormat('zh-CN')
const deleting = ref(false)
const listTitle = ref<HTMLElement | null>(null)
let sheetTrigger: HTMLElement | null = null
let deleteTrigger: HTMLElement | null = null
let deleteAfterDetails: ManagedUser | null = null

function restoreSheetFocus(event: Event) {
  if (deleteAfterDetails && canDelete(deleteAfterDetails)) {
    event.preventDefault()
    deleteTrigger = sheetTrigger
    deletion.value = deleteAfterDetails
  } else {
    restoreActionFocus(event, sheetTrigger, listTitle.value)
  }
  deleteAfterDetails = null
  sheetTrigger = null
}
function restoreDeleteFocus(event: Event) {
  restoreActionFocus(event, deleteTrigger, listTitle.value)
  deleteTrigger = null
}
onBeforeRouteLeave(() => session.state.value.invalidated || !deleting.value)
function beforeUnload(event: BeforeUnloadEvent) {
  if (session.state.value.invalidated || !deleting.value) return
  event.preventDefault()
  event.returnValue = ''
}
let loadGeneration = 0

async function loadUsers(): Promise<boolean> {
  if (!owner || !session.owns(owner)) return false
  const generation = ++loadGeneration
  const isLatest = () => generation === loadGeneration && session.owns(owner)
  pending.value = true
  failed.value = false
  restricted.value = false
  try {
    const response = await withSessionOwner(owner, () =>
      getUserManageInfo(userPageNumber(page.value, size.value), size.value, applied.value),
    )
    const result = userPage(checkReadAccess(response))
    if (!isLatest()) return false
    const last = Math.max(1, Math.ceil(result.total / size.value))
    if (page.value > last) {
      page.value = last
      return await loadUsers()
    }
    users.value = result.users
    total.value = result.total
    return true
  } catch (error) {
    if (!isLatest()) return false
    users.value = []
    failed.value = true
    restricted.value = permissionDenied(error)
    return false
  } finally {
    if (generation === loadGeneration) pending.value = false
  }
}
async function refreshUsers() {
  if (!owner || pending.value || deleting.value || !session.owns(owner)) return
  const write = unconfirmedWrite.value
  const clearSearch = write && !write.targetMissing && (filtered.value || page.value !== 1)
  if (clearSearch) {
    Object.assign(filters, emptyFilters)
    applied.value = userFilters()
    page.value = 1
  }
  if (!(await loadUsers()) || !session.owns(owner) || !write || unconfirmedWrite.value !== write) return
  if (!write.self && write.userId !== undefined && !users.value.some(user => user.id === write.userId)) {
    write.targetMissing = true
    return
  }
  editorOpen.value = false
  deletion.value = null
  unconfirmedWrite.value = null
  if (write.self) {
    await session.signOut(true, null, undefined, owner)
    return
  }
  notice.value = clearSearch
    ? '已清空筛选并刷新用户列表，请核对实际状态。'
    : '已刷新用户列表，请核对实际状态。'
}
function lockWrite(self = false, userId?: number) {
  unconfirmedWrite.value = { self, userId, targetMissing: false }
  notice.value = ''
}
async function listedEmailInUse(email: string, userId?: number) {
  const matches = (user: ManagedUser) => user.id !== userId && user.email === email
  if (!owner || !session.owns(owner) || !users.value.some(matches)) return false
  await loadUsers()
  return session.owns(owner) && !failed.value && users.value.some(matches)
}
async function loadRoles() {
  if (!owner || !session.owns(owner)) return
  rolePending.value = true
  roleFailed.value = false
  roleRestricted.value = false
  try {
    const result = userRoles(checkReadAccess(await withSessionOwner(owner, getRoleList)))
    if (!session.owns(owner)) return
    roles.value = result
    return result
  } catch (error) {
    if (!session.owns(owner)) return
    roles.value = []
    roleFailed.value = true
    roleRestricted.value = permissionDenied(error)
  } finally {
    rolePending.value = false
  }
}
async function refreshRoles() {
  if (!rolePending.value) return loadRoles()
}
function search() {
  if (pending.value || sessionChanged.value) return
  if (mobile.value && filtersExpanded.value) {
    filtersExpanded.value = false
    void nextTick(() => document.getElementById('users-filter-toggle')?.focus())
  }
  applied.value = userFilters()
  page.value = 1
  notice.value = ''
  void loadUsers()
}
function reset() {
  if (pending.value || sessionChanged.value) return
  Object.assign(filters, emptyFilters)
  search()
}
function changePage(value: number) {
  if (!pending.value && !sessionChanged.value) {
    page.value = value
    void loadUsers()
  }
}
function changeSize(value: unknown) {
  if (pending.value || sessionChanged.value) return
  size.value = listSize(value)
  page.value = 1
  void loadUsers()
}
function isCurrentUser(user: ManagedUser) {
  return Boolean(user.email && user.email === session.state.value.user?.email)
}

function openEditor(event: Event, mode: 'view' | 'create' | 'edit', user: ManagedUser | null = null) {
  if (mode !== 'view' && editingUnavailable.value) return
  if (!editorOpen.value) sheetTrigger = event.currentTarget as HTMLElement

  selected.value = user
  editorMode.value = mode
  editorOpen.value = true
}
function canDelete(user: ManagedUser) {
  return !pending.value && !sessionChanged.value && !unconfirmedWrite.value && !isCurrentUser(user)
}
function confirmDelete(event: Event, user: ManagedUser) {
  if (!canDelete(user)) return
  if (editorOpen.value) {
    deleteAfterDetails = user
    editorOpen.value = false
    return
  }
  deleteTrigger = event.currentTarget as HTMLElement
  deletion.value = user
}
async function saved(self: boolean) {
  editorOpen.value = false
  if (self) {
    if (owner) await session.signOut(true, null, undefined, owner)
    return
  }
  notice.value = editorMode.value === 'create' ? '用户已创建' : '用户信息已更新'
  if (editorMode.value === 'create') page.value = 1
  await loadUsers()
}
async function deleted() {
  deleteTrigger = null
  deletion.value = null
  notice.value = '用户已删除'
  await loadUsers()
}
onMounted(() => {
  window.addEventListener('beforeunload', beforeUnload)
  void loadUsers()
  void loadRoles()
})
onUnmounted(() => window.removeEventListener('beforeunload', beforeUnload))
</script>

<template>
  <section class="flex min-w-0 flex-col gap-3 lg:w-full lg:max-w-[68rem]" aria-labelledby="users-title">
    <header class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div class="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 id="users-title" class="text-2xl font-semibold tracking-tight">用户管理</h1>
        <p class="text-xs text-muted-foreground">管理账号、角色与访问状态。</p>
      </div>
      <UiButton size="sm" :disabled="editingUnavailable" @click="openEditor($event, 'create')"
        ><RiAddLine
          class="size-3.5"
          data-icon="inline-start"
          aria-hidden="true"
        />新增用户</UiButton
      >
    </header>
    <UiAlert v-if="notice" role="status"
      ><UiAlertTitle>{{ notice }}</UiAlertTitle></UiAlert
    >
    <UiAlert v-if="sessionChanged" variant="destructive" role="alert">
      <UiAlertDescription>{{ sessionChangedMessage }}</UiAlertDescription>
    </UiAlert>
    <UiAlert v-if="unconfirmedWrite && !editorOpen && !deletion" role="alert">
      <UiAlertTitle>结果未确认</UiAlertTitle>
      <UiAlertDescription>
        {{ unknownWriteMessage }}{{ failed ? '。列表读取失败，请重试。' : '' }}
        <span v-if="unconfirmedWrite.targetMissing">。请调整筛选条件或页码后再刷新核对。</span>
      </UiAlertDescription>
      <UiButton type="button" variant="outline" size="sm" class="mt-2"
        :disabled="pending || sessionChanged" @click="refreshUsers">刷新列表核对</UiButton>
    </UiAlert>
    <UiAlert v-if="roleFailed || (!rolePending && !roles.length)" variant="destructive" role="alert">
      <UiAlertTitle>{{ roleRestricted ? '当前账号无权读取角色列表' : roleFailed ? '角色列表读取失败' : '暂无可分配角色' }}</UiAlertTitle
      ><UiAlertDescription>{{ roleRestricted
        ? '角色筛选和用户保存暂不可用，请联系管理员确认权限。'
        : '角色筛选和用户保存暂不可用，请重新读取角色列表。' }}</UiAlertDescription
      ><UiButton variant="outline" size="sm" class="mt-2" :aria-disabled="rolePending || sessionChanged" @click="refreshRoles"
        >重新读取角色</UiButton
      >
    </UiAlert>

    <form
      class="flex min-w-0 flex-wrap items-end gap-2 rounded-lg border border-border bg-card p-2.5"
      aria-label="用户筛选"
      @submit.prevent="search"
    >
      <UiField class="min-w-0 flex-1 gap-1 sm:min-w-28 sm:max-w-56"
        ><UiFieldLabel for="users-search" class="text-xs">姓名</UiFieldLabel
        ><UiInput
          id="users-search"
          v-model="filters.name"
          class="h-8"
          placeholder="按姓名搜索"
          :disabled="pending"
          maxlength="50"
      /></UiField>
      <UiButton v-if="mobile" type="submit" size="sm" :aria-disabled="pending || sessionChanged">查询</UiButton>
      <UiButton
        v-if="mobile"
        id="users-filter-toggle"
        type="button"
        variant="outline"
        size="sm"
        :aria-expanded="filtersExpanded"
        aria-controls="users-extra-filters"
        @click="filtersExpanded = !filtersExpanded"
      >更多筛选<span v-if="extraFilterCount">（{{ extraFilterCount }}）</span></UiButton>
      <div
        v-show="!mobile || filtersExpanded"
        id="users-extra-filters"
        class="flex w-full flex-wrap items-end gap-2 sm:contents"
      >
        <UiField class="min-w-0 w-full gap-1 sm:w-40 sm:flex-none md:w-48 lg:w-52 [&_[data-slot=input-group]]:h-8"
          ><UiFieldLabel as="span" class="text-xs">角色</UiFieldLabel
          ><RolePicker
            v-model="filters.roleId"
            :roles="roles"
            label="筛选角色"
            allow-all
            :disabled="pending || rolesUnavailable"
        /></UiField>
        <UiField class="w-full gap-1 sm:w-auto"
          ><UiFieldLabel as="span" class="text-xs">状态</UiFieldLabel
          ><UiRadioGroup
            v-model="filters.status"
            aria-label="筛选状态"
            class="flex min-h-8 flex-wrap gap-3"
            :disabled="pending"
            ><label
              v-for="option in [
                { value: 'all', label: '全部' },
                { value: '1', label: '启用' },
                { value: '0', label: '停用' },
              ]"
              :key="option.value"
              class="flex cursor-pointer items-center gap-1.5 text-xs"
              ><UiRadioGroupItem :value="option.value" />{{ option.label }}</label
            ></UiRadioGroup
          ></UiField
        >
        <UiButton v-if="!mobile" type="submit" size="sm" :aria-disabled="pending || sessionChanged">
          <RiSearchLine data-icon="inline-start" aria-hidden="true" />查询
        </UiButton>
        <UiButton variant="outline" type="button" size="sm" :disabled="pending" @click="reset">
          重置
        </UiButton>
      </div>
    </form>

    <div class="min-w-0 rounded-lg border border-border bg-card lg:[&_[data-slot=table-container]]:overflow-visible" :aria-busy="pending">
      <div class="flex items-center justify-between gap-3 border-b-[0.5px] border-border/70 px-3 py-2 lg:sticky lg:top-0 lg:z-20 lg:h-12 lg:bg-card">
        <h2 ref="listTitle" tabindex="-1" class="text-sm font-medium">
          用户列表
          <span class="ml-2 font-normal text-muted-foreground">
            <template v-if="failed">—</template>
            <template v-else-if="pending && !users.length">读取中</template>
            <template v-else>共 <span class="font-mono tabular-nums">{{ number.format(total) }}</span> 位用户</template>
          </span>
        </h2>
        <span v-if="!compactList" class="min-w-0 flex-1 truncate text-xs text-muted-foreground" :title="filterSummary">
          已应用：{{ filterSummary }}
        </span>
        <UiButton variant="ghost" size="icon-sm" :aria-disabled="pending || sessionChanged" :aria-busy="pending" aria-label="刷新用户列表" title="刷新用户列表" @click="refreshUsers"
          ><RiRefreshLine
            class="size-4"
            :class="{ 'motion-safe:animate-spin': pending }"
            aria-hidden="true"
          /></UiButton
        >
      </div>
      <div
        v-if="failed"
        class="flex min-h-72 flex-col items-center justify-center gap-3 px-6 py-12 text-center"
        role="alert"
      >
        <h3 class="font-medium">
          {{ restricted ? '当前账号无权读取用户列表' : '用户列表读取失败' }}
        </h3>
        <p class="text-sm text-muted-foreground">
          {{
            restricted
              ? '请联系管理员确认访问权限。'
              : '暂时无法取得用户数据，请检查服务连接后重试。'
          }}
        </p>
        <UiButton variant="outline" :aria-disabled="sessionChanged" @click="refreshUsers">重试</UiButton>
      </div>
      <div
        v-else-if="pending && !users.length"
        class="divide-y divide-border px-4"
        role="status"
      >
        <span class="sr-only">正在读取用户列表…</span>
        <div v-for="row in 5" :key="row" aria-hidden="true" class="grid grid-cols-3 items-center gap-4 py-5">
          <UiSkeleton class="h-4 w-3/4" />
          <UiSkeleton class="h-4 w-1/2" />
          <UiSkeleton class="ml-auto h-4 w-3/4 max-w-28" />
        </div>
      </div>
      <div
        v-else-if="!users.length"
        class="flex min-h-72 flex-col items-center justify-center gap-3 px-6 py-12 text-center"
        role="status"
      >
        <h3 class="font-medium">{{ filtered ? '没有匹配的用户' : '暂无用户' }}</h3>
        <p class="text-sm text-muted-foreground">
          {{
            filtered
              ? '试试其他姓名、角色或状态，或清除当前筛选。'
              : '创建第一个用户后，账户将显示在此处。'
          }}
        </p>
        <UiButton v-if="filtered" variant="outline" @click="reset">清除筛选</UiButton
        ><UiButton v-else variant="outline" :disabled="rolesUnavailable || sessionChanged" @click="openEditor($event, 'create')"
          >新增用户</UiButton
        >
      </div>
      <ul v-else-if="compactList" aria-label="用户账户" class="divide-y divide-border">
        <li v-for="user in users" :key="user.id">
          <button
            type="button"
            aria-haspopup="dialog"
            class="flex w-full items-center gap-3 px-3 py-3 text-left hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
            @click="openEditor($event, 'view', user)"
          >
            <UiAvatar class="size-8 shrink-0">
              <UiAvatarFallback>{{ user.name.slice(0, 1) || '?' }}</UiAvatarFallback>
            </UiAvatar>
            <span class="min-w-0 flex-1">
              <span class="flex flex-wrap items-baseline gap-x-2">
                <span class="break-all text-sm font-medium">{{ user.name || '未命名用户' }}</span>
                <span class="break-all text-xs text-muted-foreground">
                  {{ user.roleName || (user.roleId ? `角色 #${user.roleId}` : '未分配角色') }}
                </span>
              </span>
              <span class="block truncate text-xs text-muted-foreground">{{ user.email || '未填写邮箱' }}</span>
            </span>
            <StatusBadge
              class="shrink-0"
              :tone="user.status === 1 ? 'success' : 'neutral'"
            >{{ user.status === 1 ? '启用' : user.status === 0 ? '停用' : '未知' }}</StatusBadge>
            <RiArrowRightSLine class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </button>
        </li>
      </ul>
      <UiTable v-else class="table-fixed text-sm">
        <UiTableCaption class="sr-only">用户账户、角色、状态与操作</UiTableCaption>
        <UiTableHeader class="sticky top-12 z-20 bg-card"
          ><UiTableRow class="border-b-[0.5px]"
            ><UiTableHead class="h-8 px-3 text-xs">用户</UiTableHead
            ><UiTableHead class="h-8 w-44 px-3 text-xs">角色</UiTableHead
            ><UiTableHead class="h-8 w-24 px-3 text-center text-xs">状态</UiTableHead
            ><UiTableHead class="hidden h-8 w-60 px-3 text-right text-xs xl:table-cell">创建日期</UiTableHead
            ><UiTableHead
              class="sticky right-0 before:pointer-events-none before:absolute before:inset-y-0 before:-left-2 before:w-2 before:bg-linear-to-l before:from-border/45 before:to-transparent z-10 h-8 w-28 min-w-28 border-l-[0.5px] border-border/70 bg-card px-3 text-center text-xs"
              >操作</UiTableHead
            ></UiTableRow
          ></UiTableHeader
        >
        <UiTableBody
          ><UiTableRow v-for="user in users" :key="user.id" class="border-b-[0.5px] bg-card focus-within:bg-accent focus-within:transition-none [&>td]:py-1.5 [&_button]:scroll-mt-24">
            <UiTableCell class="min-w-0 px-3"
              ><div class="flex min-w-0 items-center gap-2.5">
                <UiAvatar class="hidden size-7 shrink-0 sm:flex"
                  ><UiAvatarFallback>{{ user.name.slice(0, 1) || '?' }}</UiAvatarFallback></UiAvatar
                >
                <div class="min-w-0 flex-1">
                  <div class="flex min-w-0 items-center gap-2">
                    <UiButton
                      variant="link"
                      class="min-h-8 min-w-0 justify-start truncate p-0 text-left text-sm font-medium leading-5"
                      :title="user.name || '未命名用户'"
                      @click="openEditor($event, 'view', user)"
                      >{{ user.name || '未命名用户' }}</UiButton
                    >
                    <span
                      v-if="isCurrentUser(user)"
                      :id="`self-user-${user.id}`"
                      class="shrink-0 whitespace-nowrap text-xs text-muted-foreground"
                      title="当前账号 · 无法自删"
                    >当前账号 · 无法自删</span>
                  </div>
                  <p class="truncate text-xs leading-4 text-muted-foreground" :title="user.email || '未填写邮箱'">
                    {{ user.email || '未填写邮箱' }}
                  </p>
                </div>
              </div></UiTableCell
            >
            <UiTableCell class="px-3"
              ><span
                class="block max-w-48 truncate"
                :title="user.roleName || (user.roleId ? `角色 #${user.roleId}` : '未分配')"
                >{{ user.roleName || (user.roleId ? `角色 #${user.roleId}` : '未分配') }}</span
              ></UiTableCell
            >
            <UiTableCell class="px-3 text-center"
              ><StatusBadge
                :tone="user.status === 1 ? 'success' : 'neutral'"
                >{{ user.status === 1 ? '启用' : user.status === 0 ? '停用' : '未知' }}</StatusBadge
              ></UiTableCell
            >
            <UiTableCell
              class="hidden whitespace-normal break-words px-3 text-right font-mono tabular-nums text-muted-foreground xl:table-cell"
              ><time v-if="user.createTime" :datetime="user.createTime">{{ userTime(user.createTime) }}</time><template v-else>—</template></UiTableCell
            >
            <UiTableCell
              class="sticky right-0 before:pointer-events-none before:absolute before:inset-y-0 before:-left-2 before:w-2 before:bg-linear-to-l before:from-border/45 before:to-transparent z-10 w-28 min-w-28 border-l-[0.5px] border-border/70 bg-inherit px-1 text-center"
              ><div class="flex justify-center gap-1">
                <UiButton
                  variant="ghost"
                  size="sm"
                  class="px-2"
                  :aria-label="`编辑${user.name || user.id}`"
                  :aria-disabled="editingUnavailable"
                  @click="openEditor($event, 'edit', user)"
                  >编辑</UiButton
                ><span :title="isCurrentUser(user) ? '无法删除自己的账号' : undefined">
                  <UiButton
                    variant="ghost"
                    size="sm"
                    :class="canDelete(user) ? 'px-2 text-destructive hover:text-destructive' : 'px-2 aria-disabled:cursor-not-allowed'"
                    :aria-label="`删除${user.name || user.id}`"
                    :aria-describedby="isCurrentUser(user) ? `self-user-${user.id}` : undefined"
                    :aria-disabled="!canDelete(user)"
                    @click="confirmDelete($event, user)"
                    >删除</UiButton
                  >
                </span>
              </div></UiTableCell
            >
          </UiTableRow></UiTableBody
        >
      </UiTable>
      <div
        v-if="!failed"
        class="flex flex-wrap items-center justify-between gap-2 border-t-[0.5px] border-border/70 px-3 py-2"
      >
        <UiRadioGroup
          :model-value="String(size)"
          aria-label="每页条数"
          class="flex w-auto gap-3"
          :disabled="pending"
          @update:model-value="changeSize"
          ><label
            v-for="count in [10, 20, 50]"
            :key="count"
            class="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground"
            ><UiRadioGroupItem :value="String(count)" />{{ count }} 条/页</label
          ></UiRadioGroup
        >
        <div class="flex min-w-0 flex-wrap items-center gap-3">
          <span class="whitespace-nowrap font-mono text-xs tabular-nums text-muted-foreground"
            >第 {{ page }} / {{ Math.max(1, Math.ceil(total / size)) }} 页</span
          ><UiPagination
            :page="page"
            :total="total"
            :items-per-page="size"
            :disabled="pending"
            :sibling-count="mobile ? 0 : 1"
            aria-label="用户列表分页"
            class="w-auto"
            @update:page="changePage"
            ><UiPaginationContent v-slot="{ items }"
              ><UiPaginationPrevious aria-label="上一页" /><template
                v-for="(item, index) in items"
                :key="index"
                ><UiPaginationItem v-if="item.type === 'page'" :value="item.value" as-child
                  ><UiButton
                    :variant="item.value === page ? 'outline' : 'ghost'"
                    size="icon-sm"
                    :aria-label="`第 ${item.value} 页`"
                    :aria-current="item.value === page ? 'page' : undefined"
                    >{{ item.value }}</UiButton
                  ></UiPaginationItem
                ><UiPaginationEllipsis v-else /></template
              ><UiPaginationNext aria-label="下一页" /></UiPaginationContent
          ></UiPagination>
        </div>
      </div>
    </div>
    <UserEditor
      v-model:open="editorOpen"
      :mode="editorMode"
      :user="selected"
      :listed-email-in-use="listedEmailInUse"
      :roles="roles"
      :roles-unavailable="rolesUnavailable"
      :role-pending="rolePending"
      :role-restricted="roleRestricted"
      :write-unconfirmed="unconfirmedWrite !== null"
      :list-missing-target="unconfirmedWrite?.targetMissing ?? false"
      :list-pending="pending"
      :list-failed="failed"
      @saved="saved"
      @write-unconfirmed="lockWrite"
      @refresh-list="refreshUsers"
      :reload-roles="refreshRoles"
      @close-auto-focus="restoreSheetFocus"
    >
      <template v-if="compactList && selected" #detail-actions>
        <UiButton :disabled="editingUnavailable" @click="openEditor($event, 'edit', selected)">编辑</UiButton>
        <UiButton
          variant="outline"
          class="text-destructive hover:text-destructive"
          :aria-disabled="!canDelete(selected)"
          :aria-describedby="isCurrentUser(selected) ? 'mobile-self-user' : undefined"
          @click="confirmDelete($event, selected)"
        >删除</UiButton>
        <span v-if="isCurrentUser(selected)" id="mobile-self-user" class="sr-only">无法删除自己的账号</span>
      </template>
    </UserEditor>
    <DeleteUserDialog
      :user="deletion"
      :session-changed="sessionChanged"
      :write-unconfirmed="unconfirmedWrite !== null"
      :list-pending="pending"
      :list-failed="failed"
      @pending="deleting = $event"
      @close="deletion = null"
      @deleted="deleted"
      @write-unconfirmed="lockWrite()"
      @refresh-list="refreshUsers"
      @close-auto-focus="restoreDeleteFocus"
    />
  </section>
</template>
