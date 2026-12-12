import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resumeComparison, resumeLineDiff, resumeStamp, resumeTime } from '../src/lib/resumes.ts'

const epoch = 1704164645000
const iso = '2024-01-02T03:04:05Z'
const shown = '2024-01-02 03:04:05'

test('resumeStamp normalizes epoch millis, ISO strings and garbage', () => {
  assert.equal(resumeStamp(epoch), epoch)
  assert.equal(resumeStamp(iso), epoch)
  assert.equal(resumeStamp(String(epoch)), epoch)
  assert.equal(resumeStamp(undefined), 0)
  assert.equal(resumeStamp(''), 0)
  assert.equal(resumeStamp('not-a-time'), 0)
})

test('resume sorting tolerates mixed timestamp shapes without throwing', () => {
  const rows = [
    { id: 'a', updatedAt: undefined, createdAt: iso },
    { id: 'b', updatedAt: epoch + 2000 },
    { id: 'c', updatedAt: '2024-01-02T03:04:06Z' },
    { id: 'd', updatedAt: 'garbage' },
  ]
  const sorted = rows.sort((a, b) =>
    resumeStamp(b.updatedAt ?? b.createdAt) - resumeStamp(a.updatedAt ?? a.createdAt))
  assert.deepEqual(sorted.map(row => row.id), ['b', 'c', 'a', 'd'])
})

test('resumeTime shows epoch and ISO values identically and masks invalid input', () => {
  assert.equal(resumeTime(iso), shown)
  assert.equal(resumeTime(epoch), shown)
  assert.equal(resumeTime(String(epoch)), shown)
  assert.equal(resumeTime(undefined), '—')
  assert.equal(resumeTime('nope'), '—')
})

test('comparing across branches always shows additions in the newer version', () => {
  const old = { id: 'old', branch: 'main', commitTime: iso, content: '原文' }
  const recent = { id: 'new', branch: 'work', commitTime: epoch + 1000, content: '原文\n新增' }
  for (const [a, b] of [[recent, old], [old, recent]]) {
    const { from, to } = resumeComparison(a, b, [recent, old])
    assert.deepEqual(resumeLineDiff(from.content, to.content).lines, [
      { kind: 'unchanged', text: '原文' }, { kind: 'added', text: '新增' },
    ])
  }
})

test('tied or missing dates fall back to ancestry, then a stable order across branches', () => {
  const parent = { id: 'z', commitTime: epoch }
  const child = { id: 'a', commitTime: epoch, parentCommits: ['z'] }
  assert.equal(resumeComparison(child, parent, [child, parent]).from, parent)
  const other = { id: 'b' }
  assert.deepEqual(resumeComparison(other, child, [other, child]), resumeComparison(child, other, [other, child]))
})

test('change navigation groups replacements and skips long unchanged sections', () => {
  const prefix = '相同\n'.repeat(120)
  assert.deepEqual(resumeLineDiff(prefix + '旧\n相同', prefix + '新\n相同\n追加').changes, [120, 123])
  assert.deepEqual(resumeLineDiff(prefix, prefix).changes, [])
})
