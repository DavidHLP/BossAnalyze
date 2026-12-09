<script setup lang="ts">
import { computed } from 'vue'
import type { ResumeLayoutNode } from '@/lib/resume-layout'
import type { ResumeMathEngine } from '@/lib/resume-math'
import MathNode from './MathNode.vue'
import ResumePreviewInline from './ResumePreviewInline.vue'

const props = defineProps<{
  node: ResumeLayoutNode
  images?: Record<string, string>
  mathEngine: ResumeMathEngine | null
  mathLoading: boolean
  mathLoadFailed: boolean
  listItems?: number[]
  tableRows?: number[]
  tableColumnWidths?: number[]
}>()

const listIndexes = computed(() => {
  if (props.listItems) return props.listItems
  const block = props.node.kind === 'block' ? props.node.block : null
  return block?.kind === 'list' ? block.items.map((_, index) => index) : []
})
const listStart = computed(() => {
  const block = props.node.kind === 'block' ? props.node.block : null
  if (block?.kind !== 'list' || block.start === null) return undefined
  return block.start + (props.listItems?.[0] ?? 0)
})
const tableIndexes = computed(() => {
  if (props.tableRows) return props.tableRows
  const block = props.node.kind === 'block' ? props.node.block : null
  return block?.kind === 'table' ? block.rows.map((_, index) => index) : []
})
const fragmentColumnWidths = computed(() => {
  const block = props.node.kind === 'block' ? props.node.block : null
  if (block?.kind === 'table' && props.tableRows && props.tableRows.length < block.rows.length) {
    return props.tableColumnWidths
  }
})
const math = computed(() => ({
  mathEngine: props.mathEngine, mathLoading: props.mathLoading, mathLoadFailed: props.mathLoadFailed,
}))
</script>

<template>
  <h1 v-if="node.kind === 'name'" class="resume-name"><ResumePreviewInline v-bind="math" :tokens="node.inline" /></h1>
  <p v-else-if="node.kind === 'subtitle'" class="resume-subtitle"><ResumePreviewInline v-bind="math" :tokens="node.inline" /></p>
  <div v-else-if="node.kind === 'contact'" class="resume-contact">
    <span v-for="(field, fieldIndex) in node.fields" :key="fieldIndex" class="resume-contact-field">
      <span class="resume-contact-label">{{ field.label }}:</span>{{ ' ' }}
      <ResumePreviewInline v-bind="math" :tokens="field.value" />
    </span>
  </div>
  <h2 v-else-if="node.kind === 'section'" class="resume-section"><ResumePreviewInline v-bind="math" :tokens="node.inline" /></h2>
  <h3 v-else-if="node.kind === 'entry'" class="resume-entry">
    <span class="resume-entry-title"><ResumePreviewInline v-bind="math" :tokens="node.inline" /></span>
    <span v-if="node.tag" class="resume-entry-tag"><ResumePreviewInline v-bind="math" :tokens="node.tag" /></span>
    <span v-if="node.date" class="resume-entry-date"><ResumePreviewInline v-bind="math" :tokens="node.date" /></span>
  </h3>
  <div v-else-if="node.kind === 'chips'" class="resume-chips">
    <span class="resume-chips-label">{{ node.label }}:</span>
    <template v-for="(item, itemIndex) in node.items" :key="itemIndex">
      {{ ' ' }}<span class="resume-chip"><ResumePreviewInline v-bind="math" :tokens="item" /></span>
    </template>
  </div>
  <template v-else-if="node.kind === 'block'">
    <component :is="'h' + node.block.level" v-if="node.block.kind === 'heading'"><ResumePreviewInline v-bind="math" :tokens="node.block.inline" /></component>
    <hr v-else-if="node.block.kind === 'rule'" />
    <figure v-else-if="node.block.kind === 'asset'">
      <img v-if="images && Object.hasOwn(images, node.block.fileName)" :src="images[node.block.fileName]" :alt="node.block.text" />
      <figcaption v-else>{{ node.block.text || '图片素材' }} · 图片无法加载</figcaption>
    </figure>
    <component :is="listStart === undefined ? 'ul' : 'ol'" v-else-if="node.block.kind === 'list'" :start="listStart">
      <li v-for="index in listIndexes" :key="index"><ResumePreviewInline v-bind="math" :tokens="node.block.items[index]!" /></li>
    </component>
    <pre v-else-if="node.block.kind === 'code'"><code>{{ node.block.text }}</code></pre>
    <table v-else-if="node.block.kind === 'table'" :style="fragmentColumnWidths ? { tableLayout: 'fixed' } : undefined">
      <colgroup v-if="fragmentColumnWidths">
        <col v-for="(width, index) in fragmentColumnWidths" :key="index" :style="{ width: width + 'px' }" />
      </colgroup>
      <thead><tr><th v-for="(cell, i) in node.block.headers" :key="i" scope="col"><ResumePreviewInline v-bind="math" :tokens="cell" /></th></tr></thead>
      <tbody><tr v-for="index in tableIndexes" :key="index"><td v-for="(cell, j) in node.block.rows[index]" :key="j"><ResumePreviewInline v-bind="math" :tokens="cell" /></td></tr></tbody>
    </table>
    <p v-else-if="node.block.kind === 'text'"><ResumePreviewInline v-bind="math" :tokens="node.block.inline" /></p>
    <MathNode v-else-if="node.block.kind === 'math'" display :tex="node.block.tex" :raw="node.block.raw"
      :engine="mathEngine" :loading="mathLoading" :load-failed="mathLoadFailed" />
  </template>
</template>
