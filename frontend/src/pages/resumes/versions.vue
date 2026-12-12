<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router'
import { useMediaQuery } from '@vueuse/core'
import { RiAddLine, RiArrowLeftLine, RiRefreshLine } from '@remixicon/vue'
import {
  changeResumeVersion, getResume, inspectCommit, inspectResume, resumeHistory,
  type ResumeCommit, type ResumeRecord, type ResumeValidation,
} from '@/api/resume/resume'
import { useSession } from '@/composables/useSession'
import { useResumeImages } from '@/composables/useResumeImages'
import { restoreActionFocus } from '@/lib/rbac-mutations'
import {
  countDuplicateCommits, resumeAssetNames, resumeComparison, resumeFirstParentRelation, resumeLineDiff, resumeMainline, resumePreview, resumeReadMessage, resumeTime,
  resumeWriteConflict, shortCommit,
} from '@/lib/resumes'
import ResumePreview from '@/components/resumes/ResumePreview.vue'

type Action = 'branch' | 'switch' | 'merge' | 'stash' | 'stash/pop' | 'checkout' | 'reset' | 'revert'
const actions: Record<Action, { title: string; description: string; destructive?: boolean }> = {
  branch: { title: '新建版本线', description: '新版本线将从当前版本建立。' },
  switch: { title: '切换版本线', description: '编辑区内容将更新为目标版本线的最新内容。' },
  merge: { title: '合并版本线', description: '使用源版本线内容创建合并版本并更新目标版本线。系统不会自动合并正文冲突。' },
  stash: { title: '暂存草稿', description: '下方已填入当前编辑区正文。可在暂存前编辑，暂存不会创建新版本。' },
  'stash/pop': { title: '取回最近暂存', description: '将取回最近暂存的正文到编辑区。当前版本保持不变，直至你保存取回后的正文。' },
  checkout: { title: '恢复到此版本', description: '此操作会用所选版本的内容替换当前编辑区内容。', destructive: true },
  reset: { title: '回退到此版本', description: '将当前版本线和编辑区回退至所选版本。后续版本可能不再出现在当前版本线上，且会改变版本记录。', destructive: true },
  revert: { title: '以该版本内容新建保存', description: '用所选版本的正文创建一个新版本，保留原有版本记录。' },
}
const route = useRoute()
const router = useRouter()
const session = useSession()
const id = computed(() => String(route.params.id))
const editPath = computed(() => '/resumes/' + id.value + '/edit')
const fromList = computed(() => route.query.from === 'list')
const mobile = useMediaQuery('(max-width: 767px)')
const record = shallowRef<ResumeRecord | null>(null)
const history = shallowRef<ResumeCommit[]>([])
const recent = shallowRef<ResumeCommit[]>([])
const range = shallowRef<ResumeCommit[] | null>(null)
const comparison = shallowRef<{ from: ResumeCommit; to: ResumeCommit } | null>(null)
const validation = shallowRef<ResumeValidation | null>(null)
const debug = shallowRef<Record<string, unknown> | null>(null)
const selection = shallowRef<ResumeCommit | null>(null)
const panel = ref<'snapshot' | 'inspect' | null>(null)
const snapshotImageNames = computed(() => panel.value === 'snapshot'
  ? resumeAssetNames(resumePreview(selection.value?.content ?? '')) : [])
const { images } = useResumeImages(snapshotImageNames)
const operation = ref<Action | null>(null)
const action = computed(() => operation.value ? actions[operation.value] : null)
const from = ref('')
const to = ref('')
const source = ref('')
const target = ref('')
const draft = ref('')
const branchName = ref('')
const filter = ref('')
const mode = ref<'all' | 'recent'>('all')
const advancedOpen = ref(false)
const rangeForm = ref<HTMLElement | null>(null)
const diffList = ref<HTMLElement | null>(null)
const changeIndex = ref(0)
const busy = ref('')
const loadError = ref('')
const detailError = ref('')
const recentReadError = '无法读取最近版本，请重试。'
const feedback = ref('')
const confirmed = ref(false)
const mainHeading = ref<HTMLElement | null>(null)
const writeLocked = ref(false)
let trigger: HTMLElement | null = null
let panelTrigger: HTMLElement | null = null
let rowMenuTrigger: HTMLElement | null = null
let revision = 0
const branchTips = computed(() => record.value?.branches ?? {})
const branches = computed(() => Object.keys(branchTips.value))
const duplicates = computed(() => countDuplicateCommits(history.value))
const items = computed(() => (mode.value === 'all' ? history.value : recent.value)
  .filter(commit => !filter.value || filter.value === commit.branch))
