import { resumeFormSectionKind, type ResumeFormSection } from './resume-form.ts'
import { resumePageContentHeightPx } from './resume-render.ts'
import { resumePreview, type ResumeInline, type ResumeSourceRange } from './resumes.ts'

export interface ResumePageBlock {
  height: number
  gapBefore?: number
  keepWithNext?: boolean
  repeatOnBreak?: number
}

export interface ResumePagination {
  pages: number
  overflowLines: number | null
}

export interface ResumePageBreaks {
  pages: number
  starts: number[]
  overflow: boolean
}

export function paginateResumeBlocks(
  blocks: readonly ResumePageBlock[], pageHeight = resumePageContentHeightPx,
): ResumePageBreaks | null {
  let pages = 1
  let used = 0
  const starts = [0]
  let overflow = false
  let group: ResumePageBlock | undefined
  let groupStart = 0
  let groupHeight = 0
  for (const [index, block] of blocks.entries()) {
    const { height, gapBefore = 0, repeatOnBreak = 0 } = block
    if (![height, gapBefore, repeatOnBreak].every(value => Number.isFinite(value) && value >= 0)) return null
    if (group) {
      groupHeight += height + gapBefore
    } else {
      group = block
      groupStart = index
      groupHeight = height
    }
    if (block.keepWithNext && index < blocks.length - 1) continue

    const end = used + (group.gapBefore ?? 0) + groupHeight
    if (end > pageHeight && used > 0) {
      pages++
      starts.push(groupStart)
      // Gap before a block is discarded at an automatic break. A table header repeats there.
      used = (group.repeatOnBreak ?? 0) + groupHeight
    } else {
      used = end
    }
    if (used > pageHeight) overflow = true
    group = undefined
    groupHeight = 0
  }
  return { pages, starts, overflow }
}

export function estimateResumePagination(
  blocks: readonly ResumePageBlock[], textLineHeight?: number,
): ResumePagination | null {
  const breaks = paginateResumeBlocks(blocks)
  if (!breaks || breaks.overflow) return null
  const pageHeight = resumePageContentHeightPx
  let total = 0
  for (const block of blocks) total += (block.gapBefore ?? 0) + block.height
  const overflowLines = breaks.pages > 1 && textLineHeight && Number.isFinite(textLineHeight) && textLineHeight > 0
    ? Math.ceil((total - pageHeight) / textLineHeight) : 0
  return { pages: breaks.pages, overflowLines: overflowLines > 0 ? overflowLines : null }
}

export interface ResumeMeasureUnit extends ResumePageBlock {
  node: number
  li?: number
  row?: number
}

export interface ResumePageMeasurement {
  units: ResumeMeasureUnit[]
  breaks: ResumePageBreaks
  tableColumnWidths: Map<number, number[]>
  pagination: ResumePagination | null
}

export function measureResumePages(article: HTMLElement, textOnly: boolean): ResumePageMeasurement | null {
  const view = article.ownerDocument?.defaultView
  if (!view) return null
  const articleRect = article.getBoundingClientRect()
  const articleStyle = view.getComputedStyle(article)
  const zoom = articleRect.width / parseFloat(articleStyle.width)
  if (!Number.isFinite(zoom) || zoom <= 0 || article.scrollWidth > article.clientWidth + 1) return null
  if (article.ownerDocument.fonts?.status !== 'loaded') return null
  const uncertainContent = article.querySelector('[role="note"]') || Array.from(article.querySelectorAll('figure')).some(figure => {
    const image = figure.querySelector('img')
    return !image?.complete || !image.naturalHeight
  })

  const units: ResumeMeasureUnit[] = []
  const tableColumnWidths = new Map<number, number[]>()
  let previousBottom = articleRect.top
  function append(top: number, bottom: number, options: Omit<ResumeMeasureUnit, 'height' | 'gapBefore'>) {
    units.push({ height: (bottom - top) / zoom, gapBefore: Math.max(0, (top - previousBottom) / zoom), ...options })
    previousBottom = bottom
  }

  for (const [node, element] of Array.from(article.children).entries()) {
    const { top, bottom } = element.getBoundingClientRect()
    if (element instanceof view.HTMLTableElement && element.rows.length > 0) {
      const firstRow = element.rows[0]!
      tableColumnWidths.set(node, Array.from(firstRow.cells, cell => cell.getBoundingClientRect().width / zoom))
      const rows = Array.from(element.rows, row => row.getBoundingClientRect())
      const header = rows[1] ? (rows[1].top - top) / zoom : 0
      rows.forEach((row, index) => append(index === 0 ? top : row.top,
        index === rows.length - 1 ? bottom : row.bottom,
        { keepWithNext: index === 0 && rows.length > 1, repeatOnBreak: index > 1 ? header : 0, node, row: index }))
    } else if (element.matches('ul, ol') && element.children.length > 0) {
      const items = Array.from(element.children)
      items.forEach((item, index) => {
        const rect = item.getBoundingClientRect()
        append(index === 0 ? top : rect.top, index === items.length - 1 ? bottom : rect.bottom, { node, li: index })
      })
    } else {
      append(top, bottom, { keepWithNext: view.getComputedStyle(element).breakAfter === 'avoid', node })
    }
  }

  const breaks = paginateResumeBlocks(units)
  if (!breaks) return null
  return {
    units,
    breaks,
    tableColumnWidths,
    pagination: uncertainContent ? null : estimateResumePagination(units, textOnly ? parseFloat(articleStyle.lineHeight) : undefined),
  }
}

