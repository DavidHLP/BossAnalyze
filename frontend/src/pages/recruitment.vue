<script setup lang="ts">
import {
  RiArrowDownSLine,
  RiArrowLeftSLine,
  RiArrowRightSLine,
  RiBriefcaseLine,
  RiBuilding2Line,
  RiCoinsLine,
  RiEqualizerLine,
  RiErrorWarningLine,
  RiLineChartLine,
  RiRefreshLine,
  RiTrophyLine,
} from '@remixicon/vue'
import { useMediaQuery } from '@vueuse/core'
import { computed, nextTick, onMounted, reactive, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import JobSheet from '@/components/recruitment/JobSheet.vue'
import OptionPicker from '@/components/recruitment/OptionPicker.vue'
import ScatterPlot from '@/components/recruitment/ScatterPlot.vue'
import {
  getCityNameList,
  getPositionNameList,
  getSalaryHotJob,
  getTwoDimensionalAnalysisChart,
} from '@/api/boss/user/user'
import {
  analysisAxes,
  analysisQuery,
  analysisStatusLabels,
  analysisStatusTones,
  defaultAnalysisFilter,
  defaultSampleSize,
  formatSampleSalary,
  jobSamples,
  jobSummary,
  optionNames,
  readRecruitmentQuery,
  recruitmentQueryCity,
  safeCity,
  salaryRanking,
  samplePageSizes,
  sameAnalysisFilter,
} from '@/lib/recruitment'
import type { JobSample, AnalysisFilter } from '@/lib/recruitment'
import { settingsFailure } from '@/lib/settings'

type State = 'idle' | 'loading' | 'ready' | 'error' | 'forbidden'
const route = useRoute()
const router = useRouter()
const mobile = useMediaQuery('(width < 640px)')
const recruitmentPath = route.path
const initialQuery = route.query
const restoring = ref(['city', 'position', 'x', 'y', 'page', 'size'].some((key) => key in initialQuery))
const mobileFiltersOpen = ref(!restoring.value)
const draft = reactive<AnalysisFilter>({ ...defaultAnalysisFilter })
type AnalysisRequest = { filter: AnalysisFilter; args: ReturnType<typeof analysisQuery> }
const appliedRequest = shallowRef<AnalysisRequest | null>(null)
const applied = computed(() => appliedRequest.value?.filter ?? null)
const cities = shallowRef<string[]>([])
const positions = shallowRef<string[]>([])
const cityState = ref<State>('idle')
const positionState = ref<State>('idle')
const jobs = shallowRef<JobSample[]>([])
const jobsState = ref<State>('idle')
const ranking = shallowRef<ReturnType<typeof salaryRanking>>([])
const rankingState = ref<State>('idle')
const sourcesUnavailable = computed(() =>
  [cityState.value, positionState.value, rankingState.value].every((state) => state === 'error'),
)
const rankingLimit = ref('10')
const rankingExpanded = ref(false)
const selected = shallowRef<JobSample | null>(null)
const sampleView = ref('chart')
const formError = ref('')
const formFeedback = useTemplateRef<HTMLElement>('formFeedback')
const cityFeedback = useTemplateRef<HTMLElement>('cityFeedback')
const positionFeedback = useTemplateRef<HTMLElement>('positionFeedback')
const analysisTitle = useTemplateRef<HTMLElement>('analysisTitle')
const rankingTitle = useTemplateRef<HTMLElement>('rankingTitle')
const queryPending = computed(() => jobsState.value === 'loading')
const cityPending = computed(() => cityState.value === 'idle' || cityState.value === 'loading')
const positionPending = computed(() => positionState.value === 'idle' || positionState.value === 'loading')
const rankingPending = computed(() => rankingState.value === 'idle' || rankingState.value === 'loading')
const preparing = computed(() => {
  if (restoring.value) return '正在恢复链接中的查询条件…'
  if (cityPending.value && positionPending.value) return '正在加载城市和职位选项…'
  if (cityPending.value) return '正在加载城市选项…'
  if (positionPending.value) return '正在加载职位选项…'
  return ''
})
const draftPending = computed(() => queryPending.value || !!preparing.value)
const queryFailed = computed(() => jobsState.value === 'error' || jobsState.value === 'forbidden')
let sheetTrigger: HTMLElement | null = null
const page = ref(1)
const size = ref<number>(defaultSampleSize)
const coordinateFilter = shallowRef<{ x: number; y: number } | null>(null)
const coordinateDetails = ref(false)
const coordinatePage = ref(1)
const samplePage = computed({
  get: () => coordinateFilter.value ? coordinatePage.value : page.value,
  set: (value: number) => {
    if (coordinateFilter.value) coordinatePage.value = value
    else page.value = value
  },
})
watch([jobs, applied], () => {
  coordinateFilter.value = null
  coordinateDetails.value = false
})

function filterSamples(point: { x: number; y: number }) {
  coordinateFilter.value = point
  coordinatePage.value = 1
  if (mobile.value) {
    sampleView.value = 'details'
    void nextTick(() => document.getElementById('job-samples-title')?.focus())
  }
}

function showSamples() {
  const title = document.getElementById('job-samples-title')
  title?.focus({ preventScroll: true })
  title?.scrollIntoView({ block: 'start' })
}

async function returnToChart() {
  coordinateDetails.value = false
  await nextTick()
  analysisTitle.value?.scrollIntoView({ block: 'start' })
  const point = analysisTitle.value?.closest('section')?.querySelector<SVGCircleElement>('circle[aria-pressed="true"]')
  const target = point ?? analysisTitle.value
  target?.focus({ preventScroll: true })
}
let positionRequest = 0
const cityOptions = computed(() => [
  { value: 'all', label: '全部城市' },
  ...cities.value.map((value) => ({ value, label: value, disabled: !safeCity(value) })),
])
const positionOptions = computed(() => [
  { value: 'all', label: '全部职位' },
  ...positions.value.map((value) => ({ value, label: value })),
])
const filteredJobs = computed(() => {
  const point = coordinateFilter.value
  const filter = applied.value
  if (!point || !filter) return jobs.value
  const x = analysisAxes.find(axis => axis.value === filter.x)
  const y = analysisAxes.find(axis => axis.value === filter.y)
  return x && y ? jobs.value.filter(job => job[x.key] === point.x && job[y.key] === point.y) : jobs.value
})
const visible = computed(() =>
  filteredJobs.value.slice((samplePage.value - 1) * size.value, samplePage.value * size.value),
)
const summary = computed(() => (jobsState.value === 'ready' ? jobSummary(jobs.value) : null))
const changed = computed(
  () => applied.value !== null && !sameAnalysisFilter(draft, applied.value),
)
const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 })
const axisFields = [
  { key: 'x', other: 'y', label: '横轴 X' },
  { key: 'y', other: 'x', label: '纵轴 Y' },
] as const

