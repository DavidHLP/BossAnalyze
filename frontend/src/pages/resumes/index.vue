<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import { RiAddLine, RiRefreshLine } from '@remixicon/vue'
import { createResume, deleteResume, getResume, listResumes, renameResume, resumeHistory, type ResumeRecord } from '@/api/resume/resume'
import { useSession } from '@/composables/useSession'
import { mutationResultUnknown, restoreActionFocus } from '@/lib/rbac-mutations'
import { resumeCopyContent, resumeCopyFromServer, resumeCopyTitle } from '@/lib/resume-copy'
import { importResumeText, resumeBlank, resumeSkeleton } from '@/lib/resume-import'
import { resumeListReadback, resumeReadMessage, resumeStamp, resumeTime, shortCommit, type ResumeListChange } from '@/lib/resumes'

const router = useRouter()
const session = useSession()
const resumes = ref<ResumeRecord[]>([])
const pending = ref(true)
const loadError = ref('')
const notice = ref('')
const query = ref('')
const branch = ref('')
const sort = ref('recent')
const applied = ref({ query: '', branch: '', sort: 'recent' })
const branches = computed(() => [...new Set(resumes.value.map(item => item.currentBranch).filter(Boolean))])
const results = computed(() => resumes.value
  .filter(item => item.title.toLowerCase().includes(applied.value.query.toLowerCase()) &&
    (!applied.value.branch || applied.value.branch === item.currentBranch))
  .sort((a, b) => applied.value.sort === 'title' ? a.title.localeCompare(b.title, 'zh-CN') :
    resumeStamp(b.updatedAt ?? b.createdAt) - resumeStamp(a.updatedAt ?? a.createdAt)))
const latestActivity = computed(() => [...resumes.value]
  .sort((a, b) => resumeStamp(b.updatedAt ?? b.createdAt) - resumeStamp(a.updatedAt ?? a.createdAt))
  .slice(0, 5))
function compactResumeTime(value: string | number | undefined) {
  return resumeTime(value).slice(5, 16)
}
const dialog = ref<'create' | 'copy' | 'rename' | 'delete' | null>(null)
const selected = ref<ResumeRecord | null>(null)
const copyPreview = computed(() => selected.value
  ? resumeCopyContent(selected.value.content ?? '')
  : { content: '', imageCount: 0 })
const title = ref('')
const entry = ref<'blank' | 'skeleton' | 'paste'>('blank')
const importSource = ref('')
const importPreview = ref('')
const committing = ref(false)
const unverified = shallowRef<ResumeListChange | null>(null)
const writeDisabled = computed(() => pending.value || committing.value || Boolean(loadError.value || unverified.value))
const dialogError = ref('')
const dialogTitle = computed(() => dialog.value === 'delete' ? '删除简历'
  : dialog.value === 'rename' ? '重命名简历'
  : dialog.value === 'copy' ? '复制简历' : '新建简历')
const entries = [
  { value: 'blank', label: '空白' },
  { value: 'skeleton', label: '标准骨架' },
  { value: 'paste', label: '粘贴现有简历' },
] as const
watch(importSource, value => {
  const imported = importResumeText(value)
  importPreview.value = imported.content
  if (!title.value.trim() && imported.title) title.value = imported.title
})

function createContent(name: string) {
  if (entry.value === 'paste') return importPreview.value
  return entry.value === 'skeleton' ? resumeSkeleton(name) : resumeBlank(name)
}

function resetCreateDraft() {
  entry.value = 'blank'
  importSource.value = ''
  importPreview.value = ''
  title.value = ''
}
const mainHeading = ref<HTMLElement | null>(null)
let trigger: HTMLElement | null = null
let rowMenuTrigger: HTMLElement | null = null
let loadingVersion = 0
let mounted = true

async function load() {
  const version = ++loadingVersion
  const owner = session.capture()
  pending.value = true
  loadError.value = ''
  try {
    const items = await listResumes()
    if (version !== loadingVersion || !session.owns(owner)) return
    resumes.value = items
    return items
  } catch (cause) {
    if (version === loadingVersion) loadError.value = resumeReadMessage(cause)
  } finally {
    if (version === loadingVersion) pending.value = false
  }
}
onMounted(load)
onUnmounted(() => { mounted = false; loadingVersion++ })

