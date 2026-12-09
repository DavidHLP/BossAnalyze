import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { resumeLayout } from '../src/lib/resume-layout.ts'
import { measureResumePages, paginateResumeBlocks } from '../src/lib/resume-pagination.ts'
import { sliceResumePages } from '../src/lib/resume-pages.ts'
import { resumePageContentHeightPx } from '../src/lib/resume-render.ts'
import { resumePreview } from '../src/lib/resumes.ts'

const pageHeight = Math.floor(resumePageContentHeightPx)
const fixtures = ['agent', 'backend', 'frontend', 'fullstack']
const read = name => readFileSync(new URL(`./fixtures/resumes/${name}.md`, import.meta.url), 'utf8')
const nodesOf = markdown => resumeLayout(resumePreview(markdown))

test('page starts record the first unit that no longer fits', () => {
  assert.deepEqual(paginateResumeBlocks([{ height: 100 }, { height: 40 }, { height: 30 }], 120),
    { pages: 2, starts: [0, 1], overflow: false })
  assert.deepEqual(paginateResumeBlocks([], 120), { pages: 1, starts: [0], overflow: false })
  assert.equal(paginateResumeBlocks([{ height: Number.NaN }], 120), null)
})

test('a keep-with-next heading moves with the block after it', () => {
  assert.deepEqual(paginateResumeBlocks([
    { height: pageHeight - 10 },
    { height: 30, keepWithNext: true },
    { height: 208 },
  ]), { pages: 2, starts: [0, 1], overflow: false })
})

test('content taller than a whole page stays on its own page and report overflow', () => {
  assert.deepEqual(paginateResumeBlocks([
    { height: 100 },
    { height: pageHeight + 1 },
    { height: 50 },
  ]), { pages: 3, starts: [0, 1, 2], overflow: true })
})

test('unmeasurable layout waits, but a missing image does not stop page slicing', () => {
  const block = (top, bottom) => ({
    getBoundingClientRect: () => ({ top, bottom }),
    matches: () => false,
  })
  let width = 0
  const article = {
    ownerDocument: {
      defaultView: { HTMLTableElement: class {}, getComputedStyle: () => ({ width: '710px' }) },
      fonts: { status: 'loaded' },
    },
    getBoundingClientRect: () => ({ top: 0, width }),
    scrollWidth: 710,
    clientWidth: 710,
    querySelector: () => null,
    querySelectorAll: () => [{ querySelector: () => null }],
    children: [block(0, pageHeight - 10), block(pageHeight - 5, pageHeight + 20)],
  }
  assert.equal(measureResumePages(article, false), null)
  width = 710
  const measurement = measureResumePages(article, false)
  assert.deepEqual(measurement.breaks, { pages: 2, starts: [0, 1], overflow: false })
  assert.equal(measurement.pagination, null)
})

test('a list splits between items and keeps the original item indexes', () => {
  const nodes = nodesOf('## 项目\n\n- 甲\n- 乙')
  const units = [
    { node: 0, height: 60 },
    { node: 1, height: 60, li: 0 },
    { node: 1, height: 60, li: 1 },
  ]
  const breaks = paginateResumeBlocks(units, 120)
  assert.deepEqual(breaks.starts, [0, 2])
  assert.deepEqual(sliceResumePages(nodes, units, breaks.starts), [
    [{ kind: 'node', node: 0 }, { kind: 'list', node: 1, items: [0] }],
    [{ kind: 'list', node: 1, items: [1] }],
  ])
})

test('a table repeats its header on continuation pages', () => {
  const nodes = nodesOf('| 甲 | 乙 |\n| --- | --- |\n| 1 | 2 |\n| 3 | 4 |\n| 5 | 6 |')
  const units = [
    { node: 0, height: 40, keepWithNext: true, row: 0 },
    { node: 0, height: 60, row: 1 },
    { node: 0, height: 60, repeatOnBreak: 40, row: 2 },
    { node: 0, height: 60, repeatOnBreak: 40, row: 3 },
  ]
  const breaks = paginateResumeBlocks(units, 130)
  assert.deepEqual(breaks.starts, [0, 2, 3])
  assert.deepEqual(sliceResumePages(nodes, units, breaks.starts), [
    [{ kind: 'table', node: 0, rows: [0] }],
    [{ kind: 'table', node: 0, rows: [1] }],
    [{ kind: 'table', node: 0, rows: [2] }],
  ])
})

test('every fixture renders each layout node exactly once across its pages', () => {
  for (const name of fixtures) {
    const nodes = nodesOf(read(name))
    const units = nodes.flatMap((node, index) => {
      if (node.kind === 'block' && node.block.kind === 'list') {
        return node.block.items.map((_, li) => ({ node: index, height: 90, li }))
      }
      if (node.kind === 'block' && node.block.kind === 'table') {
        return [
          { node: index, height: 50, keepWithNext: true, row: 0 },
          ...node.block.rows.map((_, row) => ({ node: index, height: 70, repeatOnBreak: 50, row: row + 1 })),
        ]
      }
      return [{ node: index, height: 150 }]
    })
    const breaks = paginateResumeBlocks(units)
    assert.ok(breaks && breaks.pages > 1, name)
    assert.equal(breaks.starts[0], 0, name)
    assert.ok(breaks.starts.every((start, page) => start < units.length &&
      start < (breaks.starts[page + 1] ?? units.length)), name)
    const pages = sliceResumePages(nodes, units, breaks.starts)
    assert.equal(pages.length, breaks.pages, name)
    const rendered = pages.flat().map(item => item.node)
      .filter((node, index, all) => index === 0 || all[index - 1] !== node)
    assert.deepEqual(rendered, nodes.map((_, index) => index), name)
    assert.ok(pages.every(page => page.length > 0), name)
  }
})