const axisName = (value: string) => analysisAxes.find((axis) => axis.value === value)?.label
const conditionScope = ({ city, position }: AnalysisFilter) =>
  `${city === 'all' ? '全部城市' : city} · ${position === 'all' ? '全部职位' : position}`
const axesScope = ({ x, y }: AnalysisFilter) => `${axisName(x)} × ${axisName(y)}`
const metrics = computed(() => {
  const data = summary.value
  return [
    {
      label: '样本数',
      value: data?.count,
      note: '本次查询全部样本',
      icon: RiBriefcaseLine,
    },
    {
      label: '公司数',
      value: data?.companies,
      note: '非空公司名去重',
      icon: RiBuilding2Line,
    },
    {
      label: '平均薪资',
      value: data?.average,
      unit: 'K',
      note: data && `${number.format(data.salaryCount)} / ${number.format(data.count)} 条有效薪资`,
      icon: RiCoinsLine,
    },
  ]
})

async function loadCities() {
  if (cityState.value === 'loading') return
  cityState.value = 'loading'
  cities.value = []
  try {
    cities.value = optionNames(await getCityNameList())
    cityState.value = 'ready'
  } catch (error) {
    cityState.value = settingsFailure(error)
  }
}

function retryCities() {
  if (cityPending.value || restoring.value) return
  cityFeedback.value?.focus()
  void loadCities()
}

async function loadPositions() {
  const request = ++positionRequest,
    city = draft.city
  positionState.value = 'loading'
  positions.value = []
  try {
    if (!safeCity(city)) throw new Error('Unsupported city')
    const result = optionNames(await getPositionNameList(city))
    if (request === positionRequest) {
      positions.value = result
      positionState.value = 'ready'
    }
  } catch (error) {
    if (request === positionRequest) positionState.value = settingsFailure(error)
  }
}
function changeDraftCity(city: string) {
  if (city === draft.city) return
  draft.city = city
  draft.position = defaultAnalysisFilter.position
  void loadPositions()
}

function retryPositions() {
  if (positionPending.value || restoring.value) return
  positionFeedback.value?.focus()
  void loadPositions()
}

function changeSize(value: unknown) {
  const nextSize = samplePageSizes.find((option) => option === value)
  if (nextSize === undefined || nextSize === size.value) return
  size.value = nextSize
  page.value = coordinatePage.value = 1
}

watch([applied, page, size], ([filter, currentPage, currentSize]) => {
  const current = router.currentRoute.value
  if (!filter || current.path !== recruitmentPath) return
  const params = { ...filter, page: String(currentPage), size: String(currentSize) }
  void router.replace({ query: { ...current.query, ...params }, hash: current.hash })
})
watch(rankingLimit, () => {
  void loadRanking()
})
async function loadRanking() {
  if (rankingState.value === 'loading') return
  rankingExpanded.value = false
  rankingState.value = 'loading'
  ranking.value = []
  try {
    if (!['5', '10', '20'].includes(rankingLimit.value)) throw new Error('Invalid limit')
    ranking.value = salaryRanking(await getSalaryHotJob(Number(rankingLimit.value)))
    rankingState.value = 'ready'
  } catch (error) {
    rankingState.value = settingsFailure(error)
  }
}
function retryRanking() {
  if (rankingPending.value) return
  rankingTitle.value?.focus()
  void loadRanking()
}

function goToRanking() {
  rankingTitle.value?.focus({ preventScroll: true })
  rankingTitle.value?.scrollIntoView({ block: 'start' })
}

async function submitDraft(fromRecovery = false) {
  if (draftPending.value) return
  const filter = { ...draft }
  let args: ReturnType<typeof analysisQuery>
  try {
    args = analysisQuery(filter, cities.value, positions.value)
  } catch {
    formError.value = '请选择有效的城市、职位与不同的分析维度。'
    await nextTick()
    formFeedback.value?.focus()
    return
  }
  if (fromRecovery) analysisTitle.value?.focus()
  await runAnalysis({ filter, args })
}

async function runAnalysis(request: AnalysisRequest, initialPage = 1) {
  if (queryPending.value) return
  formError.value = ''
  jobsState.value = 'loading'
  jobs.value = []
  page.value = initialPage
  selected.value = null
  appliedRequest.value = request
  try {
    jobs.value = jobSamples(await getTwoDimensionalAnalysisChart(...request.args))
    page.value = Math.min(page.value, Math.max(1, Math.ceil(jobs.value.length / size.value)))
    jobsState.value = 'ready'
  } catch (error) {
    jobsState.value = settingsFailure(error)
  }
}

