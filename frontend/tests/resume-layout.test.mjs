import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { RESUME_DOC_CSS } from '../src/lib/resume-doc-style.ts'
import { resumeLayout } from '../src/lib/resume-layout.ts'
import { resumeHtml, resumePreview } from '../src/lib/resumes.ts'

const fixtures = ['agent', 'backend', 'frontend', 'fullstack']
const read = name => readFileSync(new URL(`./fixtures/resumes/${name}.md`, import.meta.url), 'utf8')
const source = path => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
const nodesOf = markdown => resumeLayout(resumePreview(markdown))
const text = inline => inline.map(token => token.kind === 'math' ? token.raw : token.text).join('')

test('projects the name, subtitle and ordered two-column contact area', () => {
  const nodes = nodesOf(read('agent'))
  assert.deepEqual(nodes[0], { kind: 'name', inline: [{ kind: 'text', text: '示例求职者' }] })
  assert.deepEqual(nodes[1], { kind: 'subtitle', inline: [{ kind: 'text', text: 'Agent / AI 应用工程师' }] })
  assert.equal(nodes[2].kind, 'contact')
  assert.deepEqual(nodes[2].fields.map(field => field.label), ['城市', '电话', '邮箱', '微信', 'GitHub', '博客'])
  assert.deepEqual(nodes[2].fields.map(field => text(field.value)), [
    '测试城市 · 示例区', '00000000000', 'resume-fixture@example.invalid', 'resume-fixture-id',
    'example-resume-fixture', 'example.invalid/resume',
  ])
  assert.deepEqual(nodes[2].fields[2].value, [
    { kind: 'link', text: 'resume-fixture@example.invalid', href: 'mailto:resume-fixture@example.invalid' },
  ])
})

test('every fixture projects its identity block, dates, tags and technology chips', () => {
  for (const name of fixtures) {
    const nodes = nodesOf(read(name))
    assert.equal(nodes[0].kind, 'name', name)
    assert.equal(nodes[1].kind, 'subtitle', name)
    assert.equal(nodes[2].kind, 'contact', name)
    assert.equal(nodes[2].fields.length, 6, name)
    assert.ok(nodes.some(node => node.kind === 'section'), name)
    const entries = nodes.filter(node => node.kind === 'entry')
    assert.ok(entries.length > 0, name)
    assert.ok(entries.some(entry => entry.date && text(entry.date) === '2025.10 - 至今'), name)
    assert.ok(entries.some(entry => entry.tag && ['个人项目', '开源项目', '开源与工程工具'].includes(text(entry.tag))), name)
    const chips = nodes.filter(node => node.kind === 'chips')
    assert.ok(chips.length > 0, name)
    assert.ok(chips.some(node => node.label === '技术栈' &&
      node.items.map(item => text(item)).includes('Python')), name)
  }
})

test('keeps unknown labels and unrelated blocks verbatim in document order', () => {
  const markdown = [
    '# 名字',
    '// 职位',
    '城市: 杭州',
    '未知字段: 原样保留',
    '## 分节',
    '### 条目',
    '// 2024.01 - 2024.12',
    '技术栈: 甲、**乙**',
    '普通正文 **强调**',
    '### 第二条目',
    '// 个人项目',
  ].join('\n')
  const nodes = nodesOf(markdown)
  assert.deepEqual(nodes.map(node => node.kind),
    ['name', 'subtitle', 'contact', 'block', 'section', 'entry', 'chips', 'block', 'entry'])
  assert.deepEqual(nodes[2].fields.map(field => field.label), ['城市'])
  assert.deepEqual(nodes[3].block, resumePreview('未知字段: 原样保留')[0])
  assert.deepEqual(text(nodes[5].date), '2024.01 - 2024.12')
  assert.deepEqual(nodes[6].items, [
    [{ kind: 'text', text: '甲' }],
    [{ kind: 'strong', text: '乙' }],
  ])
  assert.equal(text(nodes[7].block.inline), '普通正文 强调')
  assert.deepEqual(text(nodes[8].tag), '个人项目')
  assert.equal(nodes[8].date, null)
})