const operationLabel = { create: '创建简历', copy: '复制简历', rename: '重命名简历', delete: '删除简历' }
const writeConfirmed = { create: '简历已创建。', copy: '简历副本已创建。', rename: '简历已重命名。', delete: '简历已删除。' }

async function refreshList() {
  if (pending.value || committing.value) return
  const items = await load()
  const change = unverified.value
  if (!items || !change) return
  unverified.value = null
  const confirmed = resumeListReadback(change, items)
  if (change.kind === 'create') {
    notice.value = confirmed
      ? (change.id ? writeConfirmed[change.copy ? 'copy' : 'create'] : '已刷新列表，发现标题和正文一致的简历。请在列表中核对并打开。')
      : '已刷新列表，暂未发现标题和正文一致的简历。请核对后再创建。'
    if (confirmed && !change.copy) resetCreateDraft()
  } else {
    notice.value = confirmed
      ? writeConfirmed[change.kind]
      : '列表中仍未看到预期结果。请核对最新记录后再操作。'
  }
}

function apply() {
  applied.value = { query: query.value.trim(), branch: branch.value, sort: sort.value }
}

function reset() {
  query.value = branch.value = ''
  sort.value = 'recent'
  apply()
}

function rememberRowMenu(event: Event) {
  rowMenuTrigger = event.currentTarget as HTMLElement
}

function open(kind: NonNullable<typeof dialog.value>, event: Event, row?: ResumeRecord, focusTarget?: HTMLElement | null) {
  if (writeDisabled.value) return
  trigger = focusTarget ?? (event.currentTarget as HTMLElement)
  selected.value = row ?? null
  // Keep an unconfirmed create draft: the write may have succeeded even when its reply was lost.
  if (kind !== 'create') title.value = kind === 'copy' && row ? resumeCopyTitle(row.title) : row?.title ?? ''
  dialogError.value = ''
  dialog.value = kind
}

function close(open: boolean) {
  if (!open && !committing.value) dialog.value = null
}

async function confirm() {
  const operation = dialog.value
  const row = selected.value
  const name = title.value.trim()
  if (writeDisabled.value || !operation || (operation !== 'create' && !row)) return
  if (operation !== 'delete' && !name) {
    dialogError.value = '请输入简历标题。'
    return
  }
  if (operation === 'create' && entry.value === 'paste' && !importPreview.value.trim()) {
    dialogError.value = '请先粘贴简历文本，核对预览后再创建。'
    return
  }
  committing.value = true
  dialogError.value = ''
  notice.value = ''
  const owner = session.capture()
  const active = () => mounted && session.owns(owner)
  let change: ResumeListChange
  if (operation === 'create') {
    change = {
      kind: 'create', title: name, content: createContent(name),
      previousIds: new Set(resumes.value.map(item => item.id)),
    }
  } else if (operation === 'copy') {
    try {
      const copied = await resumeCopyFromServer(row!.id, getResume)
      change = {
        kind: 'create', copy: true, title: name, content: copied.content,
        previousIds: new Set(resumes.value.map(item => item.id)),
      }
    } catch {
      if (active()) dialogError.value = '无法读取最新服务器正文，尚未创建副本。请重试。'
      committing.value = false
      return
    }
  } else {
    change = operation === 'rename' ? { kind: 'rename', id: row!.id, title: name } : { kind: 'delete', id: row!.id }
  }
  try {
    try {
      if (change.kind === 'create') change.id = (await createResume(change.title, change.content)).id
      else if (change.kind === 'rename') await renameResume(change.id, name)
      else await deleteResume(change.id)
    } catch (cause) {
      if (!active()) return
      if (mutationResultUnknown(cause)) {
        unverified.value = change
        dialog.value = null
        notice.value = operationLabel[operation] + '结果未知。' +
          (operation === 'create' ? '请先刷新列表，按标题和正文核对是否已生成，再决定是否重试。' : '请先刷新列表核对，再继续操作。')
      } else {
        dialogError.value = operationLabel[operation] + '写入失败，请核对后重试。'
      }
      return
    }
    if (!active()) return
    let versionConfirmed = true
    if (change.kind === 'create' && change.id) {
      try {
        const commits = await resumeHistory(change.id, 2)
        versionConfirmed = commits.length === 1 && commits[0]?.content === change.content
      } catch {
        versionConfirmed = false
      }
      if (!active()) return
    }
    dialog.value = null
    const items = await load()
    if (!active()) return
    if (!items || !versionConfirmed || !resumeListReadback(change, items)) {
      unverified.value = change
      notice.value = operationLabel[operation] + '已受理，但回读未能确认标题、正文或初始版本。请刷新列表核对。'
      return
    }
    notice.value = writeConfirmed[operation]
    if (operation === 'create') resetCreateDraft()
    if (change.kind === 'create' && change.id) {
      await router.push('/resumes/' + change.id + '/edit').catch(() => {
        if (active()) notice.value = operation === 'copy'
          ? '简历副本已创建。请从列表打开编辑器。'
          : '简历已创建。请从列表打开编辑器。'
      })
    }
  } finally {
    committing.value = false
  }
}
</script>

