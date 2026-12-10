import type { ResumeLayoutNode } from './resume-layout.ts'
import type { ResumeMeasureUnit } from './resume-pagination.ts'

export type ResumePageItem =
  | { kind: 'node'; node: number }
  | { kind: 'list'; node: number; items: number[] }
  | { kind: 'table'; node: number; rows: number[] }

export type ResumePage = ResumePageItem[]

export function sliceResumePages(
  nodes: readonly ResumeLayoutNode[],
  units: readonly ResumeMeasureUnit[],
  starts: readonly number[],
): ResumePage[] {
  if (!units.length) return [[]]
  const pages: ResumePage[] = []
  for (const [page, start] of starts.entries()) {
    const end = starts[page + 1] ?? units.length
    const items: ResumePageItem[] = []
    for (let index = start; index < end; index++) {
      const unit = units[index]!
      if (!nodes[unit.node]) continue
      const last = items[items.length - 1]
      if (unit.li !== undefined) {
        if (last?.kind === 'list' && last.node === unit.node) last.items.push(unit.li)
        else items.push({ kind: 'list', node: unit.node, items: [unit.li] })
      } else if (unit.row !== undefined) {
        if (last?.kind === 'table' && last.node === unit.node) {
          if (unit.row > 0) last.rows.push(unit.row - 1)
        } else {
          items.push({ kind: 'table', node: unit.node, rows: unit.row > 0 ? [unit.row - 1] : [] })
        }
      } else {
        items.push({ kind: 'node', node: unit.node })
      }
    }
    pages.push(items)
  }
  return pages
}