test('leaves formatted prefixes and empty markers as ordinary Markdown', () => {
  const blocks = resumePreview('# 姓名\n//\n**邮箱**: demo@example.invalid\n`技术栈:` Vue、Go\n### 项目\n**//** 项目说明')
  const nodes = resumeLayout(blocks)
  assert.deepEqual(nodes.map(node => node.kind), ['name', 'block', 'block', 'block', 'entry', 'block'])
  for (const index of [1, 2, 3, 5]) assert.equal(nodes[index].block, blocks[index])
})

test('standalone HTML renders the shared projection instead of flat headings', () => {
  const html = resumeHtml('简历', read('agent'))
  assert.match(html, /<h1 class="resume-name">示例求职者<\/h1>/)
  assert.match(html, /<p class="resume-subtitle">Agent \/ AI 应用工程师<\/p>/)
  assert.match(html, /<div class="resume-contact">/)
  assert.deepEqual([...html.matchAll(/resume-contact-label">([^<]+)<\/span>/g)].map(match => match[1]),
    ['城市:', '电话:', '邮箱:', '微信:', 'GitHub:', '博客:'])
  assert.match(html, /<h2 class="resume-section">AI 与 Agent 项目<\/h2>/)
  assert.match(html, /<h3 class="resume-entry"><span class="resume-entry-title">/)
  assert.match(html, /<span class="resume-entry-date">2025\.10 - 至今<\/span>/)
  assert.match(html, /<span class="resume-entry-tag">个人项目<\/span>/)
  assert.match(html, /<div class="resume-chips">.*<span class="resume-chip">Python<\/span>/)
  assert.match(resumeHtml('简历', '技术栈: Python、Vue'), /Python<\/span> <span class="resume-chip">Vue/)
  assert.ok(html.indexOf('示例求职者') < html.indexOf('AI 与 Agent 项目'))
})

test('every fixture exports the projection in document order', () => {
  const opening = {
    name: '<h1 class="resume-name">',
    subtitle: '<p class="resume-subtitle">',
    contact: '<div class="resume-contact">',
    section: '<h2 class="resume-section">',
    entry: '<h3 class="resume-entry">',
    chips: '<div class="resume-chips">',
  }
  for (const name of fixtures) {
    const markdown = read(name)
    const html = resumeHtml('简历', markdown)
    let cursor = 0
    for (const node of nodesOf(markdown)) {
      const tag = opening[node.kind]
      if (!tag) continue
      const at = html.indexOf(tag, cursor)
      assert.ok(at >= cursor, `${name}: ${node.kind} exports after the previous projection node`)
      cursor = at + tag.length
    }
    assert.match(html, /<span class="resume-entry-date">[^<]+<\/span>/, name)
    assert.match(html, /<span class="resume-entry-tag">/, name)
    assert.match(html, /<span class="resume-chip">/, name)
  }
})

test('semantic layout styles live in the shared document stylesheet', () => {
  assert.match(RESUME_DOC_CSS, /\.resume-contact\s*\{[^}]*grid-template-columns:\s*repeat\(2,/)
  assert.match(RESUME_DOC_CSS, /\.resume-entry-date\s*\{[^}]*white-space:\s*nowrap/)
  assert.match(RESUME_DOC_CSS, /\.resume-chips\s*\{[^}]*break-inside:\s*avoid/)
  assert.match(RESUME_DOC_CSS, /\.resume-chips-label\s*\{[^}]*font-weight:\s*600/)
})

test('preview and export both consume resumeLayout without duplicating semantics', () => {
  const preview = source('components/resumes/ResumePreview.vue')
  const resumes = source('lib/resumes.ts')
  assert.match(preview, /import \{ resumeLayout \} from '@\/lib\/resume-layout'/)
  assert.match(preview, /v-for="[^"]* in layout"/)
  assert.match(resumes, /import \{ resumeLayout \} from '\.\/resume-layout\.ts'/)
  assert.match(resumes, /resumeLayout\(blocks\)/)
})
