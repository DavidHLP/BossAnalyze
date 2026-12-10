import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { RESUME_DOC_CSS, RESUME_PAGE_HEIGHT, RESUME_PAGE_PADDING, RESUME_PAGE_WIDTH } from '../src/lib/resume-doc-style.ts'
import { resumeHtml } from '../src/lib/resumes.ts'

const source = (path) => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')

test('the shared stylesheet fixes A4 paper and a light ink palette', () => {
  assert.match(RESUME_DOC_CSS, /\.resume-page\s*\{[^}]*box-sizing:\s*border-box/)
  assert.match(RESUME_DOC_CSS, /\.resume-page\s*\{[^}]*width:\s*210mm/)
  assert.match(RESUME_DOC_CSS, /\.resume-page\s*\{[^}]*min-height:\s*297mm/)
  assert.match(RESUME_DOC_CSS, /\.resume-page\s*\{[^}]*padding:\s*12mm 11mm/)
  assert.match(RESUME_DOC_CSS, /\.resume-page\s*\{[^}]*background:\s*#fff/)
  assert.match(RESUME_DOC_CSS, /\.resume-page\s*\{[^}]*color:\s*#161616/)
  assert.match(RESUME_DOC_CSS, /\.resume-doc\s*\{[^}]*font-size:\s*10\.5pt/)
  assert.match(RESUME_DOC_CSS, /\.resume-doc\s*\{[^}]*line-height:\s*15pt/)
})

test('the shared stylesheet carries the document typography scale', () => {
  assert.match(RESUME_DOC_CSS, /\.resume-name\s*\{[^}]*font-size:\s*20pt/)
  assert.match(RESUME_DOC_CSS, /\.resume-subtitle\s*\{[^}]*font-size:\s*11pt/)
  assert.match(RESUME_DOC_CSS, /\.resume-section\s*\{[^}]*border-left:\s*3px solid/)
  assert.match(RESUME_DOC_CSS, /\.resume-section\s*\{[^}]*font-size:\s*12pt/)
  assert.match(RESUME_DOC_CSS, /\.resume-entry\s*\{[^}]*font-size:\s*11pt/)
  assert.match(RESUME_DOC_CSS, /\.resume-entry-date\s*\{[^}]*margin-left:\s*auto/)
  assert.match(RESUME_DOC_CSS, /\.resume-doc :is\(ul, ol\)\s*\{[^}]*padding-inline-start:\s*4mm/)
  assert.match(RESUME_DOC_CSS, /\.resume-doc li\s*\{[^}]*margin-bottom:\s*0\.5mm/)
  assert.match(RESUME_DOC_CSS, /\.resume-chip\s*\{[^}]*font-size:\s*8\.5pt/)
})

test('export embeds the shared stylesheet with A4 print margins', () => {
  const html = resumeHtml('简历', '# 姓名\n\n正文')
  assert.ok(html.includes(RESUME_DOC_CSS))
  assert.match(html, /@page\s*\{\s*size:\s*A4;\s*margin:\s*12mm 11mm;\s*\}/)
  assert.match(html, /<body class="resume-page">/)
  assert.match(html, /<article class="resume-doc">/)
})

test('export derives the A4 print box from the shared page constants', () => {
  const html = resumeHtml('简历', '# 姓名\n\n正文')
  assert.ok(html.includes(`@page { size: A4; margin: ${RESUME_PAGE_PADDING}; }`))
  assert.ok(html.includes(`width: ${RESUME_PAGE_WIDTH};`))
  assert.ok(html.includes(`min-height: ${RESUME_PAGE_HEIGHT};`))
})

test('preview and export consume the same document stylesheet', () => {
  const preview = source('components/resumes/ResumePreview.vue')
  const resumes = source('lib/resumes.ts')
  assert.match(preview, /import \{ RESUME_DOC_CSS \} from '@\/lib\/resume-doc-style'/)
  assert.match(preview, /useStyleTag\(RESUME_DOC_CSS/)
  assert.match(preview, /<div[^>]*class="resume-doc"/)
  assert.match(preview, /class="resume-page\b/)
  assert.doesNotMatch(preview, /resumeLayoutCss|aspect-\[210\/297\]|max-w-2xl|text-sm/)
  assert.match(resumes, /import \{[^}]*RESUME_DOC_CSS[^}]*\} from '\.\/resume-doc-style\.ts'/)
  assert.doesNotMatch(resumes, /resumeLayoutCss/)
})