function retryAnalysis() {
  if (queryPending.value || !appliedRequest.value) return
  analysisTitle.value?.focus()
  void runAnalysis(appliedRequest.value)
}

function showJob(job: JobSample, event: MouseEvent) {
  sheetTrigger = event.currentTarget as HTMLElement
  selected.value = job
}

function restoreSheetFocus(event: Event) {
  if (sheetTrigger?.isConnected) {
    event.preventDefault()
    sheetTrigger.focus({ preventScroll: true })
  }
  sheetTrigger = null
}

function resetDraft() {
  if (queryPending.value || restoring.value) return
  changeDraftCity(defaultAnalysisFilter.city)
  Object.assign(draft, defaultAnalysisFilter)
  formError.value = ''
}

function clearAndQuery() {
  if (queryPending.value || restoring.value) return
  resetDraft()
  analysisTitle.value?.focus()
  const filter = { ...draft }
  void runAnalysis({ filter, args: analysisQuery(filter, cities.value, positions.value) })
}

onMounted(async () => {
  void loadRanking()
  const loadingCities = loadCities()
  const { city, position } = initialQuery
  const needsCity = typeof city === 'string' && city !== 'all' && safeCity(city)
  const needsPosition = typeof position === 'string' && position !== 'all' && position.trim() !== ''
  if (needsCity) {
    await loadingCities
    draft.city = recruitmentQueryCity(city, cities.value) ?? defaultAnalysisFilter.city
  }
  await loadPositions()
  if (!restoring.value) return
  restoring.value = false
  if ((needsCity && cityState.value !== 'ready') || (needsPosition && positionState.value !== 'ready')) {
    formError.value = '暂无法验证链接中的城市或职位。选项恢复后，可重新选择并开始分析。'
    return
  }
  const saved = readRecruitmentQuery(initialQuery, cities.value, positions.value)
  if (!saved) return
  Object.assign(draft, saved.filter)
  size.value = saved.size
  const args = analysisQuery(saved.filter, cities.value, positions.value)
  void runAnalysis({ filter: saved.filter, args }, saved.page)
})
</script>