const sourceSnapshot = computed(() => history.value.find(commit => commit.id === branchTips.value[source.value]))
const stashCount = computed(() => record.value?.stashStack?.length ?? 0)
const mainline = computed(() => resumeMainline(branchTips.value[record.value?.currentBranch ?? ''], history.value))
const canReset = computed(() => !!selection.value && mainline.value.has(selection.value.id))
const checkoutBranches = computed(() => Object.entries(branchTips.value)
  .filter(([, tip]) => tip === selection.value?.id).map(([name]) => name))
const revertSnapshot = computed(() => history.value.find(commit => commit.id === selection.value?.parentCommits?.[0]))
const rangeRelation = computed(() => comparison.value
  ? resumeFirstParentRelation(comparison.value.from.id, comparison.value.to.id, history.value)
  : null)
const lineDiff = computed(() => comparison.value
  ? resumeLineDiff(comparison.value.from.content ?? '', comparison.value.to.content ?? '')
  : null)
const lineMarkers = { added: '+', removed: '−', unchanged: ' ' }
const lineLabels = { added: '新增', removed: '删除', unchanged: '未变' }
const lineColors = { added: 'bg-status-success-surface', removed: 'bg-status-danger-surface', unchanged: '' }
const canConfirm = computed(() => {
  if (!operation.value || busy.value || writeLocked.value) return false
  if (operation.value === 'branch') return !!branchName.value.trim() && !branches.value.includes(branchName.value.trim())
  if (operation.value === 'switch') return !!target.value && target.value !== record.value?.currentBranch
  if (operation.value === 'merge') return !!sourceSnapshot.value && !!target.value && target.value !== source.value && confirmed.value
  if (operation.value === 'reset') return canReset.value && confirmed.value
  if (operation.value === 'checkout') return confirmed.value
  if (operation.value === 'revert') return !!revertSnapshot.value && !!record.value?.headCommit
  return true
})

watch([source, target], () => { confirmed.value = false }, { flush: 'sync' })
const selectedPair = computed(() => {
  if (!from.value || !to.value || from.value === to.value) return null
  const start = history.value.find(item => item.id === from.value)
  const end = history.value.find(item => item.id === to.value)
  return start && end ? resumeComparison(start, end, history.value) : null
})
watch([from, to], () => { range.value = comparison.value = null })
watch(selectedPair, pair => {
  if (!pair || pair.from.id === from.value) return
  from.value = pair.from.id
  to.value = pair.to.id
})

async function read(reset = false) {
  const generation = revision
  const owner = session.capture()
  const key = id.value
  const isCurrent = () => generation === revision && key === id.value && session.owns(owner)
  loadError.value = ''
  range.value = comparison.value = null
  if (reset) {
    record.value = null
    history.value = recent.value = []
    range.value = validation.value = null
    panel.value = operation.value = null
    mode.value = 'all'
    filter.value = from.value = to.value = feedback.value = ''
  }
  try {
    const refreshRecent = mode.value === 'recent'
    if (refreshRecent) recent.value = []
    const [item, commits, latest] = await Promise.all([
      getResume(key), resumeHistory(key), refreshRecent ? resumeHistory(key, true).catch(() => null) : undefined,
    ])
    if (!isCurrent()) return false
    record.value = item
    history.value = commits
    if (latest === null) detailError.value = recentReadError
    else if (latest) recent.value = latest
    writeLocked.value = false
    return true
  } catch (cause) {
    if (isCurrent()) {
      loadError.value = resumeReadMessage(cause)
      writeLocked.value = true
    }
    return false
  }
}

async function refresh(reset = false) {
  if (busy.value && !reset) return
  const generation = reset ? ++revision : revision
  busy.value = 'load'
  detailError.value = ''
  try {
    await read(reset)
  } finally {
    if (generation === revision) busy.value = ''
  }
}

watch(id, () => void refresh(true))
onMounted(() => void refresh(true))
onUnmounted(() => { revision++ })
onBeforeRouteLeave(() => !busy.value.startsWith('write') || session.state.value.invalidated === true)
onBeforeRouteUpdate((to, from) => to.params.id === from.params.id || !busy.value.startsWith('write'))

async function readRecent() {
  if (busy.value) return
  const generation = revision
  busy.value = 'recent'
  detailError.value = ''
  const key = id.value
  const owner = session.capture()
  try {
    const commits = await resumeHistory(key, true)
    if (generation === revision && key === id.value && session.owns(owner)) {
      recent.value = commits
      mode.value = 'recent'
    }
  } catch {
    if (generation === revision) detailError.value = recentReadError
  } finally {
    if (generation === revision) busy.value = ''
  }
}

function versionLabel(commit: ResumeCommit) {
  return [resumeTime(commit.commitTime), commit.branch || '—', shortCommit(commit.id)].join(' · ')
}

function showChange(index: number) {
  changeIndex.value = index
  const list = diffList.value
  const line = lineDiff.value?.changes[index]
  if (!list || line === undefined) return
  const row = list.children[line] as HTMLElement
  list.scrollTop = row.offsetTop - list.clientHeight / 3
  row.scrollIntoView({ block: 'nearest' })
  row.focus({ preventScroll: true })
}