<template>
  <section class="flex min-w-0 flex-col gap-3" aria-labelledby="resumes-title">
    <header class="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div class="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 id="resumes-title" ref="mainHeading" tabindex="-1" class="text-2xl font-semibold tracking-tight">我的简历</h1>
        <p class="text-xs text-muted-foreground">仅本人可见，每次保存均写入版本快照。</p>
      </div>
      <UiButton size="sm" :disabled="writeDisabled" @click="open('create', $event)"><RiAddLine data-icon="inline-start" />新建简历</UiButton>
    </header>

    <form class="flex min-w-0 flex-wrap items-end gap-2 border bg-card p-2.5" @submit.prevent="apply">
      <UiField class="min-w-40 flex-1 gap-1 sm:max-w-64">
        <UiFieldLabel for="resume-query" class="text-xs">简历标题</UiFieldLabel>
        <UiInput id="resume-query" v-model="query" type="search" placeholder="按简历标题搜索" class="h-8 text-[13px]" />
      </UiField>
      <UiField class="w-auto min-w-28 flex-1 gap-1 sm:flex-none">
        <UiFieldLabel for="resume-branch" class="text-xs">版本线</UiFieldLabel>
        <select id="resume-branch" v-model="branch" class="h-8 min-w-0 border bg-background px-2 text-[13px]">
          <option value="">全部版本线</option>
          <option v-for="item in branches" :key="item" :value="item">{{ item }}</option>
        </select>
      </UiField>
      <UiField class="w-auto min-w-28 flex-1 gap-1 sm:flex-none">
        <UiFieldLabel for="resume-sort" class="text-xs">排序</UiFieldLabel>
        <select id="resume-sort" v-model="sort" class="h-8 min-w-0 border bg-background px-2 text-[13px]">
          <option value="recent">最近更新</option><option value="title">按标题</option>
        </select>
      </UiField>
      <div class="flex flex-wrap items-center gap-1">
        <UiButton type="submit" variant="secondary" size="sm">查询</UiButton>
        <UiButton type="button" variant="ghost" size="sm" @click="reset">重置</UiButton>
        <UiButton type="button" variant="ghost" size="icon-sm" :disabled="pending || committing" aria-label="刷新简历列表" title="刷新简历列表" @click="refreshList"><RiRefreshLine aria-hidden="true" /></UiButton>
      </div>
    </form>

    <p v-if="notice" role="status" class="text-xs leading-normal text-muted-foreground">{{ notice }}</p>
    <UiSkeleton v-if="pending" role="status" aria-label="正在读取简历" class="h-44" />
    <UiAlert v-else-if="loadError" role="alert" variant="destructive">
      <UiAlertDescription>{{ loadError }} <UiButton variant="outline" size="sm" :disabled="committing" @click="refreshList">重试</UiButton></UiAlertDescription>
    </UiAlert>
    <div v-else-if="!results.length" class="flex min-h-40 flex-col items-center justify-center gap-3 border bg-card px-4 text-center">
      <p class="font-medium">{{ resumes.length ? '没有匹配的简历' : '还没有简历' }}</p>
      <UiButton v-if="resumes.length" variant="outline" @click="reset">清除筛选</UiButton>
      <UiButton v-else variant="outline" :disabled="writeDisabled" @click="open('create', $event)">创建第一份简历</UiButton>
    </div>
    <template v-else>
      <div class="grid min-w-0 items-stretch gap-3 xl:grid-cols-[minmax(0,1fr)_22.5rem]">
        <section aria-labelledby="resume-list-title" class="flex min-w-0 flex-col border bg-card">
          <header class="flex min-h-10 items-center justify-between gap-2 border-b px-2.5 py-1.5">
            <h2 id="resume-list-title" class="text-sm font-semibold">简历列表</h2>
            <p class="text-xs tabular-nums text-muted-foreground">共 {{ results.length }} 份简历</p>
          </header>
          <div class="hidden min-w-0 flex-1 lg:block">
            <UiTable class="table-fixed text-[13px] [&_tbody_tr]:h-12 [&_td]:px-1 [&_td]:py-0 [&_th]:h-8 [&_th]:px-1 [&_th]:py-0">
              <UiTableCaption class="sr-only">我的简历</UiTableCaption>
              <UiTableHeader><UiTableRow class="h-8 bg-muted/50 hover:bg-muted/50">
                <UiTableHead class="w-[26%]">简历标题</UiTableHead><UiTableHead class="w-[12%]">当前版本线</UiTableHead>
                <UiTableHead class="w-[12%]">当前版本</UiTableHead><UiTableHead class="w-[9%] text-right">版本线数</UiTableHead>
                <UiTableHead class="w-[16%] text-right">最近更新时间</UiTableHead><UiTableHead class="w-[25%] text-right">操作</UiTableHead>
              </UiTableRow></UiTableHeader>
              <UiTableBody>
                <UiTableRow v-for="item in results" :key="item.id">
                  <UiTableCell class="overflow-hidden font-medium">
                    <RouterLink :to="'/resumes/' + item.id + '/edit'" class="block truncate hover:underline" :title="item.title">{{ item.title }}</RouterLink>
                  </UiTableCell>
                  <UiTableCell class="overflow-hidden">
                    <UiBadge variant="secondary" class="max-w-full min-w-0 justify-start px-1.5">
                      <span class="truncate" :title="item.currentBranch ?? undefined">{{ item.currentBranch ?? '—' }}</span>
                    </UiBadge>
                  </UiTableCell>
                  <UiTableCell class="overflow-hidden font-mono text-xs"><span class="block truncate" :title="item.headCommit ?? undefined">{{ shortCommit(item.headCommit) }}</span></UiTableCell>
                  <UiTableCell class="text-right tabular-nums">{{ item.branches ? Object.keys(item.branches).length : '—' }}</UiTableCell>
                  <UiTableCell class="text-right tabular-nums text-muted-foreground"><time :datetime="item.updatedAt === undefined ? undefined : String(item.updatedAt)" :title="resumeTime(item.updatedAt ?? item.createdAt)">{{ compactResumeTime(item.updatedAt ?? item.createdAt) }}</time></UiTableCell>
                  <UiTableCell>
                    <div class="flex items-center justify-end gap-1">
                      <UiButton as-child variant="outline" size="sm"><RouterLink :to="'/resumes/' + item.id + '/versions'">版本历史</RouterLink></UiButton>
                      <UiDropdownMenu>
                        <UiDropdownMenuTrigger as-child>
                          <UiButton variant="ghost" size="sm" :disabled="writeDisabled" :aria-label="'更多操作：' + item.title"
                            @focus="rememberRowMenu" @pointerdown="rememberRowMenu">更多</UiButton>
                        </UiDropdownMenuTrigger>
                        <UiDropdownMenuContent align="end" class="w-44">
                          <UiDropdownMenuItem :disabled="writeDisabled" @select="open('copy', $event, item, rowMenuTrigger)">复制简历</UiDropdownMenuItem>
                          <UiDropdownMenuItem :disabled="writeDisabled" @select="open('rename', $event, item, rowMenuTrigger)">重命名</UiDropdownMenuItem>
                          <UiDropdownMenuSeparator />
                          <UiDropdownMenuItem variant="destructive" :disabled="writeDisabled" @select="open('delete', $event, item, rowMenuTrigger)">删除简历</UiDropdownMenuItem>
                        </UiDropdownMenuContent>
                      </UiDropdownMenu>
                    </div>
                  </UiTableCell>
                </UiTableRow>
              </UiTableBody>
            </UiTable>
          </div>
          <ul class="divide-y lg:hidden">
            <li v-for="item in results" :key="item.id" class="flex min-w-0 flex-col gap-2 p-3">
              <RouterLink :to="'/resumes/' + item.id + '/edit'" class="block truncate text-[13px] font-medium hover:underline" :title="item.title">{{ item.title }}</RouterLink>
              <p class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                <span class="inline-flex min-w-0 items-center gap-1">版本线 <UiBadge variant="secondary" class="max-w-40 truncate" :title="item.currentBranch ?? undefined">{{ item.currentBranch ?? '—' }}</UiBadge></span>
                <span class="font-mono" :title="item.headCommit ?? undefined">版本 {{ shortCommit(item.headCommit) }}</span>
                <time class="tabular-nums" :datetime="item.updatedAt === undefined ? undefined : String(item.updatedAt)" :title="resumeTime(item.updatedAt ?? item.createdAt)">{{ compactResumeTime(item.updatedAt ?? item.createdAt) }}</time>
              </p>
              <div class="flex flex-wrap items-center gap-1">
                <UiButton as-child variant="outline" size="sm"><RouterLink :to="'/resumes/' + item.id + '/versions'">版本历史</RouterLink></UiButton>
                <UiDropdownMenu>
                  <UiDropdownMenuTrigger as-child>
                    <UiButton variant="ghost" size="sm" :disabled="writeDisabled" :aria-label="'更多操作：' + item.title"
                      @focus="rememberRowMenu" @pointerdown="rememberRowMenu">更多</UiButton>
                  </UiDropdownMenuTrigger>
                  <UiDropdownMenuContent align="end" class="w-44">
                    <UiDropdownMenuItem :disabled="writeDisabled" @select="open('copy', $event, item, rowMenuTrigger)">复制简历</UiDropdownMenuItem>
                    <UiDropdownMenuItem :disabled="writeDisabled" @select="open('rename', $event, item, rowMenuTrigger)">重命名</UiDropdownMenuItem>
                    <UiDropdownMenuSeparator />
                    <UiDropdownMenuItem variant="destructive" :disabled="writeDisabled" @select="open('delete', $event, item, rowMenuTrigger)">删除简历</UiDropdownMenuItem>
                  </UiDropdownMenuContent>
                </UiDropdownMenu>
              </div>
            </li>
          </ul>
        </section>

        <aside aria-labelledby="resume-activity-title" class="flex min-w-0 flex-col border bg-card">
          <header class="flex min-h-10 items-baseline justify-between gap-2 border-b px-2.5 py-1.5">
            <h2 id="resume-activity-title" class="text-sm font-semibold">版本动态</h2>
            <p class="text-xs text-muted-foreground">最近更新</p>
          </header>
          <ol v-if="latestActivity.length" class="divide-y">
            <li v-for="item in latestActivity" :key="item.id">
              <RouterLink :to="'/resumes/' + item.id + '/versions'"
                class="flex min-w-0 flex-col gap-1 px-2.5 py-2.5 hover:bg-accent focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring"
                :aria-label="'查看版本历史：' + item.title">
                <span class="flex min-w-0 items-center gap-2">
                  <span class="min-w-0 flex-1 truncate text-[13px] font-medium" :title="item.title">{{ item.title }}</span>
                  <time class="shrink-0 text-xs tabular-nums text-muted-foreground" :datetime="item.updatedAt === undefined ? undefined : String(item.updatedAt)" :title="resumeTime(item.updatedAt ?? item.createdAt)">{{ compactResumeTime(item.updatedAt ?? item.createdAt) }}</time>
                </span>
                <span class="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
                  <UiBadge variant="secondary" class="min-w-0 max-w-36 truncate" :title="item.currentBranch ?? undefined">{{ item.currentBranch ?? '—' }}</UiBadge>
                  <span class="shrink-0 font-mono" :title="item.headCommit ?? undefined">版本 {{ shortCommit(item.headCommit) }}</span>
                  <span class="ml-auto shrink-0">查看</span>
                </span>
              </RouterLink>
            </li>
          </ol>
          <p v-else class="p-3 text-xs text-muted-foreground">暂无版本动态。</p>
        </aside>
      </div>
    </template>

    <UiDialog :open="dialog !== null" @update:open="close">
      <UiDialogContent @interact-outside.prevent @escape-key-down="committing && $event.preventDefault()" @close-auto-focus="restoreActionFocus($event, trigger, mainHeading)">
        <UiDialogHeader>
          <UiDialogTitle>{{ dialogTitle }}</UiDialogTitle>
          <UiDialogDescription>{{ dialog === 'delete' ? '将永久删除「' + selected?.title + '」及其全部版本，无法恢复。' : dialog === 'create' ? '选择起步方式，创建后进入编辑器；只生成一条初始版本。' : dialog === 'copy' ? '以服务器已保存正文创建一份独立简历和一条初始版本，原记录不变。' : '新标题会与当前内容一起保存为一个版本。' }}</UiDialogDescription>
        </UiDialogHeader>
        <form class="flex flex-col gap-4" @submit.prevent="confirm">
          <UiAlert v-if="dialog === 'copy'">
            <UiAlertDescription>
              复制来源：「{{ selected?.title }}」的服务器正文。
              <template v-if="copyPreview.imageCount">{{ copyPreview.imageCount }} 张图片不会随副本复制，正文中保留文字占位。</template>
              <template v-else>图片素材不会随副本复制。</template>
            </UiAlertDescription>
          </UiAlert>
          <UiField v-if="dialog === 'create'">
            <p id="resume-entry-label" class="text-sm font-medium">起步方式</p>
            <UiRadioGroup v-model="entry" aria-labelledby="resume-entry-label" class="flex flex-wrap gap-x-4 gap-y-2">
              <label v-for="option in entries" :key="option.value" class="flex items-center gap-2 text-sm">
                <UiRadioGroupItem :value="option.value" :disabled="committing" />{{ option.label }}
              </label>
            </UiRadioGroup>
          </UiField>
          <UiField v-if="dialog !== 'delete'">
            <UiFieldLabel for="resume-title">简历标题</UiFieldLabel>
            <UiInput id="resume-title" v-model="title" maxlength="120" :disabled="committing" required />
          </UiField>
          <template v-if="dialog === 'create' && entry === 'paste'">
            <UiAlert>
              <UiAlertDescription>表格、图片和多栏排版无法从纯文本还原；转换结果只保留姓名、章节、列表符号和日期。请先核对下方预览，确认创建前不会提交。</UiAlertDescription>
            </UiAlert>
            <UiField>
              <UiFieldLabel for="resume-import-source">粘贴纯文本简历</UiFieldLabel>
              <UiTextarea id="resume-import-source" v-model="importSource" rows="6" :disabled="committing" placeholder="粘贴姓名、联系方式、教育经历、工作经历、项目经历和技能" />
            </UiField>
            <UiField v-if="importSource.trim()">
              <UiFieldLabel for="resume-import-preview">导入预览（Markdown，可修改）</UiFieldLabel>
              <UiTextarea id="resume-import-preview" v-model="importPreview" rows="10" :disabled="committing" />
              <p class="text-xs text-muted-foreground">预览是最终保存的正文；修改上方原文会重新生成预览。</p>
            </UiField>
          </template>
          <UiAlert v-if="dialogError" role="alert" variant="destructive"><UiAlertDescription>{{ dialogError }}</UiAlertDescription></UiAlert>
          <UiDialogFooter>
            <UiButton type="button" variant="outline" :disabled="committing" @click="close(false)">取消</UiButton>
            <UiButton type="submit" :variant="dialog === 'delete' ? 'destructive' : 'default'" :disabled="writeDisabled">
              {{ committing ? '正在处理…' : dialog === 'delete' ? '永久删除' : dialog === 'rename' ? '保存标题' : dialog === 'copy' ? '创建副本' : '创建简历' }}
            </UiButton>
          </UiDialogFooter>
        </form>
      </UiDialogContent>
    </UiDialog>
  </section>
</template>