<template>
  <section class="@container flex min-w-0 flex-col gap-3 lg:gap-2" aria-labelledby="recruitment-title">
    <header class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div class="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 id="recruitment-title" class="text-2xl font-semibold tracking-tight @min-[60rem]:text-xl">招聘数据分析</h1>
        <p class="hidden text-xs text-muted-foreground @3xl:block">比较职位样本的薪资、学历与经验分布</p>
      </div>
      <a
        href="#salary-ranking-title"
        class="sr-only text-xs underline-offset-4 hover:underline focus:not-sr-only"
        @click.prevent="goToRanking"
      >跳至全局高薪职位排行</a>
    </header>

    <UiAlert v-if="sourcesUnavailable" variant="destructive" role="alert">
      <UiAlertTitle>招聘数据暂时无法读取</UiAlertTitle>
      <UiAlertDescription>城市、职位和排行均未读取成功。请稍后分别重试，或检查服务连接。</UiAlertDescription>
    </UiAlert>

    <form
      class="min-w-0 space-y-2 rounded-lg border bg-card px-3 py-2 @min-[60rem]:space-y-1 @min-[60rem]:py-1"
      aria-label="招聘分析筛选"
      @submit.prevent="submitDraft()"
    >
      <UiCollapsible :open="!mobile || mobileFiltersOpen" @update:open="mobileFiltersOpen = $event">
        <UiCollapsibleTrigger v-if="mobile" as-child>
          <UiButton type="button" variant="ghost" class="h-8 w-full justify-start px-0">
            <RiEqualizerLine aria-hidden="true" />
            筛选与分析
            <RiArrowDownSLine class="ml-auto" aria-hidden="true" />
          </UiButton>
        </UiCollapsibleTrigger>
        <p v-if="mobile" class="my-2 [overflow-wrap:anywhere] text-xs text-muted-foreground">
          草稿 {{ conditionScope(draft) }} · {{ axesScope(draft) }}
        </p>
        <UiCollapsibleContent>
          <div class="grid grid-cols-2 items-start gap-x-3 gap-y-2 @3xl:grid-cols-4">
            <div class="flex min-w-0 items-center gap-1.5">
              <UiFieldLabel id="recruit-city-label" for="recruit-city" class="shrink-0 self-start pt-2 text-xs text-muted-foreground">城市</UiFieldLabel>
              <div class="min-w-0 flex-1">
                <OptionPicker
                  id="recruit-city"
                  :model-value="draft.city"
                  :options="cityOptions"
                  search-label="搜索城市"
                  :disabled="cityPending || queryPending || restoring"
                  described-by="recruit-city-status"
                  @update:model-value="changeDraftCity"
                />
                <div id="recruit-city-status" ref="cityFeedback" tabindex="-1" class="empty:sr-only" :class="{ 'sr-only': cityPending }">
                  <p v-if="cityPending || (cityState === 'ready' && !cities.length)" role="status" class="mt-1 text-xs text-muted-foreground">
                    {{ cityPending ? '正在加载城市选项…' : '暂无城市选项，可使用全部城市。' }}
                  </p>
                  <p v-else-if="cityState === 'error' || cityState === 'forbidden'" role="alert" class="mt-1 text-xs text-destructive">
                    {{ cityState === 'forbidden' ? '无权读取城市选项。' : '城市选项读取失败。' }}
                  </p>
                </div>
                <UiButton
                  v-if="cityState === 'error' || cityState === 'forbidden'"
                  type="button" variant="outline" size="sm" class="mt-1 h-7 self-start"
                  :aria-disabled="cityPending || restoring"
                  @click="retryCities"
                >重试城市选项</UiButton>
              </div>
            </div>

            <div class="flex min-w-0 items-center gap-1.5">
              <UiFieldLabel id="recruit-position-label" for="recruit-position" class="shrink-0 self-start pt-2 text-xs text-muted-foreground">职位</UiFieldLabel>
              <div class="min-w-0 flex-1">
                <OptionPicker
                  id="recruit-position"
                  v-model="draft.position"
                  :options="positionOptions"
                  search-label="搜索职位"
                  :disabled="positionPending || queryPending || restoring"
                  described-by="recruit-position-status"
                />
                <div id="recruit-position-status" ref="positionFeedback" tabindex="-1" class="empty:sr-only" :class="{ 'sr-only': positionPending }">
                  <p v-if="positionPending || (positionState === 'ready' && !positions.length)" role="status" class="mt-1 text-xs text-muted-foreground">
                    {{ positionPending ? '正在加载职位选项…' : '当前范围暂无职位选项，可使用全部职位。' }}
                  </p>
                  <p v-else-if="positionState === 'error' || positionState === 'forbidden'" role="alert" class="mt-1 text-xs text-destructive">
                    {{ positionState === 'forbidden' ? '无权读取职位选项。' : '职位选项读取失败，可重试或切换城市。' }}
                  </p>
                </div>
                <UiButton
                  v-if="positionState === 'error' || positionState === 'forbidden'"
                  type="button" variant="outline" size="sm" class="mt-1 h-7 self-start"
                  :aria-disabled="positionPending || restoring"
                  @click="retryPositions"
                >重试职位选项</UiButton>
              </div>
            </div>

            <div v-for="axis in axisFields" :key="axis.key" class="flex min-w-0 items-center gap-1.5">
              <UiFieldLabel :for="`recruit-axis-${axis.key}`" class="shrink-0 self-start pt-2 text-xs whitespace-nowrap text-muted-foreground">{{ axis.label }}</UiFieldLabel>
              <div class="relative min-w-0 flex-1">
                <UiSelect
                  class="h-8"
                  :id="`recruit-axis-${axis.key}`"
                  v-model="draft[axis.key]"
                  :disabled="queryPending || restoring"
                  aria-describedby="recruit-axis-help"
                >
                  <option
                    v-for="option in analysisAxes"
                    :key="option.value"
                    :value="option.value"
                    :disabled="option.value === draft[axis.other]"
                    class="bg-popover text-popover-foreground"
                  >{{ option.label }}</option>
                </UiSelect>
              </div>
            </div>
          </div>
        </UiCollapsibleContent>
      </UiCollapsible>

      <div class="grid items-center gap-2 @md:grid-cols-[1fr_auto]">
        <p id="recruit-axis-help" class="text-xs text-muted-foreground">
          {{ applied && preparing ? preparing : '两轴须不同，也可选择经验折算值' }}
        </p>
        <div class="flex items-center gap-2">
          <UiButton type="submit" size="sm" class="min-w-28" :aria-disabled="draftPending">
            <RiEqualizerLine aria-hidden="true" />
            {{ queryPending ? '正在查询…' : '开始分析' }}
          </UiButton>
          <UiButton
            type="button" variant="outline" size="sm" :aria-disabled="queryPending || restoring"
            @click="resetDraft"
          >重置草稿</UiButton>
        </div>
      </div>

      <p v-if="formError" ref="formFeedback" tabindex="-1" role="alert" class="text-sm text-destructive">
        {{ formError }}
      </p>
      <div
        v-if="changed && applied" role="status"
        class="flex items-start gap-2 rounded-md border border-status-warning-foreground/25 bg-status-warning-surface px-2.5 py-2 text-xs leading-5 text-status-warning-foreground"
      >
        <RiErrorWarningLine class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <p class="min-w-0 break-words">
          <strong>草稿尚未应用。</strong>
          {{ queryFailed ? '上次查询条件' : '图表和明细仍按已应用条件显示' }}（{{ conditionScope(applied) }} · {{ axesScope(applied) }}）。
          草稿 {{ conditionScope(draft) }} · {{ axesScope(draft) }}。
          {{ queryFailed ? '可重试上次条件，或按当前草稿查询。' : '点击「开始分析」刷新结果。' }}
        </p>
      </div>
    </form>

    <div
      v-if="queryPending || summary"
      class="grid min-w-0 grid-cols-3 divide-x rounded-lg border bg-card"
      aria-label="已应用条件的核心指标"
    >
      <div v-for="metric in metrics" :key="metric.label" class="relative min-w-0 px-2 py-1.5 sm:px-3 @min-[60rem]:flex @min-[60rem]:flex-wrap @min-[60rem]:items-center @min-[60rem]:gap-x-3 @min-[60rem]:py-1">
        <div class="flex items-center justify-between gap-2">
          <h2 class="text-xs font-medium text-muted-foreground">{{ metric.label }}</h2>
          <component :is="metric.icon" class="hidden size-3.5 shrink-0 text-accent-data-foreground sm:block" aria-hidden="true" />
        </div>
        <UiSkeleton v-if="queryPending" class="mt-1 h-6 w-2/3" />
        <p v-else class="break-all font-mono text-xl font-semibold leading-7 tabular-nums">
          {{ metric.value == null ? '—' : number.format(metric.value) }}<span v-if="metric.value != null" class="text-xs font-normal">{{ metric.unit }}</span>
        </p>
        <p class="wrap-anywhere text-xs leading-5 text-muted-foreground">{{ metric.note }}</p>
      </div>
    </div>

    <UiRadioGroup
      v-if="mobile && summary && jobs.length && applied"
      v-model="sampleView"
      aria-label="样本视图"
      class="w-auto grid-cols-2 gap-0.5 rounded-md border bg-muted p-0.5"
    >
      <label
        v-for="view in [{ value: 'chart', label: '图表' }, { value: 'details', label: '明细' }]"
        :key="view.value"
        class="flex min-h-8 cursor-pointer items-center justify-center rounded-sm text-sm text-muted-foreground has-[[data-state=checked]]:bg-background has-[[data-state=checked]]:text-foreground has-[[data-state=checked]]:font-medium has-focus-visible:ring-2 has-focus-visible:ring-ring"
      ><UiRadioGroupItem :value="view.value" :aria-label="view.label" class="sr-only" />{{ view.label }}</label>
    </UiRadioGroup>

    <div class="grid min-w-0 gap-3 @min-[60rem]:grid-cols-[minmax(0,1.55fr)_minmax(19rem,1fr)] @min-[60rem]:items-start">
      <section
        v-show="!mobile || sampleView === 'chart'"
        class="flex min-w-0 flex-col rounded-lg border bg-card @min-[60rem]:h-[21.25rem]"
        :aria-busy="queryPending"
        aria-labelledby="sample-analysis-title"
      >
        <header class="flex shrink-0 items-start justify-between gap-2 border-b-[0.5px] border-border/70 px-3 py-2">
          <div class="min-w-0">
            <h2 id="sample-analysis-title" ref="analysisTitle" tabindex="-1" class="flex scroll-mt-20 items-center gap-1.5 text-sm font-semibold">
              <RiLineChartLine class="size-3.5 shrink-0 text-accent-data-foreground" aria-hidden="true" />
              <span class="truncate">{{ applied ? `${axesScope(applied)}分布` : '职位样本分析' }}</span>
            </h2>
            <p v-if="applied" class="truncate text-xs text-muted-foreground" :title="conditionScope(applied)">
              {{ queryFailed ? '上次查询条件' : '已应用' }} {{ conditionScope(applied) }}
            </p>
          </div>
          <UiButton
            v-if="applied"
            type="button" variant="outline" size="sm" class="h-7 shrink-0 px-2 text-xs"
            :aria-disabled="queryPending || restoring"
            @click="clearAndQuery"
          >清除并重新查询</UiButton>
        </header>
        <div v-if="jobsState === 'idle'" role="status" class="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 px-4 py-6 text-center">
          <p v-if="preparing" class="text-sm text-muted-foreground">{{ preparing }}</p>
          <template v-else>
            <h3 v-if="cityState === 'ready' && positionState === 'ready'" class="text-sm font-medium">筛选已就绪</h3>
            <p class="max-w-md text-xs text-muted-foreground">分析后可查看所选维度的分布，选择图中坐标可核对对应职位样本。</p>
          </template>
        </div>
        <div v-else-if="queryPending" role="status" class="min-h-0 flex-1 space-y-2 p-3">
          <p class="text-xs text-muted-foreground">正在读取并分析职位样本…</p>
          <UiSkeleton class="h-40 w-full" />
        </div>
        <div v-else-if="queryFailed" class="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
          <UiAlert variant="destructive" role="alert">
            <UiAlertTitle>{{ jobsState === 'forbidden' ? '当前账号无权读取招聘分析' : '招聘分析读取失败' }}</UiAlertTitle>
            <UiAlertDescription>{{
              jobsState === 'forbidden'
                ? '请联系管理员确认访问权限。'
                : '可重试上次条件，或用草稿发起新查询。'
            }}</UiAlertDescription>
          </UiAlert>
          <div class="flex flex-wrap gap-2">
            <UiButton size="sm" variant="outline" :aria-disabled="queryPending" @click="retryAnalysis">重试上次条件</UiButton>
            <UiButton
              v-if="changed" size="sm" variant="outline" :aria-disabled="draftPending"
              @click="submitDraft(true)"
            >按当前草稿查询</UiButton>
          </div>
        </div>
        <div v-else-if="!jobs.length" role="status" class="flex min-h-0 flex-1 flex-col items-center justify-center gap-1 px-4 py-6 text-center">
          <h3 class="text-sm font-medium">暂无匹配的职位样本</h3>
          <p class="max-w-md text-xs text-muted-foreground">当前条件没有返回所选维度均有效的样本，可调整城市、职位或分析维度。</p>
        </div>
        <div v-else-if="applied" class="min-h-0 flex-1 overflow-y-auto">
          <ScatterPlot
            v-model:details="coordinateDetails" :mobile="mobile" :selected="coordinateFilter"
            :jobs="jobs" :x="applied.x" :y="applied.y" @select="filterSamples"
          >
            <UiButton
              v-if="coordinateFilter && !mobile" variant="outline" size="sm" class="h-7 text-xs"
              @click="showSamples"
            >查看 {{ number.format(filteredJobs.length) }} 条职位</UiButton>
          </ScatterPlot>
        </div>
      </section>

      <section
        v-show="!mobile || sampleView === 'chart'"
        class="@container flex min-w-0 flex-col rounded-lg border bg-card"
        :class="{ '@min-[60rem]:h-[21.25rem]': !rankingExpanded }"
        aria-labelledby="salary-ranking-title"
        :aria-busy="rankingPending"
      >
        <header class="flex shrink-0 items-center justify-between gap-2 border-b-[0.5px] border-border/70 px-3 py-2">
          <div class="min-w-0">
            <h2 id="salary-ranking-title" ref="rankingTitle" tabindex="-1" class="flex scroll-mt-20 items-center gap-1.5 text-sm font-semibold">
              <RiTrophyLine class="size-3.5 shrink-0 text-accent-data-foreground" aria-hidden="true" />
              <span class="text-balance">全局高薪职位排行</span>
            </h2>
            <p class="text-xs text-balance text-muted-foreground" title="全局口径，独立于上方筛选。职位至少 10 条样本入榜，推荐城市至少 5 条。">
              全局口径 · 职位 ≥ 10 条 · 推荐城市 ≥ 5 条
            </p>
          </div>
          <div class="flex shrink-0 items-center gap-1">
            <UiRadioGroup
              v-model="rankingLimit" aria-label="排行数量" :disabled="rankingPending"
              class="inline-flex w-auto gap-0.5 rounded-md border bg-muted p-0.5"
            >
              <label
                v-for="count in [5, 10, 20]" :key="count"
                class="relative inline-flex min-h-7 min-w-7 cursor-pointer items-center justify-center rounded-sm px-1.5 font-mono text-xs leading-normal tabular-nums has-[[data-state=checked]]:bg-background has-focus-visible:ring-2 has-focus-visible:ring-ring has-disabled:cursor-default"
              ><UiRadioGroupItem :value="String(count)" :aria-label="`Top ${count}`" class="sr-only" />{{ count }}</label>
            </UiRadioGroup>
            <UiButton
              variant="ghost" size="icon-sm" class="size-7" :aria-disabled="rankingPending" :aria-busy="rankingPending"
              aria-label="刷新榜单" title="刷新榜单" @click="loadRanking"
            >
              <RiRefreshLine :class="{ 'motion-safe:animate-spin': rankingPending }" aria-hidden="true" />
            </UiButton>
          </div>
        </header>
        <div v-if="rankingPending" role="status" class="min-h-0 flex-1 space-y-2 p-3">
          <p class="text-xs text-muted-foreground">正在读取薪资排行…</p>
          <UiSkeleton class="h-32 w-full" />
        </div>
        <div v-else-if="rankingState === 'error' || rankingState === 'forbidden'" class="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
          <UiAlert variant="destructive" role="alert">
            <UiAlertTitle>{{ rankingState === 'forbidden' ? '当前账号无权读取薪资排行' : '薪资排行读取失败' }}</UiAlertTitle>
            <UiAlertDescription>请检查访问权限和服务连接后重试。</UiAlertDescription>
          </UiAlert>
          <UiButton size="sm" variant="outline" :aria-disabled="rankingPending" @click="retryRanking">重试薪资排行</UiButton>
        </div>
        <div v-else-if="!ranking.length" role="status" class="flex min-h-0 flex-1 flex-col items-center justify-center gap-1 px-4 py-6 text-center">
          <h3 class="text-sm font-medium">暂无满足样本量要求的职位排行</h3>
          <p class="text-xs text-muted-foreground">排行仅统计可解析的 K 薪资样本，可稍后刷新。</p>
          <UiButton size="sm" variant="outline" :aria-disabled="rankingPending" @click="retryRanking">重新读取排行</UiButton>
        </div>
        <div
          v-else-if="!mobile" class="flex flex-wrap items-center gap-x-2 border-b px-3 py-1 text-xs text-muted-foreground"
        >
          <span>共 {{ ranking.length }} 项</span>
          <template v-if="ranking.length > 5">
            <span v-if="!rankingExpanded" class="@min-[26rem]:hidden">第 1–5 名</span>
            <span v-if="!rankingExpanded && ranking.length > 10" class="hidden @min-[26rem]:inline">第 1–10 名</span>
            <UiButton
              variant="ghost" size="sm" class="ml-auto h-6 px-2 text-xs"
              :class="{ '@min-[26rem]:hidden': ranking.length <= 10 && !rankingExpanded }"
              :aria-expanded="rankingExpanded" @click="rankingExpanded = !rankingExpanded"
            >{{ rankingExpanded ? '收起榜单' : '展开完整榜单' }}</UiButton>
          </template>
        </div>
        <div
          v-if="ranking.length" role="region" aria-label="排行结果" tabindex="0"
          class="min-h-0 overflow-auto [&>[data-slot=table-container]]:overflow-visible"
          :class="{ 'flex-1': !rankingExpanded }"
        >
          <UiTable class="text-xs">
            <UiTableCaption class="sr-only">按样本平均薪资排序的高薪职位，单位 K</UiTableCaption>
            <UiTableHeader class="sticky top-0 z-10 bg-muted">
              <UiTableRow>
                <UiTableHead class="h-6 w-9 px-2 text-right">#</UiTableHead>
                <UiTableHead class="h-6 px-2">职位</UiTableHead>
                <UiTableHead class="h-6 px-2 text-right">均薪</UiTableHead>
                <UiTableHead class="hidden h-6 px-2 text-right @min-[23rem]:table-cell">区间</UiTableHead>
                <UiTableHead class="hidden h-6 px-2 @min-[26rem]:table-cell">推荐城市</UiTableHead>
              </UiTableRow>
            </UiTableHeader>
            <UiTableBody>
              <UiTableRow
                v-for="(row, index) in ranking" :key="`${row.position}:${index}`"
                :class="{
                  hidden: !mobile && !rankingExpanded && index >= 10,
                  '@max-[26rem]:hidden': !mobile && !rankingExpanded && index >= 5,
                }"
              >
                <UiTableCell class="px-2 py-0.5 text-right font-mono tabular-nums text-muted-foreground">{{ String(index + 1).padStart(2, '0') }}</UiTableCell>
                <UiTableCell class="max-w-40 px-2 py-0.5 font-medium">
                  <span class="flex min-w-0 items-baseline gap-1">
                    <span class="truncate" :title="row.position">{{ row.position }}</span>
                    <span class="shrink-0 font-mono text-xs font-normal tabular-nums text-muted-foreground">{{ number.format(row.count) }} 条</span>
                  </span>
                  <span v-if="!mobile" class="block whitespace-normal text-muted-foreground @min-[26rem]:hidden">
                    推荐城市 {{ row.city || '—' }}<template v-if="row.citySalary != null"> · {{ number.format(row.citySalary) }} K</template>
                  </span>
                </UiTableCell>
                <UiTableCell class="px-2 py-0.5 text-right font-mono font-semibold tabular-nums text-accent-data-foreground">{{ number.format(row.average) }} K</UiTableCell>
                <UiTableCell class="hidden px-2 py-0.5 text-right font-mono tabular-nums @min-[23rem]:table-cell">{{ number.format(row.minimum) }}–{{ number.format(row.maximum) }} K</UiTableCell>
                <UiTableCell class="hidden max-w-36 px-2 py-0.5 @min-[26rem]:table-cell">
                  <span class="block truncate" :title="`${row.city || '—'}${row.citySalary == null ? '' : ' · ' + number.format(row.citySalary) + ' K'} · ${row.cityCount ?? '—'} 条`">
                    {{ row.city || '—' }}
                    <span v-if="row.city" class="font-mono text-xs tabular-nums text-muted-foreground">· {{ row.citySalary == null ? '—' : number.format(row.citySalary) + ' K' }}</span>
                  </span>
                </UiTableCell>
              </UiTableRow>
            </UiTableBody>
          </UiTable>
        </div>
      </section>
    </div>

    <section
      v-if="summary && jobs.length && applied"
      v-show="!mobile || sampleView === 'details'"
      class="flex min-w-0 flex-col rounded-lg border bg-card"
      aria-labelledby="job-samples-title"
    >
      <header class="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b-[0.5px] border-border/70 px-3 py-1 sm:min-h-10">
        <h2 id="job-samples-title" tabindex="-1" class="shrink-0 scroll-mt-20 text-sm font-semibold">职位样本明细</h2>
        <p class="min-w-0 truncate text-xs text-muted-foreground sm:flex-1" :title="`已应用 ${conditionScope(applied)} · 同名及相同分类码可重复`">
          已应用 {{ conditionScope(applied) }} · 同名及相同分类码可重复
        </p>
        <template v-if="coordinateFilter">
          <p role="status" class="text-xs">坐标筛选 · {{ axisName(applied.x) }} {{ number.format(coordinateFilter.x) }} · {{ axisName(applied.y) }} {{ number.format(coordinateFilter.y) }}</p>
          <UiButton type="button" variant="ghost" size="sm" class="h-7 px-2 text-xs" @click="coordinateFilter = null">显示全部样本</UiButton>
          <UiButton v-if="!mobile" variant="outline" size="sm" class="h-7 px-2 text-xs" @click="returnToChart">返回图表</UiButton>
        </template>
        <span class="font-mono text-xs tabular-nums text-muted-foreground" aria-live="polite">
          {{ number.format((samplePage - 1) * size + 1) }}–{{ number.format(Math.min(samplePage * size, filteredJobs.length)) }} / {{ number.format(filteredJobs.length) }} 条
        </span>
      </header>
      <ul v-if="mobile" role="list" aria-label="当前页职位样本" class="divide-y">
        <li v-for="job in visible" :key="job.key">
          <UiButton
            type="button"
            variant="ghost"
            aria-haspopup="dialog"
            class="h-auto w-full min-w-0 justify-between gap-3 rounded-none px-3 py-2 text-start whitespace-normal focus-visible:relative"
            @click="showJob(job, $event)"
          >
            <span class="min-w-0 space-y-0.5">
              <span class="block font-medium [overflow-wrap:anywhere]">{{ job.positionName || '未提供职位名称' }}</span>
              <span class="block text-xs text-muted-foreground [overflow-wrap:anywhere]">
                {{ job.companyName || '未提供公司名称' }} · {{ job.cityName || '—' }}
              </span>
              <StatusBadge :tone="analysisStatusTones[job.analysisStatus]" class="max-w-full whitespace-normal">
                {{ analysisStatusLabels[job.analysisStatus] }}
              </StatusBadge>
            </span>
            <span class="flex min-w-0 max-w-2/5 items-center gap-2">
              <span class="min-w-0 text-end font-mono text-xs tabular-nums [overflow-wrap:anywhere]">
                {{ formatSampleSalary(job.salary) }}
                <span v-if="job.salaryValue != null" class="block text-muted-foreground">{{ number.format(job.salaryValue) }} K</span>
              </span>
              <RiArrowRightSLine aria-hidden="true" class="size-4 shrink-0 text-muted-foreground" />
            </span>
          </UiButton>
        </li>
      </ul>
      <div
        v-else
        :key="`${samplePage}:${size}`"
        role="region" aria-label="当前页职位样本" tabindex="0"
        class="max-h-[60dvh] min-w-0 overflow-auto @5xl:max-h-none @5xl:overflow-visible [&>[data-slot=table-container]]:overflow-visible"
      >
        <UiTable class="text-xs @5xl:table-fixed">
          <UiTableCaption class="sr-only">招聘职位样本及薪资、学历和经验要求</UiTableCaption>
          <UiTableHeader class="sticky top-0 z-10 bg-muted">
            <UiTableRow>
              <UiTableHead class="h-7 px-3 @5xl:w-1/5">职位名称</UiTableHead>
              <UiTableHead class="hidden h-7 px-2 @4xl:table-cell @5xl:w-1/6">公司名称</UiTableHead>
              <UiTableHead class="hidden h-7 px-2 @2xl:table-cell">城市</UiTableHead>
              <UiTableHead class="h-7 px-2 text-right @5xl:w-44">薪资 / 折算</UiTableHead>
              <UiTableHead class="hidden h-7 px-2 @3xl:table-cell">学历</UiTableHead>
              <UiTableHead class="hidden h-7 px-2 @4xl:table-cell">经验</UiTableHead>
              <UiTableHead class="hidden h-7 px-2 @2xl:table-cell @5xl:w-44">分析状态</UiTableHead>
              <UiTableHead class="h-7 w-16 px-2 text-center">操作</UiTableHead>
            </UiTableRow>
          </UiTableHeader>
          <UiTableBody>
            <UiTableRow v-for="job in visible" :key="job.key">
              <UiTableCell class="max-w-64 px-3 py-1 whitespace-nowrap">
                <UiButton
                  variant="link"
                  class="min-h-8 max-w-full justify-start truncate px-0 text-start text-xs font-medium"
                  :title="job.positionName || undefined"
                  @click="showJob(job, $event)"
                >{{ job.positionName || '未提供职位名称' }}</UiButton>
                <p class="truncate text-xs text-muted-foreground @4xl:hidden">{{ job.companyName || '未提供公司名称' }} · {{ job.cityName || '—' }}</p>
                <StatusBadge :tone="analysisStatusTones[job.analysisStatus]" class="mt-0.5 max-w-full whitespace-nowrap @2xl:hidden">
                  {{ analysisStatusLabels[job.analysisStatus] }}
                </StatusBadge>
              </UiTableCell>
              <UiTableCell class="hidden max-w-40 truncate px-2 py-1 text-muted-foreground @4xl:table-cell" :title="job.companyName || undefined">{{ job.companyName || '—' }}</UiTableCell>
              <UiTableCell class="hidden max-w-20 truncate px-2 py-1 @2xl:table-cell" :title="job.cityName || undefined">{{ job.cityName || '—' }}</UiTableCell>
              <UiTableCell class="max-w-36 truncate px-2 py-1 text-right font-mono tabular-nums" :title="`${formatSampleSalary(job.salary)}${job.salaryValue != null ? ' / ' + number.format(job.salaryValue) + ' K' : ''}`">
                {{ formatSampleSalary(job.salary) }}<span v-if="job.salaryValue != null" class="text-muted-foreground"> / {{ number.format(job.salaryValue) }} K</span>
              </UiTableCell>
              <UiTableCell class="hidden max-w-16 truncate px-2 py-1 @3xl:table-cell">{{ job.degree || '—' }}</UiTableCell>
              <UiTableCell class="hidden max-w-20 truncate px-2 py-1 @4xl:table-cell">{{ job.experience || '—' }}</UiTableCell>
              <UiTableCell class="hidden px-2 py-1 @2xl:table-cell">
                <StatusBadge :tone="analysisStatusTones[job.analysisStatus]">{{ analysisStatusLabels[job.analysisStatus] }}</StatusBadge>
              </UiTableCell>
              <UiTableCell class="px-2 py-1 text-center">
                <UiButton
                  variant="outline" size="sm" class="min-h-8 px-2 text-xs"
                  :aria-label="`查看${job.positionName || '职位'}详情`"
                  @click="showJob(job, $event)"
                >详情</UiButton>
              </UiTableCell>
            </UiTableRow>
          </UiTableBody>
        </UiTable>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2 border-t-[0.5px] border-border/70 px-3 py-1.5">
        <span class="font-mono text-xs tabular-nums text-muted-foreground">
          第 {{ samplePage }} / {{ Math.max(1, Math.ceil(filteredJobs.length / size)) }} 页
        </span>
        <div class="flex min-w-0 flex-wrap items-center gap-2">
          <UiRadioGroup
            :model-value="size" aria-label="样本每页条数"
            class="inline-flex w-auto gap-0.5 rounded-md border bg-muted p-0.5"
            @update:model-value="changeSize"
          >
            <label
              v-for="count in samplePageSizes" :key="count"
              class="cursor-pointer rounded-sm px-2 py-0.5 font-mono text-xs tabular-nums has-[[data-state=checked]]:bg-background has-focus-visible:ring-2 has-focus-visible:ring-ring"
            ><UiRadioGroupItem :value="count" :aria-label="String(count)" class="sr-only" />{{ count }}</label>
          </UiRadioGroup>
          <UiPagination
            v-model:page="samplePage" :items-per-page="size" :total="filteredJobs.length" :sibling-count="1"
            class="w-auto max-w-full" aria-label="样本分页"
          >
            <UiPaginationContent v-slot="{ items }" class="flex-wrap">
              <UiPaginationPrevious size="icon-sm" aria-label="上一页"><RiArrowLeftSLine aria-hidden="true" /></UiPaginationPrevious>
              <template v-for="(item, index) in items" :key="index">
                <UiPaginationItem
                  v-if="item.type === 'page'" :value="item.value" :is-active="item.value === samplePage"
                  :aria-label="`第 ${item.value} 页`" :aria-current="item.value === samplePage ? 'page' : undefined" size="icon-sm"
                  class="font-mono tabular-nums"
                >{{ item.value }}</UiPaginationItem>
                <UiPaginationEllipsis v-else />
              </template>
              <UiPaginationNext size="icon-sm" aria-label="下一页"><RiArrowRightSLine aria-hidden="true" /></UiPaginationNext>
            </UiPaginationContent>
          </UiPagination>
        </div>
      </div>
    </section>

    <JobSheet :job="selected" @close="selected = null" @close-auto-focus="restoreSheetFocus" />
  </section>
</template>