async function readRange() {
  if (!selectedPair.value || busy.value) return
  detailError.value = ''
  range.value = null
  changeIndex.value = 0
  comparison.value = selectedPair.value
  void nextTick(() => {
    if (lineDiff.value?.changes.length) {
      diffList.value?.scrollIntoView({ block: 'nearest' })
      showChange(0)
    } else {
      rangeForm.value?.scrollIntoView({ block: 'start' })
    }
  })
  if (rangeRelation.value === 'separate') return
  const { from: baseline, to: result } = comparison.value
  const reverse = rangeRelation.value === 'reverse'
  const generation = revision
  busy.value = 'range'
  const key = id.value
  const owner = session.capture()
  try {
    const commits = await resumeHistory(key, false, {
      fromCommit: reverse ? result.id : baseline.id, toCommit: reverse ? baseline.id : result.id,
    })
    if (generation === revision && key === id.value && session.owns(owner)) range.value = commits
  } catch {
    if (generation === revision) detailError.value = '暂时无法读取版本区间。'
  } finally {
    if (generation === revision) busy.value = ''
  }
}

async function inspect(commit?: ResumeCommit, event?: Event, focusTarget?: HTMLElement | null) {
  if (busy.value) return
  const generation = revision
  if (event) panelTrigger = focusTarget ?? (event.currentTarget as HTMLElement)
  busy.value = 'inspect'
  detailError.value = ''
  const key = id.value
  const owner = session.capture()
  const isCurrent = () => generation === revision && key === id.value && session.owns(owner)
  try {
    if (commit) {
      const result = await inspectCommit(key, commit.id)
      if (!isCurrent()) return
      debug.value = result
      selection.value = commit
      panel.value = 'inspect'
    } else {
      if (!(await read()) || !isCurrent()) return
      const result = await inspectResume(key)
      if (!isCurrent()) return
      validation.value = result
      selection.value = null
      panel.value = 'inspect'
    }
  } catch {
    if (generation === revision) detailError.value = '暂时无法完成版本诊断，请重试。'
  } finally {
    if (generation === revision) busy.value = ''
  }
}

function showSnapshot(commit: ResumeCommit, event: MouseEvent) {
  panelTrigger = event.currentTarget as HTMLElement
  selection.value = commit
  panel.value = 'snapshot'
}

function pickCompare(commit: ResumeCommit) {
  if (from.value === commit.id) from.value = ''
  else if (to.value === commit.id) to.value = ''
  else if (!from.value) from.value = commit.id
  else if (!to.value) to.value = commit.id
  else {
    from.value = commit.id
    to.value = ''
  }
  if (from.value && to.value) {
    void nextTick(() => {
      rangeForm.value?.scrollIntoView({ block: 'start' })
      rangeForm.value?.querySelector<HTMLButtonElement>('button[type="submit"]')?.focus({ preventScroll: true })
    })
  }
}

function rememberRowMenu(event: Event) {
  rowMenuTrigger = event.currentTarget as HTMLElement
}

function open(kind: Action, event: Event, commit?: ResumeCommit, focusTarget?: HTMLElement | null) {
  if (busy.value || writeLocked.value) return
  trigger = focusTarget ?? (event.currentTarget as HTMLElement)
  selection.value = commit ?? null
  branchName.value = source.value = ''
  target.value = record.value?.currentBranch ?? ''
  draft.value = record.value?.content ?? ''
  confirmed.value = false
  operation.value = kind
}

async function submit() {
  const command = operation.value
  const commit = selection.value
  if (!command || !canConfirm.value) return
  busy.value = 'write'
  detailError.value = feedback.value = ''
  const key = id.value
  const owner = session.capture()
  const previous = record.value
  const previousStash = stashCount.value
  const revision = record.value?.workspaceRevision
  let result: string | undefined
  try {
    if (command === 'branch') await changeResumeVersion(key, 'branch', { name: branchName.value.trim() }, revision)
    else if (command === 'switch') await changeResumeVersion(key, 'switch', { branch: target.value }, revision)
    else if (command === 'merge') result = await changeResumeVersion(key, 'merge', { source: source.value, target: target.value }, revision)
    else if (command === 'stash') await changeResumeVersion(key, 'stash', { content: draft.value }, revision)
    else if (command === 'stash/pop') result = await changeResumeVersion(key, 'stash/pop', undefined, revision)
    else if (commit) result = await changeResumeVersion(key, command, { commitId: commit.id }, revision)
    if (key !== id.value || !session.owns(owner)) return
    operation.value = null
    mode.value = 'all'
    range.value = validation.value = null
    panel.value = null
    if (command === 'stash/pop' && typeof result === 'string') {
      busy.value = ''
      await router.push(editPath.value)
      return
    }
    const updated = await read()
    const current = record.value
    const verified = updated && current && (() => {
      switch (command) {
        case 'branch': return current.branches?.[branchName.value.trim()] === previous?.headCommit
        case 'switch': return current.currentBranch === target.value
        case 'merge': return current.branches?.[target.value] === result
        case 'stash': return stashCount.value > previousStash
        case 'checkout': return current.headCommit === commit?.id
        case 'reset': return current.headCommit === commit?.id && current.branches?.[current.currentBranch ?? ''] === commit?.id
        case 'revert': return current.headCommit === result
        default: return false
      }
    })()
    if (verified) feedback.value = '操作成功，已重新读取版本状态。'
    else detailError.value = '操作已被接收，重读时未能确认预期结果。请核对版本状态。'
  } catch (cause) {
    if (key === id.value && session.owns(owner)) {
      const conflict = resumeWriteConflict(cause)
      range.value = validation.value = null
      await read()
      operation.value = null
      detailError.value = conflict
        ? '另一个标签页或设备已保存新版本，本次操作未执行。请核对最新版本后重试。'
        : '操作结果未确认，已尝试重读版本。请核对后再操作。'
    }
  } finally {
    busy.value = ''
  }
}
</script>