export function measureResumePagination(article: HTMLElement, textOnly: boolean): ResumePagination | null {
  return measureResumePages(article, textOnly)?.pagination ?? null
}

export type ResumePaginationSuggestion = ResumeSourceRange & {
  kind: 'oldest-experience' | 'merge-points' | 'shorten-summary'
}

function startMonth(label: string) {
  // A single year in a project or company name does not identify an employment period.
  const period = /(?:^|[^\d])((?:19|20)\d{2})(?:[./年-](0?[1-9]|1[0-2])(?!\d)月?)?\s*(?:[-–—~～至到]\s*)(?=(?:19|20)\d{2}|至今|今|present|current)/i.exec(label)
  return period ? Number(period[1]) * 12 + Number(period[2] ?? 0) : null
}

function renderedText(tokens: ResumeInline[]) {
  return tokens.map(token => token.kind === 'math' ? token.raw : token.text).join('')
}

export function resumePaginationSuggestions(source: string): ResumePaginationSuggestion[] {
  let section: { level: number; kind: ResumeFormSection | 'summary' } | undefined
  const experiences: (ResumeSourceRange & { month: number | null })[] = []
  let pendingExperience: typeof experiences[number] | undefined
  let pointRange: ResumeSourceRange | undefined
  let summaryRange: ResumeSourceRange | undefined

  resumePreview(source, (block, range) => {
    if (block.kind === 'heading') {
      const label = renderedText(block.inline).trim().replace(/\s+#+$/, '')
      pendingExperience = undefined
      if (section && block.level <= section.level) section = undefined
      if (section?.kind === 'work' && block.level === section.level + 1) {
        pendingExperience = { ...range, month: startMonth(label) }
        experiences.push(pendingExperience)
      } else if (block.level < 3) {
        const kind = resumeFormSectionKind(label)
        if (kind) section = { level: block.level, kind }
        else if (/^(摘要|个人摘要|个人简介|个人总结|个人概述|职业概述|自我评价|summary|professional summary|profile)$/i.test(label)) {
          section = { level: block.level, kind: 'summary' }
        }
      }
      return
    }

    if (block.kind === 'text') {
      const text = renderedText(block.inline).trim()
      if (pendingExperience?.month === null) pendingExperience.month = startMonth(text)
      if (section?.kind === 'summary' && text.length >= 80 &&
        (!summaryRange || range.end - range.start > summaryRange.end - summaryRange.start)) summaryRange = range
    }
    pendingExperience = undefined

    if (block.kind === 'list' && section?.kind !== 'basics' && section?.kind !== 'education') {
      let previousPointStart: number | undefined
      let index = 0
      for (const line of source.slice(range.start, range.end).matchAll(/[^\r\n]+/g)) {
        const start = range.start + line.index
        const end = start + line[0].length
        const fields = renderedText(block.items[index++]!).split('｜')
        if (section?.kind === 'work' && fields.length === 3) {
          experiences.push({ start, end, month: startMonth(fields[0]!) })
          previousPointStart = undefined
        } else {
          if (!pointRange && previousPointStart !== undefined) pointRange = { start: previousPointStart, end }
          previousPointStart = start
        }
      }
    }
  })

  const suggestions: ResumePaginationSuggestion[] = []
  if (experiences.length > 1 && experiences.every(entry => entry.month !== null)) {
    const oldest = experiences.reduce((first, entry) => entry.month! < first.month! ? entry : first)
    suggestions.push({ kind: 'oldest-experience', start: oldest.start, end: oldest.end })
  }
  if (pointRange) suggestions.push({ kind: 'merge-points', ...pointRange })
  if (summaryRange) suggestions.push({ kind: 'shorten-summary', ...summaryRange })
  return suggestions
}
