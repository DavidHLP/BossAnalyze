<script setup lang="ts">
import { RiAddLine, RiArrowRightSLine, RiMoreLine, RiRefreshLine, RiSearchLine } from '@remixicon/vue'
import { computed, onMounted, onUnmounted, reactive, ref, shallowRef, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import { getUserRoutes, deleteRouter } from '@/api/router/router'
import { getRoleList } from '@/api/auth/auth'
import { checkReadAccess, listStatus, mutationError, mutationResultUnknown, permissionDenied, refreshNavigation, restoreActionFocus, sessionChangedMessage } from '@/lib/rbac-mutations'
import { managedRoles } from '@/lib/roles'
import {
  managedMenus,
  menuRows,
  visibleMenus,
  menuDeleteReasons,
  menuWriteSucceeded,
} from '@/lib/menus'
import { withSessionOwner } from '@/lib/session'
import type { MenuRecord } from '@/lib/menus'
import { useSession } from '@/composables/useSession'
import MenuPanel from '@/components/menus/MenuPanel.vue'

const types = { C: '目录', M: '菜单', F: '操作' } as const
const menuType = (type: string) =>
  type === 'C' || type === 'M' || type === 'F' ? types[type] : undefined
const mobile = useMediaQuery('(width < 640px)')
const session = useSession()
const owner = session.capture()
const sessionChanged = computed(() => !session.owns(owner))
const route = useRoute()
const router = useRouter()
const tree = shallowRef<MenuRecord[]>([])
const pending = ref(true)
const failed = ref(false)
const restricted = ref(false)
const filters = reactive({
  query: typeof route.query.q === 'string' ? route.query.q.trim().slice(0, 255) : '',
  status: listStatus(route.query.status),
})
const applied = reactive({ ...filters })
watch(applied, () => {
  if (sessionChanged.value) return
  void router.replace({ query: {
    ...route.query,
    q: applied.query || undefined,
    status: applied.status === 'all' ? undefined : applied.status,
  } })
})
const collapsed = ref<number[]>([])
const rows = computed(() =>
  visibleMenus(tree.value, applied.query, applied.status, collapsed.value),
)
const filtering = computed(() => Boolean(applied.query || applied.status !== 'all'))
const total = computed(() => menuRows(tree.value).length)
const matches = computed(() => rows.value.filter((row) => row.match).length)
const notice = ref('')
const awaitingRead = ref<'save' | 'delete' | null>(null)
const writeLocked = computed(() => pending.value || failed.value || awaitingRead.value !== null || sessionChanged.value)
const open = ref(false)
const mode = ref<'view' | 'create' | 'edit'>('view')
const selected = shallowRef<MenuRecord | null>(null)
const parent = shallowRef<MenuRecord | null>(null)
const deletion = shallowRef<MenuRecord | null>(null)
const deleting = ref(false)
const checking = ref(false)
const deleteReasons = ref<string[]>([])
const deleteFailure = ref('')
const preflightFailed = ref(false)
const listTitle = ref<HTMLElement | null>(null)
let sheetTrigger: HTMLElement | null = null
let deleteTrigger: HTMLElement | null = null

function restoreSheetFocus(event: Event) {
  restoreActionFocus(event, sheetTrigger, listTitle.value)
  sheetTrigger = null
}
function restoreDeleteFocus(event: Event) {
  restoreActionFocus(event, deleteTrigger, listTitle.value)
  deleteTrigger = null
}
onBeforeRouteLeave(() => session.state.value.invalidated || !(deleting.value || checking.value))
function beforeUnload(event: BeforeUnloadEvent) {
  if (session.state.value.invalidated || !(deleting.value || checking.value)) return
  event.preventDefault()
  event.returnValue = ''
}
function refresh() {
  if (!pending.value && !deleting.value && !checking.value) void load()
}
async function load() {
  if (!owner || !session.owns(owner)) return
  pending.value = true
  failed.value = false
  restricted.value = false
  try {
    const result = managedMenus(checkReadAccess(await withSessionOwner(owner, getUserRoutes)))
    if (!session.owns(owner)) return
    if (awaitingRead.value) await read(result)
    else tree.value = result
  } catch (error) {
    if (!session.owns(owner)) return
    tree.value = []
    failed.value = true
    restricted.value = permissionDenied(error)
  } finally {
    pending.value = false
  }
}
function search() {
  if (pending.value || sessionChanged.value) return
  Object.assign(applied, { query: filters.query.trim(), status: filters.status })
  notice.value = ''
}
function reset() {
  if (pending.value || sessionChanged.value) return
  Object.assign(filters, { query: '', status: 'all' })
  search()
}
function toggle(id: number) {
  collapsed.value = collapsed.value.includes(id)
    ? collapsed.value.filter((value) => value !== id)
    : [...collapsed.value, id]
}
function childBlocker(node: MenuRecord) {
  if (node.meta.type === 'F') return '操作节点不能添加子项。'
  if (node.pid !== null && node.pid >= node.id) return '上级 ID 大于或等于此节点 ID，暂不能添加子项。'
}
const missingPermission = '缺权限标识，暂不可编辑/删除'
function deleteBlocker(node: MenuRecord) {
  if (!node.permission?.trim()) return missingPermission
  if (node.children.length) return '请先处理此菜单的子项。'
}
function menuActionTrigger(id: number) {
  return document.getElementById(`menu-actions-${id}`)
}
function show(
  origin: Event | HTMLElement | null,
  next: typeof mode.value,
  node: MenuRecord | null = null,
  ancestor: MenuRecord | null = null,
) {
  if (next !== 'view' && (writeLocked.value || !session.owns(owner))) return
  if (next === 'edit' && !node?.permission?.trim()) return
  if (ancestor && childBlocker(ancestor)) return
  sheetTrigger = origin instanceof Event ? origin.currentTarget as HTMLElement : origin
  mode.value = next
  selected.value = node
  parent.value = ancestor
  open.value = true
}
async function saved(value: MenuRecord[]) {
  tree.value = value
  open.value = false
  await refreshNavigation(session.refresh, notice, '菜单已保存并回读确认。')
}
async function read(value: MenuRecord[]) {
  tree.value = value
  awaitingRead.value = null
  await refreshNavigation(session.refresh, notice, '已重新读取菜单，请核对最终配置。', false)
}
function lockSave() {
  awaitingRead.value = 'save'
  notice.value = ''
}
async function preflight(id: number) {
  if (!owner || !session.owns(owner)) return
  checking.value = true
  deleteReasons.value = []
  try {
    const [menus, roles] = await withSessionOwner(owner, () => Promise.all([getUserRoutes(), getRoleList()]))
    if (!session.owns(owner) || deletion.value?.id !== id) return
    const fresh = managedMenus(checkReadAccess(menus))
    preflightFailed.value = false
    tree.value = fresh
    const current = menuRows(fresh).find((row) => row.node.id === id)?.node
    if (!current) {
      deleteReasons.value = ['该菜单已不存在，请关闭确认窗口。']
      return
    }
    deletion.value = current
    deleteReasons.value = menuDeleteReasons(
      current,
      fresh,
      managedRoles(checkReadAccess(roles)).flatMap((role) => role.permissions),
    )
    if (!deleteReasons.value.length) return current
  } catch (error) {
    if (!session.owns(owner)) return
    preflightFailed.value = true
    deleteReasons.value = [permissionDenied(error)
      ? '当前账号无权读取菜单或角色引用，请联系管理员确认权限。'
      : '无法核对菜单及角色引用，请重新检查。']
  } finally {
    checking.value = false
  }
}
async function prepareDelete(origin: HTMLElement | null, node: MenuRecord) {
  if (writeLocked.value || !session.owns(owner) || checking.value || deleting.value || deleteBlocker(node)) return
  deleteTrigger = origin
  preflightFailed.value = false
  deletion.value = node
  deleteFailure.value = ''
  await preflight(node.id)
}
async function recheck(event: Event) {
  if (!deletion.value || checking.value || deleting.value || sessionChanged.value) return
  const trigger = event.currentTarget
  deleteFailure.value = ''
  await preflight(deletion.value.id)
  if (!preflightFailed.value && document.activeElement === trigger) {
    document.getElementById('menu-delete-confirm')?.focus()
  }
}
async function remove() {
  if (
    !owner || !session.owns(owner) || !deletion.value || deleting.value ||
    checking.value || writeLocked.value || deleteReasons.value.length
  ) return
  const id = deletion.value.id
  deleteFailure.value = ''
  deleting.value = true
  let accepted = false
  try {
    const target = await preflight(id)
    if (!target || !session.owns(owner) || deletion.value?.id !== id) return
    // Send no descendants: the backend deletes supplied children and their permission records.
    menuWriteSucceeded(
      await withSessionOwner(owner, () => deleteRouter({
        id: target.id,
        name: target.name,
        permission: target.permission,
        children: [],
      })),
    )
    accepted = true
    if (!session.owns(owner)) return
    const result = managedMenus(await withSessionOwner(owner, getUserRoutes))
    if (!session.owns(owner)) return
    if (menuRows(result).some((row) => row.node.id === target.id))
      throw new Error('Delete not confirmed')
    tree.value = result
    deleteTrigger = null
    deletion.value = null
    await refreshNavigation(session.refresh, notice, '菜单已删除并回读确认。')
  } catch (error) {
    if (!session.owns(owner)) return
    if (accepted || mutationResultUnknown(error)) {
      deleteTrigger = null
      deletion.value = null
      awaitingRead.value = 'delete'
      notice.value = ''
    } else deleteFailure.value = mutationError(error, '删除', '菜单依赖可能已变化，请重新核对后重试。')
  } finally {
    deleting.value = false
  }
}
onMounted(() => {
  window.addEventListener('beforeunload', beforeUnload)
  void load()
})
onUnmounted(() => window.removeEventListener('beforeunload', beforeUnload))
</script>

<template>
  <section class="flex min-w-0 flex-col gap-3" aria-labelledby="menus-title">
    <header class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div class="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 id="menus-title" class="text-2xl font-semibold tracking-tight">菜单管理</h1>
        <p class="text-xs text-muted-foreground">维护控制台菜单、路由和操作节点。</p>
      </div>
      <UiButton size="sm" :disabled="writeLocked" @click="show($event, 'create')"
        ><RiAddLine
          class="size-3.5"
          data-icon="inline-start"
          aria-hidden="true"
        />新增顶级菜单</UiButton
      >
    </header>
    <UiAlert v-if="sessionChanged" variant="destructive" role="alert">
      <UiAlertDescription>{{ sessionChangedMessage }}</UiAlertDescription>
    </UiAlert>
    <UiAlert v-if="notice" role="status"
      ><UiAlertTitle>{{ notice }}</UiAlertTitle></UiAlert
    >
    <UiAlert v-if="awaitingRead" class="border-status-warning-foreground/25 bg-status-warning-surface text-status-warning-foreground">
      <UiAlertTitle>{{ awaitingRead === 'delete' ? '菜单删除已提交，未确认' : '菜单配置已提交，未确认' }}</UiAlertTitle>
      <UiAlertDescription class="text-inherit">请重新读取菜单并核对最终配置。</UiAlertDescription>
      <UiButton variant="outline" size="sm" class="mt-2" :aria-disabled="pending || sessionChanged" @click="refresh">
        重新读取菜单
      </UiButton>
    </UiAlert>
    <form
      class="flex min-w-0 flex-wrap items-end gap-2 rounded-lg border border-border bg-card p-2.5"
      aria-label="菜单筛选"
      @submit.prevent="search"
    >
      <UiField class="w-full gap-1 sm:w-72"
        ><UiFieldLabel for="menus-search" class="text-xs">名称、路径或权限</UiFieldLabel
        ><UiInput
          id="menus-search"
          v-model="filters.query"
          class="h-8"
          maxlength="255"
          placeholder="搜索菜单"
          :disabled="pending"
      /></UiField>
      <UiField class="w-full gap-1 sm:w-auto"
        ><UiFieldLabel as="span" class="text-xs">状态</UiFieldLabel
        ><UiRadioGroup
          v-model="filters.status"
          aria-label="筛选菜单状态"
          class="flex min-h-8 gap-3"
          :disabled="pending"
          ><label
            v-for="option in [
              { value: 'all', label: '全部' },
              { value: '1', label: '启用' },
              { value: '0', label: '停用' },
            ]"
            :key="option.value"
            class="flex items-center gap-1.5 text-xs"
            ><UiRadioGroupItem :value="option.value" />{{ option.label }}</label
          ></UiRadioGroup
        ></UiField
      >
      <div class="flex gap-2">
        <UiButton type="submit" variant="outline" size="sm" :aria-disabled="pending || sessionChanged"
          ><RiSearchLine
            class="size-3.5"
            data-icon="inline-start"
            aria-hidden="true"
          />查询</UiButton
        ><UiButton type="button" variant="outline" size="sm" :disabled="pending" @click="reset"
          >重置</UiButton
        >
      </div>
    </form>
    <div class="min-w-0 rounded-lg border border-border bg-card" :aria-busy="pending">
      <div
        class="flex flex-wrap items-center justify-between gap-3 border-b-[0.5px] border-border/70 px-3 py-2"
      >
        <h2 ref="listTitle" tabindex="-1" class="text-sm font-medium">
          菜单树
          <span class="ml-2 font-normal text-muted-foreground">
            <template v-if="failed">—</template>
            <template v-else-if="pending">读取中</template>
            <template v-else>
              <template v-if="filtering">命中 <span class="font-mono tabular-nums">{{ matches }}</span> / </template>
              共 <span class="font-mono tabular-nums">{{ total }}</span> 项
            </template>
          </span>
        </h2>
        <div class="flex gap-1">
          <UiButton
            variant="ghost"
            size="sm"
            :aria-controls="rows.length ? 'menu-tree-rows' : undefined"
            :disabled="pending || failed || filtering || !rows.length"
            @click="collapsed = []"
            >展开全部</UiButton
          ><UiButton
            variant="ghost"
            size="sm"
            :aria-controls="rows.length ? 'menu-tree-rows' : undefined"
            :disabled="pending || failed || filtering || !rows.length"
            @click="
              collapsed = menuRows(tree)
                .filter((row) => row.node.children.length)
                .map((row) => row.node.id)
            "
            >收起全部</UiButton
          ><UiButton variant="ghost" size="icon-sm" :aria-disabled="pending || sessionChanged" :aria-busy="pending" aria-label="刷新菜单" title="刷新菜单" @click="refresh"
            ><RiRefreshLine
              class="size-4"
              :class="{ 'motion-safe:animate-spin': pending }"
              aria-hidden="true"
            /></UiButton
          >
        </div>
      </div>
      <div
        v-if="failed"
        role="alert"
        class="flex min-h-72 flex-col items-center justify-center gap-3 p-6 text-center"
      >
        <h3 class="font-medium">{{ restricted ? '当前账号无权读取菜单' : '菜单读取失败' }}</h3>
        <p class="text-sm text-muted-foreground">
          {{
            restricted
              ? '请联系管理员确认访问权限。'
              : '暂时无法取得菜单数据，请检查服务连接后重试。'
          }}
        </p>
        <UiButton variant="outline" :aria-disabled="sessionChanged" @click="refresh">重试</UiButton>
      </div>
      <div
        v-else-if="pending && !tree.length"
        class="divide-y divide-border px-4"
        role="status"
      >
        <span class="sr-only">正在读取菜单…</span>
        <div v-for="row in 5" :key="row" aria-hidden="true" class="grid grid-cols-3 items-center gap-4 py-5">
          <UiSkeleton class="h-4 w-3/4" />
          <UiSkeleton class="h-4 w-1/2" />
          <UiSkeleton class="ml-auto h-4 w-3/4 max-w-28" />
        </div>
      </div>
      <div
        v-else-if="!rows.length"
        role="status"
        class="flex min-h-72 flex-col items-center justify-center gap-3 p-6 text-center"
      >
        <h3 class="font-medium">{{ filtering ? '没有匹配的菜单' : '暂无菜单' }}</h3>
        <p class="text-sm text-muted-foreground">
          {{
            filtering ? '请调整名称、路径、权限或状态筛选。' : '创建顶级菜单后，可继续添加子项。'
          }}
        </p>
        <UiButton v-if="filtering" variant="outline" @click="reset">清除筛选</UiButton
        ><UiButton v-else variant="outline" :disabled="writeLocked" @click="show($event, 'create')">新增菜单</UiButton>
      </div>
      <UiTable v-else class="text-sm max-sm:block"
        ><UiTableCaption class="sr-only">菜单层级、类型、状态、路径、权限和操作</UiTableCaption
        ><UiTableHeader class="max-sm:sr-only"
          ><UiTableRow class="border-b-[0.5px]"
            ><UiTableHead class="h-8 px-3 text-xs">菜单</UiTableHead
            ><UiTableHead class="hidden h-8 px-3 text-xs sm:table-cell">类型</UiTableHead
            ><UiTableHead class="hidden h-8 px-3 text-center text-xs md:table-cell">状态</UiTableHead
            ><UiTableHead class="hidden h-8 px-3 text-xs lg:table-cell">路由 / 权限</UiTableHead
            ><UiTableHead class="hidden h-8 px-3 text-right text-xs xl:table-cell">排序</UiTableHead
            ><UiTableHead
              class="sticky right-0 before:pointer-events-none before:absolute before:inset-y-0 before:-left-2 before:w-2 before:bg-linear-to-l before:from-border/45 before:to-transparent z-10 h-8 w-28 min-w-28 border-l-[0.5px] border-border/70 bg-card px-3 text-center text-xs"
              >操作</UiTableHead
            ></UiTableRow
          ></UiTableHeader
        >
        <UiTableBody id="menu-tree-rows" class="max-sm:block"
          ><UiTableRow
            v-for="row in rows"
            :key="row.node.id"
            class="border-b-[0.5px] hover:bg-accent! max-sm:flex max-sm:items-start max-sm:justify-between [&>td]:h-11 [&>td]:py-1"
            :class="filtering && !row.match ? 'bg-muted!' : 'bg-card!'"
          >
            <UiTableCell class="min-w-0 flex-1 px-2 max-sm:block max-sm:h-auto! sm:min-w-48 sm:px-3"
              ><div
                class="flex items-center gap-1 pl-[calc(var(--depth)*0.5rem)] sm:pl-[calc(var(--depth)*1rem)]"
                :style="{ '--depth': Math.min(row.depth, 5) }"
              >
                <UiButton
                  v-if="row.node.children.length"
                  variant="ghost"
                  size="icon-sm"
                  class="shrink-0 border-0 text-muted-foreground"
                  :disabled="filtering"
                  :aria-label="`展开或收起${row.node.meta.metaTitle}`"
                  :aria-expanded="filtering || !collapsed.includes(row.node.id)"
                  @click="toggle(row.node.id)"
                  ><RiArrowRightSLine
                    class="size-3.5"
                    :class="{ 'rotate-90': filtering || !collapsed.includes(row.node.id) }"
                    aria-hidden="true" /></UiButton
                ><span v-else class="hidden w-6 shrink-0 sm:block" aria-hidden="true" />
                <div class="min-w-0 flex-1">
                  <div class="flex min-w-0 items-center gap-2">
                    <UiButton
                      variant="link"
                      class="min-h-8 min-w-0 max-w-full justify-start sm:max-w-80 truncate p-0 text-left text-sm font-medium leading-5"
                      :aria-label="`查看${row.node.meta.metaTitle}`"
                      :title="row.node.meta.metaTitle"
                      @click="show($event, 'view', row.node)"
                      >{{ row.node.meta.metaTitle }}</UiButton
                    >
                    <span class="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">ID {{ row.node.id }}</span>
                  </div>
                  <div class="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs leading-4 text-muted-foreground">
                    <StatusBadge v-if="filtering && !row.match">祖先上下文</StatusBadge>
                    <StatusBadge v-if="row.node.meta.hidden" tone="warning">整枝隐藏</StatusBadge>
                    <span v-else-if="row.node.meta.metaHidden">仅藏导航</span>
                    <span class="sm:hidden">{{ menuType(row.node.meta.type) ?? '未知类型' }}</span>
                    <StatusBadge class="md:hidden"
                      :tone="row.node.status === 1 ? 'success' : 'neutral'">
                      {{ row.node.status === 1 ? '启用' : row.node.status === 0 ? '停用' : '未知' }}
                    </StatusBadge>
                    <span v-if="!row.node.permission?.trim()">{{ missingPermission }}</span>
                  </div>
                </div>
              </div></UiTableCell
            >
            <UiTableCell class="hidden px-3 sm:table-cell"
              ><UiBadge variant="outline">{{ menuType(row.node.meta.type) ?? '未知类型' }}</UiBadge></UiTableCell
            >
            <UiTableCell class="hidden px-3 text-center md:table-cell"
              ><StatusBadge
                :tone="row.node.status === 1 ? 'success' : 'neutral'"
                >{{
                  row.node.status === 1 ? '启用' : row.node.status === 0 ? '停用' : '未知'
                }}</StatusBadge
              ></UiTableCell
            >
            <UiTableCell class="hidden px-3 font-mono text-xs lg:table-cell"
              ><p class="max-w-56 truncate" :title="row.node.path">{{ row.node.path }}</p>
              <p class="max-w-56 truncate text-muted-foreground" :title="row.node.permission || '无权限标识'">
                {{ row.node.permission || '无权限标识' }}
              </p></UiTableCell
            ><UiTableCell class="hidden px-3 text-right font-mono tabular-nums xl:table-cell">{{
              row.node.menuOrder
            }}</UiTableCell>
            <UiTableCell
              class="sticky right-0 before:pointer-events-none before:absolute before:inset-y-0 before:-left-2 before:w-2 before:bg-linear-to-l before:from-border/45 before:to-transparent z-10 w-28 min-w-28 border-l-[0.5px] border-border/70 bg-inherit px-1 text-center max-sm:static max-sm:block max-sm:h-auto! max-sm:w-auto max-sm:min-w-0 max-sm:border-0 max-sm:before:hidden"
              >
              <div class="flex items-center justify-end gap-1 sm:justify-center">
                <UiButton
                  v-if="!mobile"
                  type="button"
                  variant="ghost"
                  size="sm"
                  :aria-label="`编辑${row.node.meta.metaTitle}`"
                  :aria-disabled="writeLocked || !row.node.permission?.trim()"
                  :title="!row.node.permission?.trim() ? missingPermission : undefined"
                  @click="show($event, 'edit', row.node)"
                >编辑</UiButton>
                <UiDropdownMenu>
                  <UiDropdownMenuTrigger as-child>
                    <UiButton
                      :id="`menu-actions-${row.node.id}`"
                      variant="ghost"
                      size="icon-sm"
                      :aria-label="`${row.node.meta.metaTitle}的更多操作`"
                    ><RiMoreLine aria-hidden="true" /></UiButton>
                  </UiDropdownMenuTrigger>
                  <UiDropdownMenuContent align="end" class="lg:w-max lg:max-w-80" @close-auto-focus="(event) => (open || deletion) && event.preventDefault()">
                    <UiDropdownMenuItem
                      v-if="mobile"
                      :disabled="writeLocked || !row.node.permission?.trim()"
                      :aria-label="`编辑${row.node.meta.metaTitle}`"
                      @select="show(menuActionTrigger(row.node.id), 'edit', row.node)"
                    >编辑{{ !row.node.permission?.trim() ? '（缺权限标识）' : '' }}</UiDropdownMenuItem>
                    <UiDropdownMenuItem
                      :disabled="writeLocked || Boolean(childBlocker(row.node))"
                      @select="show(menuActionTrigger(row.node.id), 'create', null, row.node)"
                      class="lg:flex-col lg:items-start lg:gap-1"
                    >
                      <span class="lg:whitespace-nowrap">添加子项</span>
                      <span v-if="childBlocker(row.node)" class="text-xs">{{ childBlocker(row.node) }}</span>
                    </UiDropdownMenuItem>
                    <UiDropdownMenuSeparator />
                    <UiDropdownMenuItem
                      variant="destructive"
                      :disabled="writeLocked || Boolean(deleteBlocker(row.node))"
                      :aria-label="`删除${row.node.meta.metaTitle}`"
                      :aria-description="deleteBlocker(row.node)"
                      @select="prepareDelete(menuActionTrigger(row.node.id), row.node)"
                      class="lg:flex-col lg:items-start lg:gap-1"
                    >
                      <span class="lg:whitespace-nowrap">删除</span>
                      <span v-if="deleteBlocker(row.node)" class="text-xs">{{ deleteBlocker(row.node) }}</span>
                    </UiDropdownMenuItem>
                  </UiDropdownMenuContent>
                </UiDropdownMenu>
              </div>
            </UiTableCell
            >
          </UiTableRow></UiTableBody
        >
      </UiTable>
      <p
        v-if="!failed && tree.length"
        class="border-t-[0.5px] border-border/70 px-3 py-2 text-xs text-muted-foreground"
      >
        {{
          filtering
            ? '筛选结果包含祖先节点以保留层级；重置后可手动折叠。'
            : '按层级与排序值展示；目录需先处理子项，再删除。'
        }}
      </p>
    </div>
    <MenuPanel
      v-model:open="open"
      :mode="mode"
      :node="selected"
      :parent="parent"
      :tree="tree"
      :awaiting-read="awaitingRead !== null"
      @saved="saved"
      @read="read"
      @unconfirmed="lockSave"
      @close-auto-focus="restoreSheetFocus"
    />
    <UiDialog
      :open="Boolean(deletion)"
      @update:open="
        (value) => {
          if (!value && !deleting && !checking) deletion = null
        }
      "
      ><UiDialogContent
        :show-close-button="false"
        class="sm:max-w-[400px]"
        @pointer-down-outside.prevent
        @interact-outside.prevent
        @close-auto-focus="restoreDeleteFocus"
        @escape-key-down="
          (event) => {
            if (deleting || checking) event.preventDefault()
          }
        "
        ><UiDialogHeader
          ><UiDialogTitle class="break-words"
            >删除菜单「{{ deletion?.meta.metaTitle }}」？</UiDialogTitle
          ><UiDialogDescription
            >将永久删除此菜单及其独立权限记录，无法在此恢复。子菜单、共享权限和角色引用会阻止删除。</UiDialogDescription
          ></UiDialogHeader
        >
        <p class="text-xs text-muted-foreground">菜单 ID <span class="font-mono tabular-nums">{{ deletion?.id }}</span></p>
        <p v-if="checking" role="status" class="text-sm text-muted-foreground">
          依赖预检中，正在核对菜单和角色引用…
        </p>
        <UiAlert v-else-if="deleteReasons.length" :variant="preflightFailed ? 'destructive' : 'default'"
          :role="preflightFailed ? 'alert' : 'status'"
          :class="!preflightFailed && 'border-status-warning-foreground/25 bg-status-warning-surface text-status-warning-foreground'">
          <UiAlertTitle>暂不能删除</UiAlertTitle>
          <ul class="list-disc space-y-1 pl-5">
            <li v-for="reason in deleteReasons" :key="reason">{{ reason }}</li>
          </ul>
        </UiAlert>
        <p v-else-if="!deleting" role="status" class="text-sm text-muted-foreground">
          依赖预检通过，确认删除时将再次核对。
        </p>
        <UiAlert v-if="sessionChanged || deleteFailure" variant="destructive" role="alert">
          <UiAlertDescription>{{ sessionChanged ? sessionChangedMessage : deleteFailure }}</UiAlertDescription>
        </UiAlert>
        <UiDialogFooter
          ><UiButton v-if="preflightFailed" variant="outline" type="button"
            :aria-disabled="checking || deleting || sessionChanged" @click="recheck">重新检查</UiButton>
          <UiButton variant="outline" :disabled="deleting || checking" @click="deletion = null"
            >取消</UiButton
          ><UiButton
            id="menu-delete-confirm"
            variant="destructive"
            :aria-disabled="deleting || checking || writeLocked || deleteReasons.length > 0"
            @click="remove"
            >{{ deleting ? '正在删除…' : '删除菜单' }}</UiButton
          ></UiDialogFooter
        ></UiDialogContent
      ></UiDialog
    >
  </section>
</template>