<template>
  <section class="flex min-w-0 flex-col gap-3" aria-labelledby="resume-versions-title">
    <header class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
      <UiButton as-child variant="ghost" size="sm" class="-ml-2 h-7 px-2 text-xs"><RouterLink :to="fromList ? '/resumes' : editPath"><RiArrowLeftLine data-icon="inline-start" />{{ fromList ? '返回列表' : '返回编辑器' }}</RouterLink></UiButton>
      <h1 id="resume-versions-title" ref="mainHeading" tabindex="-1" class="text-2xl font-semibold tracking-tight">版本历史</h1>
      <p v-if="record" class="min-w-0 flex-1 truncate text-xs text-muted-foreground" :title="record.title">
        <span class="font-medium text-foreground">{{ record.title }}</span>
        <span aria-hidden="true"> · </span>版本 <span class="font-mono">{{ shortCommit(record.headCommit) }}</span> 为当前版本
      </p>
    </header>

    <UiCollapsible v-if="record" v-model:open="advancedOpen" class="border bg-card">
      <UiCollapsibleTrigger as-child>
        <UiButton variant="ghost" size="sm" class="h-8 w-full justify-between px-2.5 text-xs"><span>高级版本操作</span><span class="font-normal text-muted-foreground">{{ advancedOpen ? '收起' : '展开' }}</span></UiButton>
      </UiCollapsibleTrigger>
      <UiCollapsibleContent>
        <div class="flex flex-col gap-3 border-t p-3">
          <div class="flex flex-col gap-1.5">
            <h2 class="text-sm font-medium">版本线</h2>
            <p class="text-xs text-muted-foreground">当前版本线：<UiBadge variant="secondary">{{ record.currentBranch ?? '—' }}</UiBadge></p>
            <div class="flex flex-wrap gap-1.5">
              <UiButton variant="outline" size="sm" :disabled="Boolean(busy) || branches.length < 2 || writeLocked" @click="open('switch', $event)">切换版本线</UiButton>
              <UiButton variant="outline" size="sm" :disabled="Boolean(busy) || writeLocked" @click="open('merge', $event)">合并版本线</UiButton>
              <UiButton variant="outline" size="sm" :disabled="Boolean(busy) || writeLocked" @click="open('branch', $event)"><RiAddLine data-icon="inline-start" />新建版本线</UiButton>
              <UiButton variant="outline" size="sm" :disabled="Boolean(busy)" @click="inspect(undefined, $event)">检查版本完整性</UiButton>
            </div>
          </div>
          <UiSeparator />
          <div class="flex flex-col gap-1.5">
            <h2 class="text-sm font-medium">暂存草稿</h2>
            <p class="text-xs text-muted-foreground">已暂存 {{ stashCount }} 项，暂存不会创建新版本。</p>
            <div class="flex flex-wrap gap-1.5">
              <UiButton variant="outline" size="sm" :disabled="Boolean(busy) || writeLocked" @click="open('stash', $event)">暂存当前正文</UiButton>
              <UiButton variant="outline" size="sm" :disabled="Boolean(busy) || !stashCount || writeLocked" @click="open('stash/pop', $event)">取回最近暂存</UiButton>
            </div>
          </div>
        </div>
      </UiCollapsibleContent>
    </UiCollapsible>

    <UiAlert v-if="loadError || detailError" variant="destructive" role="alert">
      <UiAlertDescription class="flex flex-wrap items-center gap-2">
        {{ loadError || detailError }}
        <UiButton v-if="loadError" variant="outline" size="sm" :disabled="Boolean(busy)" @click="refresh()">重新读取</UiButton>
      </UiAlertDescription>
    </UiAlert>
    <p v-if="feedback" role="status" class="text-xs text-muted-foreground">{{ feedback }}</p>
    <UiSkeleton v-if="busy === 'load' && !record" role="status" aria-label="正在读取版本历史" class="h-64" />
    <div v-if="record" class="flex min-w-0 flex-col gap-3">
      <section aria-labelledby="commit-list-title" class="flex min-w-0 flex-col border bg-card">
        <header class="flex min-h-10 flex-wrap items-center justify-between gap-2 border-b px-2.5 py-1.5">
          <div class="flex items-baseline gap-1.5">
            <h2 id="commit-list-title" class="text-sm font-semibold">版本记录</h2>
            <span class="text-xs tabular-nums text-muted-foreground">{{ items.length }} 个</span>
          </div>
          <div class="flex min-w-0 flex-wrap items-center gap-1">
            <UiButton variant="outline" size="sm" :aria-pressed="mode === 'all'" :disabled="Boolean(busy)" @click="mode = 'all'">全部版本</UiButton>
            <UiButton variant="outline" size="sm" :aria-pressed="mode === 'recent'" :disabled="Boolean(busy)" @click="readRecent">最近 10 个版本</UiButton>
            <UiSelect v-if="advancedOpen" v-model="filter" wrapper-class="w-auto" class="h-8" aria-label="筛选版本线">
              <option value="">全部版本线</option><option v-for="name in branches" :key="name">{{ name }}</option>
            </UiSelect>
            <UiButton variant="ghost" size="icon-sm" :disabled="Boolean(busy)" aria-label="刷新版本记录" title="刷新版本记录" @click="refresh()"><RiRefreshLine aria-hidden="true" /></UiButton>
          </div>
        </header>
        <p v-if="!items.length" class="p-3 text-xs text-muted-foreground">没有匹配的版本。</p>
        <ol v-else class="divide-y">
          <li v-for="(item, index) in items" :key="item.id + '-' + index" class="flex min-w-0 flex-col gap-2 px-2.5 py-2.5 sm:min-h-16 sm:flex-row sm:items-center sm:gap-3">
            <div class="min-w-0 flex-1">
              <div class="flex min-w-0 flex-wrap items-center gap-1.5">
                <button type="button" class="min-w-0 max-w-full truncate text-left text-sm font-medium leading-5 hover:underline"
                  :title="item.message || '无修改说明'" @click="showSnapshot(item, $event)">{{ item.message || '无修改说明' }}</button>
                <UiBadge v-if="from === item.id" variant="secondary">版本 A</UiBadge>
                <UiBadge v-if="to === item.id" variant="secondary">版本 B</UiBadge>
                <UiBadge v-if="item.id === record.headCommit" variant="secondary">当前版本</UiBadge>
                <UiBadge v-if="item.commitType === 'merge'" variant="secondary">合并版本</UiBadge>
              </div>
              <p class="mt-1 flex min-w-0 items-center gap-x-2 overflow-hidden whitespace-nowrap text-xs text-muted-foreground">
                <span class="shrink-0 font-mono" :title="item.id">版本 {{ shortCommit(item.id) }}</span>
                <span class="min-w-0 truncate" :title="item.branch ?? undefined">{{ item.branch ?? '—' }}</span>
                <span v-if="item.author" class="min-w-0 truncate" :title="item.author">{{ item.author }}</span>
                <time class="shrink-0 tabular-nums" :datetime="item.commitTime === undefined ? undefined : String(item.commitTime)">{{ resumeTime(item.commitTime) }}</time>
              </p>
            </div>
            <div class="flex flex-wrap items-center gap-1 sm:shrink-0">
              <UiButton variant="outline" size="sm" @click="showSnapshot(item, $event)">查看内容</UiButton>
              <UiButton :variant="from === item.id || to === item.id ? 'secondary' : 'outline'" size="sm" :disabled="Boolean(busy)" :aria-pressed="from === item.id || to === item.id" @click="pickCompare(item)">选作对比</UiButton>
              <UiDropdownMenu>
                <UiDropdownMenuTrigger as-child>
                  <UiButton variant="ghost" size="sm" :disabled="Boolean(busy)"
                    :aria-label="'更多版本操作：' + (item.message || shortCommit(item.id))"
                    @focus="rememberRowMenu" @pointerdown="rememberRowMenu">更多</UiButton>
                </UiDropdownMenuTrigger>
                <UiDropdownMenuContent align="end" class="w-72">
                  <UiDropdownMenuItem class="items-start"
                    :disabled="Boolean(busy) || writeLocked || !item.parentCommits?.length"
                    @select="open('revert', $event, item, rowMenuTrigger)">
                    <span class="flex flex-col gap-0.5">
                      <span>以该版本内容新建保存</span>
                      <span class="text-xs font-normal opacity-70">创建新版本，保留现有记录</span>
                    </span>
                  </UiDropdownMenuItem>
                  <UiDropdownMenuItem :disabled="Boolean(busy)" @select="inspect(item, $event, rowMenuTrigger)">版本诊断</UiDropdownMenuItem>
                  <UiDropdownMenuSeparator />
                  <UiDropdownMenuLabel>会改动编辑区或版本线</UiDropdownMenuLabel>
                  <UiDropdownMenuItem variant="destructive" class="items-start"
                    :disabled="Boolean(busy) || writeLocked" @select="open('checkout', $event, item, rowMenuTrigger)">
                    <span class="flex flex-col gap-0.5">
                      <span>恢复到此版本</span>
                      <span class="text-xs font-normal opacity-70">用该版本内容替换编辑区</span>
                    </span>
                  </UiDropdownMenuItem>
                  <UiDropdownMenuItem variant="destructive" class="items-start"
                    :disabled="Boolean(busy) || writeLocked || !mainline.has(item.id)"
                    @select="open('reset', $event, item, rowMenuTrigger)">
                    <span class="flex flex-col gap-0.5">
                      <span>回退到此版本</span>
                      <span class="text-xs font-normal opacity-70">改写版本线，可能隐藏后续版本</span>
                    </span>
                  </UiDropdownMenuItem>
                </UiDropdownMenuContent>
              </UiDropdownMenu>
            </div>
          </li>
        </ol>
      </section>

      <form ref="rangeForm" aria-labelledby="commit-range-title" class="flex min-w-0 flex-col scroll-mt-16 border bg-card" @submit.prevent="readRange">
        <header class="flex min-h-10 items-center border-b px-2.5 py-1.5">
          <h2 id="commit-range-title" class="text-sm font-semibold">比较版本</h2>
        </header>
        <div class="flex flex-1 flex-col gap-2 p-2.5">
          <p class="text-xs leading-normal text-muted-foreground">选择两个版本，按保存时间从早到晚比较。时间相同或缺失时，优先按前后关系排序。</p>
          <div class="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
            <UiField class="gap-1">
              <UiFieldLabel for="range-from" class="text-xs">版本 A（较早版本）</UiFieldLabel>
              <UiSelect id="range-from" v-model="from" :disabled="Boolean(busy)"><option value="">选择版本</option><option v-for="(item, index) in history" :key="index" :value="item.id">{{ versionLabel(item) }} · {{ item.message }}</option></UiSelect>
            </UiField>
            <UiField class="gap-1">
              <UiFieldLabel for="range-to" class="text-xs">版本 B（较晚版本）</UiFieldLabel>
              <UiSelect id="range-to" v-model="to" :disabled="Boolean(busy)"><option value="">选择版本</option><option v-for="(item, index) in history" :key="index" :value="item.id">{{ versionLabel(item) }} · {{ item.message }}</option></UiSelect>
            </UiField>
          </div>
          <UiButton type="submit" size="sm" class="self-start" :disabled="Boolean(busy) || !selectedPair">比较</UiButton>
          <p v-if="rangeRelation === 'separate'" role="status" class="text-xs">两个版本不在同一条版本线上。下方仍可比较正文。</p>
          <p v-else-if="rangeRelation === 'reverse'" role="status" class="text-xs">时间顺序与版本沿革相反，区间记录按版本沿革显示。</p>
          <section v-if="lineDiff" aria-labelledby="line-diff-title" class="flex min-w-0 flex-col gap-1.5 text-xs">
            <div class="flex flex-wrap items-center gap-2">
              <h3 id="line-diff-title" class="text-sm font-medium wrap-anywhere">
                正文逐行对比
                <span v-if="comparison" class="block text-xs font-normal tabular-nums">
                  版本 A {{ versionLabel(comparison.from) }} → 版本 B {{ versionLabel(comparison.to) }}
                </span>
              </h3>
              <span role="status">{{ lineDiff.changes.length ? `第 ${changeIndex + 1} / ${lineDiff.changes.length} 处变化` : '正文相同' }}</span>
              <template v-if="lineDiff.changes.length > 1">
                <UiButton type="button" variant="outline" size="sm" :disabled="!changeIndex" @click="showChange(changeIndex - 1)">上一处</UiButton>
                <UiButton type="button" variant="outline" size="sm" :disabled="changeIndex >= lineDiff.changes.length - 1" @click="showChange(changeIndex + 1)">下一处</UiButton>
              </template>
            </div>
            <p v-if="lineDiff.limited" class="text-xs text-muted-foreground">改动区间较大，中间部分按整段删除和新增显示。</p>
            <p v-if="!lineDiff.lines.length" class="text-muted-foreground">两份正文均为空。</p>
            <ul v-else ref="diffList" tabindex="0" aria-label="逐行正文差异" class="relative max-h-[55dvh] scroll-mt-36 overflow-auto border font-mono text-sm">
              <li v-for="(line, index) in lineDiff.lines" :key="index" tabindex="-1" class="relative flex gap-2 px-2 py-0.5 focus:outline-2 focus:-outline-offset-2 focus:outline-ring" :class="lineColors[line.kind]">
                <span aria-hidden="true" class="w-3 shrink-0 whitespace-pre">{{ lineMarkers[line.kind] }}</span>
                <span class="sr-only">{{ lineLabels[line.kind] }}</span>
                <span class="min-w-0 whitespace-pre-wrap wrap-anywhere">{{ line.text }}</span>
              </li>
            </ul>
          </section>
          <div v-if="range" role="status" class="flex flex-col gap-1 text-xs">
            共 {{ range.length }} 个版本
            <ul class="flex max-h-24 flex-col gap-0.5 overflow-auto text-xs text-muted-foreground">
              <li v-for="(item, index) in range" :key="index" class="break-words">版本 {{ shortCommit(item.id) }} · {{ item.message }}</li>
            </ul>
          </div>
        </div>
      </form>
    </div>

    <UiSheet :open="panel !== null" @update:open="!$event && (panel = null)">
      <UiSheetContent :side="mobile ? 'bottom' : 'right'" :class="panel === 'snapshot' ? 'max-h-dvh overflow-hidden data-[side=bottom]:h-dvh data-[side=right]:w-full data-[side=right]:sm:max-w-4xl' : 'max-h-[85dvh] w-full overflow-auto sm:max-w-xl'" @close-auto-focus="restoreActionFocus($event, panelTrigger, mainHeading)">
        <UiSheetHeader class="max-h-[25dvh] shrink-0 overflow-auto wrap-anywhere">
          <UiSheetTitle>{{ panel === 'snapshot' ? '查看版本内容' : selection ? '版本诊断' : '完整性检查' }}</UiSheetTitle>
          <UiSheetDescription>{{ selection ? '版本 ' + shortCommit(selection.id) + ' · ' + (selection.message ?? '') : '检查当前版本、版本线及版本引用。' }}</UiSheetDescription>
        </UiSheetHeader>
        <ResumePreview v-if="panel === 'snapshot' && selection" reader :content="selection.content ?? ''" :images="images" :theme-id="record?.themeId" />
        <div v-else class="flex flex-col gap-4 px-4 pb-6">
          <dl v-if="selection && debug" class="flex flex-col gap-2 text-sm">
            <div>版本存在 · {{ debug.commitExists === true ? '是' : '否' }}</div>
            <div>前序版本数 · {{ typeof debug.parentCount === 'number' ? debug.parentCount : '—' }}</div>
            <div>当前版本线 · {{ typeof debug.currentBranch === 'string' ? debug.currentBranch : '—' }}</div>
            <div>当前版本 · {{ typeof debug.headCommit === 'string' ? '版本 ' + shortCommit(debug.headCommit) : '—' }}</div>
          </dl>
          <template v-else-if="validation">
            <UiAlert :variant="validation.isValid ? 'default' : 'destructive'"><UiAlertDescription>{{ validation.isValid ? '未发现完整性错误。' : '检测到完整性异常，请核对版本线和版本引用。' }}</UiAlertDescription></UiAlert>
            <ul class="flex flex-col gap-2 text-sm">
              <li>版本线数 · {{ validation.branchCount ?? '—' }}</li><li>孤立版本 · {{ validation.orphanCommits ?? '—' }}</li><li>重复版本 ID · {{ duplicates }}</li>
            </ul>
            <div v-if="validation.errors?.length" class="text-sm">
              <h3 class="font-medium text-destructive">错误</h3>
              <ul class="list-disc space-y-1 pl-5 wrap-anywhere"><li v-for="(error, index) in validation.errors" :key="index">{{ error }}</li></ul>
            </div>
            <div v-if="validation.warnings?.length" class="text-sm">
              <h3 class="font-medium">警告</h3>
              <ul class="list-disc space-y-1 pl-5 wrap-anywhere"><li v-for="(warning, index) in validation.warnings" :key="index">{{ warning }}</li></ul>
            </div>
            <div class="flex flex-wrap gap-2">
              <UiButton variant="outline" :disabled="Boolean(busy)" @click="inspect()">重新校验</UiButton>
            </div>
          </template>
        </div>
      </UiSheetContent>
    </UiSheet>

    <UiDialog :open="operation !== null" @update:open="!$event && !busy && (operation = null)">
      <UiDialogContent :show-close-button="!busy" @interact-outside.prevent @escape-key-down="busy && $event.preventDefault()" @close-auto-focus="restoreActionFocus($event, trigger, mainHeading)">
        <UiDialogHeader>
          <UiDialogTitle>{{ action?.title }}</UiDialogTitle><UiDialogDescription>{{ action?.description }}</UiDialogDescription>
        </UiDialogHeader>
        <form class="flex flex-col gap-3" @submit.prevent="submit">
          <UiField v-if="operation === 'branch'">
            <UiFieldLabel for="new-resume-branch">版本线名称</UiFieldLabel><UiInput id="new-resume-branch" v-model="branchName" maxlength="80" :disabled="Boolean(busy)" required />
          </UiField>
          <UiField v-if="operation === 'merge'">
            <UiFieldLabel for="merge-source">源版本线</UiFieldLabel>
            <UiSelect id="merge-source" v-model="source" :disabled="Boolean(busy)"><option value="">选择源版本线</option><option v-for="name in branches" :key="name">{{ name }}</option></UiSelect>
          </UiField>
          <UiField v-if="operation === 'merge' || operation === 'switch'">
            <UiFieldLabel for="version-target">目标版本线</UiFieldLabel>
            <UiSelect id="version-target" v-model="target" :disabled="Boolean(busy)"><option v-for="name in branches" :key="name">{{ name }}</option></UiSelect>
          </UiField>
          <details v-if="operation === 'merge' && sourceSnapshot" class="border p-2 text-sm">
            <summary>核对源内容 · 版本 {{ shortCommit(sourceSnapshot.id) }} → 版本 {{ shortCommit(branchTips[target]) }}</summary>
            <pre class="mt-2 max-h-44 overflow-auto whitespace-pre-wrap break-words">{{ sourceSnapshot.content }}</pre>
          </details>
          <label v-if="operation === 'merge'" for="confirm-version-action" class="flex items-start gap-2 text-sm">
            <UiCheckbox id="confirm-version-action" :model-value="confirmed" :disabled="Boolean(busy)" class="mt-1" @update:model-value="confirmed = $event === true" />
            我已核对源内容，确认合并
          </label>
          <UiField v-if="operation === 'stash'">
            <UiFieldLabel for="version-stash">要暂存的正文</UiFieldLabel><UiTextarea id="version-stash" v-model="draft" :disabled="Boolean(busy)" />
          </UiField>
          <p v-if="selection" class="font-mono text-xs text-muted-foreground">版本 {{ shortCommit(selection.id) }} · {{ selection.message }}</p>
          <p v-if="operation === 'checkout'" class="text-sm wrap-anywhere">
            <template v-if="checkoutBranches.length === 1">当前版本线将指向「{{ checkoutBranches[0] }}」的最新版本，下一次保存会推进该版本线。</template>
            <template v-else-if="checkoutBranches.length > 1">这是多个版本线的最新版本（{{ checkoutBranches.join('、') }}）。服务器会选定其中一个作为当前版本线，下一次保存会推进该版本线。</template>
            <template v-else>编辑区将基于所选版本更新，当前版本线暂时保留。下一次保存会基于所选版本创建新版本并移动当前版本线，原先的部分版本可能从该版本线脱离。</template>
          </p>
          <div v-if="operation === 'revert'" class="flex flex-col gap-2 text-sm">
            <template v-if="revertSnapshot">
              <p class="font-medium">将恢复的前序版本 · 版本 {{ shortCommit(revertSnapshot.id) }}</p>
              <pre tabindex="0" aria-label="前序版本正文" class="max-h-40 overflow-auto whitespace-pre-wrap wrap-anywhere border p-2">{{ revertSnapshot.content || '（正文为空）' }}</pre>
            </template>
            <p v-else>找不到前序版本，无法新建保存。</p>
          </div>
          <div v-if="operation === 'reset' && selection" class="flex flex-col gap-2 text-sm">
            <p class="font-medium">目标版本摘要</p>
            <pre tabindex="0" aria-label="目标版本摘要" class="max-h-32 overflow-auto whitespace-pre-wrap wrap-anywhere border p-2">{{ selection.content ? selection.content.slice(0, 400) + (selection.content.length > 400 ? '…' : '') : '（正文为空）' }}</pre>
          </div>
          <label v-if="operation === 'reset' || operation === 'checkout'" for="confirm-version-action" class="flex items-start gap-2 text-sm">
            <UiCheckbox id="confirm-version-action" :model-value="confirmed" :disabled="Boolean(busy)" class="mt-1" @update:model-value="confirmed = $event === true" />
            我已核对目标版本，确认替换当前正文
          </label>
          <UiDialogFooter>
            <UiButton type="button" variant="outline" :disabled="Boolean(busy)" @click="operation = null">取消</UiButton>
            <UiButton type="submit" :variant="action?.destructive ? 'destructive' : 'default'" :disabled="!busy && !canConfirm" :loading="Boolean(busy)">{{ busy ? '正在处理…' : action?.title }}</UiButton>
          </UiDialogFooter>
        </form>
      </UiDialogContent>
    </UiDialog>
  </section>
</template>
