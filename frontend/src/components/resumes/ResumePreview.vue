<script setup lang="ts">
import { computed, shallowRef, useTemplateRef, watch } from 'vue'
import { useEventListener, useResizeObserver, useStyleTag } from '@vueuse/core'
import { loadResumeMath, type ResumeMathEngine } from '@/lib/resume-math'
import { measureResumePages, type ResumePageMeasurement, type ResumePagination } from '@/lib/resume-pagination'
import { sliceResumePages, type ResumePage } from '@/lib/resume-pages'
import { RESUME_DOC_CSS } from '@/lib/resume-doc-style'
import { resumeLayout } from '@/lib/resume-layout'
import { resumeCompactClass, resumePageWidth } from '@/lib/resume-render'
import { resumeThemeAttribute, type ResumeThemeId } from '@/lib/resume-theme'
import { resumeHasMath, resumePreview } from '@/lib/resumes'
// The alias form keeps the view test harness able to load the SFC outside a browser.
import ResumeLayoutNode from '@/components/resumes/ResumeLayoutNode.vue'

const props = defineProps<{
  content: string; images?: Record<string, string>; compact?: boolean; estimatePages?: boolean; reader?: boolean; themeId?: ResumeThemeId
}>()
const emit = defineEmits<{ pagination: [result: ResumePagination | null] }>()
const scales = [
  { label: '适宽', value: 0 },
  { label: '原尺寸 100%', value: 1 },
  { label: '放大 125%', value: 1.25 },
]
const scale = shallowRef(props.reader ? 1 : 0)
const blocks = computed(() => resumePreview(props.content))
const layout = computed(() => resumeLayout(blocks.value))
const textOnly = computed(() => blocks.value.every(block => {
  if (block.kind === 'heading' || block.kind === 'text') return block.inline.every(token => token.kind === 'text')
  return block.kind === 'list' && block.items.every(item => item.every(token => token.kind === 'text'))
}))
const measureDoc = useTemplateRef('measureDoc')
const measurement = shallowRef<ResumePageMeasurement | null>(null)
const visiblePages = computed<ResumePage[]>(() => {
  const result = measurement.value
  return result
    ? sliceResumePages(layout.value, result.units, result.breaks.starts)
    : [layout.value.map((_, node) => ({ kind: 'node', node }))]
})
useStyleTag(RESUME_DOC_CSS, { id: 'resume-doc' })
const math = shallowRef({ mathEngine: null as ResumeMathEngine | null, mathLoading: false, mathLoadFailed: false })

watch(() => resumeHasMath(blocks.value), async (hasMath, _, onCleanup) => {
  if (!hasMath || math.value.mathEngine) return
  let active = true
  onCleanup(() => { active = false })
  math.value = { mathEngine: null, mathLoading: true, mathLoadFailed: false }
  try {
    const mathEngine = await loadResumeMath()
    if (active) math.value = { mathEngine, mathLoading: false, mathLoadFailed: false }
  } catch {
    if (active) math.value = { mathEngine: null, mathLoading: false, mathLoadFailed: true }
  }
}, { immediate: true })

function updatePagination() {
  if (!measureDoc.value) return
  measurement.value = measureResumePages(measureDoc.value, textOnly.value)
  if (props.estimatePages) emit('pagination', measurement.value?.pagination ?? null)
}

watch(layout, () => { measurement.value = null })
watch([measureDoc, blocks, () => props.compact, () => props.images, () => props.themeId, math], updatePagination, { flush: 'post' })
useResizeObserver(() => measureDoc.value, updatePagination)
useEventListener(() => globalThis.window, 'resize', updatePagination)
useEventListener(() => globalThis.document?.fonts, ['loading', 'loadingdone', 'loadingerror'], updatePagination)
</script>

<template>
  <div v-if="reader" role="group" aria-label="预览缩放" class="flex shrink-0 flex-wrap justify-center gap-1 py-1">
    <UiButton v-for="option in scales" :key="option.value" type="button" size="sm"
      :variant="scale === option.value ? 'secondary' : 'ghost'" :aria-pressed="scale === option.value"
      @click="scale = option.value">{{ option.label }}</UiButton>
  </div>
  <div class="resume-viewport" :class="{ 'min-h-0 flex-1 overscroll-contain bg-muted/40': reader }"
    :role="reader ? 'region' : undefined" :aria-label="reader ? '简历页面' : undefined" :tabindex="reader ? 0 : undefined">
    <div class="resume-measure" aria-hidden="true" inert>
      <div class="resume-page">
        <div ref="measureDoc" class="resume-doc" :class="{ [resumeCompactClass]: compact }"
          :data-resume-theme="resumeThemeAttribute(themeId)"
          @load.capture="updatePagination" @error.capture="updatePagination">
          <p v-if="!layout.length" class="opacity-75">此版本没有正文。</p>
          <ResumeLayoutNode v-for="(node, index) in layout" :key="index" :node="node" :images="images" v-bind="math" />
        </div>
      </div>
    </div>
    <article class="resume-preview" aria-label="简历预览" :data-resume-theme="resumeThemeAttribute(themeId)">
      <p v-if="measurement?.breaks.overflow" role="status" class="px-2 text-muted-foreground">
        有内容无法拆分且超出 A4 页面可用高度，实际打印分页可能不同。
      </p>
      <div v-for="(page, pageIndex) in visiblePages" :key="pageIndex" class="resume-page shadow-sm ring-1 ring-border" :style="{ zoom: scale || undefined }">
        <div class="resume-doc" :class="{ [resumeCompactClass]: compact }" :data-resume-theme="resumeThemeAttribute(themeId)">
          <p v-if="!layout.length" class="opacity-75">此版本没有正文。</p>
          <template v-for="item in page" :key="item.node">
            <ResumeLayoutNode :node="layout[item.node]!" :images="images" v-bind="math"
              :list-items="item.kind === 'list' ? item.items : undefined"
              :table-rows="item.kind === 'table' ? item.rows : undefined"
              :table-column-widths="measurement?.tableColumnWidths.get(item.node)" />
          </template>
        </div>
      </div>
    </article>
  </div>
</template>

<style scoped>
.resume-viewport {
  position: relative;
  container-type: inline-size;
  overflow: auto;
}

.resume-measure {
  position: absolute;
  top: 0;
  left: 0;
  width: 0;
  height: 0;
  overflow: hidden;
  visibility: hidden;
  pointer-events: none;
}

.resume-measure .resume-page {
  zoom: 1;
}

.resume-preview {
  display: grid;
  gap: 8mm;
  justify-items: center;
}

.resume-page {
  zoom: min(1, calc(100cqw / v-bind(resumePageWidth)));
}
@media screen {
  :global(.dark) .resume-preview .resume-page {
    filter: brightness(0.9);
  }
}
</style>
