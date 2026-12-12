// Run against an isolated interaction-audit Mock server with Chromium and Playwright installed:
// RESUME_MOCK_URL=http://127.0.0.1:5129 PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs \
//   mise exec node@26.7.0 -- pnpm exec node --test tests/resume-interactions.browser.mjs
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { after, before, test } from 'node:test'

const baseURL = process.env.RESUME_MOCK_URL
assert.ok(baseURL && new URL(baseURL).hostname === '127.0.0.1', 'Use a loopback audit Mock server')
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
let browser

before(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium' })
})
after(async () => { await browser?.close() })

async function editor(t, { content = '# 已提交正文', mobile = false, startInForm = false, colorScheme = 'light' } = {}) {
  const context = await browser.newContext({
    baseURL,
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: mobile,
    hasTouch: mobile,
    colorScheme,
    reducedMotion: 'reduce',
  })
  t.after(() => context.close())
  const page = await context.newPage()
  page.setDefaultTimeout(5500)
  await page.goto('/login')
  await page.locator('#email').fill('demo@bossanalyze.invalid')
  await page.locator('#password').fill('demo-only')
  const login = page.waitForResponse(response => response.url().endsWith('/api/auth/login'))
  await page.getByRole('button', { name: '登录', exact: true }).click()
  const response = await login
  assert.equal(response.headers()['x-bossanalyze-preview'], 'mock')
  const { data: { token } } = await response.json()
  await page.waitForURL(url => url.pathname !== '/login')

  async function api(method, path, data) {
    const reply = await context.request.fetch(path, {
      method, data, headers: { Authorization: 'Bearer ' + token },
    })
    assert.equal(reply.headers()['x-bossanalyze-preview'], 'mock')
    assert.equal(reply.ok(), true, method + ' ' + path)
    return (await reply.json()).data
  }

  const resume = await api('POST', '/api/resume', { title: '合成验收 ' + randomUUID().slice(0, 8), content })
  const path = '/resumes/' + resume.id
  const resource = '/api/resume/' + resume.id
  await page.goto(path + '/edit')
  const body = page.getByRole('textbox', { name: '简历正文' })
  if (!startInForm) {
    await page.getByRole('button', { name: '高级 Markdown' }).click()
    await body.waitFor()
  }
  return { page, body, path, resume, resource, api }
}

async function shot(page, name) {
  if (process.env.RESUME_SCREENSHOTS) {
    await page.screenshot({ path: resolve(process.env.RESUME_SCREENSHOTS, name + '.png') })
  }
}

test('resume themes roll back on failure and match the saved preview, HTML and print layout', async t => {
  const { page, resource, resume } = await editor(t, {
    content: '# 陈小明\n\n## 经历\n\n正文 [作品](https://example.invalid)\n\n---',
  })
  await page.setViewportSize({ width: 1920, height: 960 })
  const preview = page.getByRole('article', { name: '简历预览' })
  const themes = page.getByRole('group', { name: '简历主题' })
  const modern = themes.getByRole('button', { name: '现代' })
  const basic = themes.getByRole('button', { name: '简洁' })
  assert.ok(Math.abs(parseFloat(await preview.locator('.resume-name').evaluate(element =>
    getComputedStyle(element).fontSize)) - 20 * 96 / 72) < 0.02)
  assert.ok(Math.abs(parseFloat(await preview.locator('.resume-section').evaluate(element =>
    getComputedStyle(element).paddingBottom)) - 96 / 25.4) < 0.02)
  const fail = Promise.withResolvers()
  let savedTheme
  let requests = 0
  t.after(() => fail.resolve())
  await page.route('**' + resource + '/appearance', async route => {
    assert.equal(route.request().method(), 'PATCH')
    assert.deepEqual(route.request().postDataJSON(), { themeId: 'modern' })
    if (++requests === 1) {
      await fail.promise
      return route.fulfill({ status: 503, json: { code: 503 } })
    }
    savedTheme = 'modern'
    return route.fulfill({ json: { code: 200, data: { themeId: savedTheme } } })
  })
  await page.route('**' + resource, route => route.fulfill({
    json: { code: 200, data: { ...resume, themeId: savedTheme } },
  }))
  await page.route('**' + resource + '/version/history', route => route.fulfill({
    json: { code: 200, data: [{ id: 'snapshot', content: resume.content, message: '测试版本' }] },
  }))

  await modern.click()
  assert.equal(await modern.getAttribute('aria-pressed'), 'true')
  assert.equal(await basic.isDisabled(), true)
  assert.equal(await preview.getAttribute('data-resume-theme'), 'modern')
  fail.resolve()
  await page.getByRole('alert').filter({ hasText: /主题保存失败/ }).waitFor()
  assert.equal(requests, 1)
  assert.equal(await basic.getAttribute('aria-pressed'), 'true')
  assert.equal(await preview.getAttribute('data-resume-theme'), null)

  const saved = page.waitForResponse(response => response.url().endsWith(resource + '/appearance'))
  await modern.click()
  assert.equal((await saved).ok(), true)
  assert.equal(requests, 2)
  await page.reload()
  await preview.waitFor()
  assert.equal(await modern.getAttribute('aria-pressed'), 'true')

  const layout = article => article.evaluate(element => {
    const doc = element.querySelector('.resume-doc') ?? element
    const body = getComputedStyle(doc)
    const title = getComputedStyle(doc.querySelector('.resume-name'))
    const section = getComputedStyle(doc.querySelector('.resume-section'))
    return {
      width: Math.round(parseFloat(body.width)), bodySize: body.fontSize, bodyLineHeight: body.lineHeight,
      titleSize: title.fontSize, titleWeight: title.fontWeight,
      headingColor: title.color, sectionTop: section.marginTop, sectionRule: section.borderBottomColor,
      sectionRuleWidth: Math.round(parseFloat(section.borderBottomWidth)),
      linkColor: getComputedStyle(doc.querySelector('a')).color,
    }
  })
  const expected = await layout(preview)
  assert.equal(expected.width, 711)
  assert.equal(Math.round(parseFloat(expected.bodySize)), 14)
  assert.equal(expected.titleWeight, '700')
  assert.equal(expected.headingColor, 'rgb(25, 79, 107)')
  assert.equal(expected.sectionRuleWidth, 1)

  await page.getByRole('button', { name: '导出', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '导出简历' })
  const downloaded = page.waitForEvent('download')
  await dialog.getByRole('button', { name: '下载 HTML' }).click()
  const html = await readFile(await (await downloaded).path(), 'utf8')
  const exportPage = await page.context().newPage()
  await exportPage.setContent(html)
  assert.deepEqual(await layout(exportPage.locator('article')), expected)

  await page.evaluate(() => {
    const append = document.body.append.bind(document.body)
    document.body.append = (...nodes) => {
      for (const node of nodes) {
        if (node instanceof HTMLIFrameElement && node.title === '简历打印视图') {
          window.resumePrintHtml = node.srcdoc
          node.addEventListener('load', () => {
            const view = node.contentWindow
            view.print = () => {
              window.resumePrintInvoked = true
              view.dispatchEvent(new view.Event('afterprint'))
            }
          }, { capture: true, once: true })
        }
      }
      append(...nodes)
    }
  })
  await dialog.getByRole('button', { name: '打印 / 另存为 PDF' }).click()
  await page.waitForFunction(() => window.resumePrintInvoked === true)
  const printHtml = await page.evaluate(() => window.resumePrintHtml)
  assert.equal(printHtml, html)
  await exportPage.setContent(printHtml)
  // Print drops the page padding and leaves the A4 margins to @page; match that content width.
  await exportPage.setViewportSize({ width: 711, height: 1123 })
  await exportPage.emulateMedia({ media: 'print' })
  assert.deepEqual(await layout(exportPage.locator('article')), expected)

  await dialog.getByRole('button', { name: '关闭' }).click()
  await page.getByRole('link', { name: '版本历史' }).click()
  await page.getByRole('button', { name: '测试版本', exact: true }).click()
  await preview.waitFor()
  assert.equal(await preview.getAttribute('data-resume-theme'), 'modern')
})

test('dark-mode A4 preview keeps dates and long tags inside the page and estimates chip-heavy resumes', async t => {
  const content = [
    '# 示例求职者',
    '// Agent / AI 应用工程师',
    '城市: 测试城市 · 示例区',
    '电话: 00000000000',
    '邮箱: resume-fixture@example.invalid',
    'GitHub: example-resume-fixture',
    '## 项目经历',
    '### 智能体平台',
    '// 2025.10 - 至今',
    '技术栈: Python、TypeScript',
    '负责多智能体编排与评测，链接 https://example.invalid/' + 'x'.repeat(160),
    '### 附加项目',
    '// ' + 'longtag'.repeat(60),
  ].join('\n')
  const { page, body } = await editor(t, { content, colorScheme: 'dark' })
  const preview = page.getByRole('article', { name: '简历预览' })
  await preview.waitFor()

  const sheet = await preview.evaluate(element => {
    const paper = element.querySelector('.resume-page')
    return {
      background: getComputedStyle(paper).backgroundColor,
      color: getComputedStyle(paper.querySelector('.resume-doc')).color,
    }
  })
  assert.equal(sheet.background, 'rgb(255, 255, 255)')
  assert.equal(sheet.color, 'rgb(22, 22, 22)')

  const entry = preview.locator('.resume-entry:has(.resume-entry-date)').first()
  await entry.waitFor()
  assert.equal(await preview.getByRole('heading', { level: 3, name: /智能体平台/ }).count(), 1)
  assert.match(await preview.locator('.resume-chips').textContent(), /Python\s+TypeScript/)
  const aligned = await entry.evaluate(element => {
    const row = element.getBoundingClientRect()
    const title = element.querySelector('.resume-entry-title').getBoundingClientRect()
    const date = element.querySelector('.resume-entry-date').getBoundingClientRect()
    return {
      titleLeft: Math.round(title.left - row.left),
      rightGap: Math.round(row.right - date.right),
      sameLine: Math.abs(title.top - date.top) <= 2,
      text: element.querySelector('.resume-entry-date').textContent.trim(),
    }
  })
  assert.equal(aligned.text, '2025.10 - 至今')
  assert.equal(aligned.titleLeft, 0)
  assert.ok(aligned.rightGap <= 1, 'the date sits at the right content edge')
  assert.equal(aligned.sameLine, true)

  const frame = await preview.evaluate(element => {
    const paper = element.querySelector('.resume-page')
    const doc = paper.querySelector('.resume-doc')
    const paperRect = paper.getBoundingClientRect()
    const docRect = doc.getBoundingClientRect()
    return {
      docOverflow: doc.scrollWidth - doc.clientWidth,
      paperOverflow: paper.scrollWidth - paper.clientWidth,
      insideLeft: docRect.left >= paperRect.left - 1,
      insideRight: docRect.right <= paperRect.right + 1,
      verticalFit: doc.scrollHeight <= doc.clientHeight + 1,
    }
  })
  if (!frame.verticalFit) {
    assert.ok(frame.docOverflow <= 1 && frame.paperOverflow <= 1 && frame.insideLeft && frame.insideRight,
      'vertically overflowing content still stays inside the page frame')
  }
  assert.ok(frame.docOverflow <= 1, 'document content never bleeds sideways')
  assert.ok(frame.paperOverflow <= 1, 'the paper itself never scrolls sideways')
  assert.equal(frame.insideLeft && frame.insideRight, true)
  await shot(page, 'resume-semantic-dark')

  await body.fill(content + '\n' + '普通正文\n'.repeat(58))
  const status = page.getByRole('status').filter({ hasText: /^约 2 页(?:\s|$)/ })
  await status.waitFor()
  const estimated = Number(/约 (\d+) 页/.exec(await status.innerText())[1])
  const sheets = preview.locator('.resume-page')
  await sheets.nth(estimated - 1).waitFor()
  assert.equal(await sheets.count(), estimated)
  const sizes = await sheets.evaluateAll(pages => pages.map(paper => {
    const rect = paper.getBoundingClientRect()
    return rect.height / rect.width
  }))
  assert.ok(sizes.every(ratio => Math.abs(ratio - 297 / 210) < 0.01), 'every sheet is a full A4 page')

  await body.fill(content + '\n' + '普通正文\n'.repeat(58) + '\n![照片](asset:missing.png)')
  await page.getByRole('status').filter({ hasText: '页数待确认' }).waitFor()
  await sheets.nth(1).getByText('照片 · 图片无法加载', { exact: true }).waitFor()
  assert.equal(await sheets.count(), 2)
})

test('closing the full-screen resume keeps the inline A4 styles', async t => {
  const { page, body } = await editor(t, { content: '# A4 样例\n\n初始正文' })
  const preview = page.getByRole('article', { name: '简历预览' })
  const sheet = preview.locator('.resume-page').first()
  async function assertA4(paper) {
    const styles = await paper.evaluate(element => {
      const style = getComputedStyle(element)
      return {
        width: parseFloat(style.width),
        minHeight: parseFloat(style.minHeight),
        background: style.backgroundColor,
        fontSize: getComputedStyle(element.querySelector('.resume-doc')).fontSize,
      }
    })
    assert.ok(Math.abs(styles.width - 210 * 96 / 25.4) < 1, 'paper width remains 210mm')
    assert.ok(Math.abs(styles.minHeight - 297 * 96 / 25.4) < 1, 'paper minimum height remains 297mm')
    assert.equal(styles.background, 'rgb(255, 255, 255)')
    assert.equal(styles.fontSize, '14px')
  }
  await assertA4(sheet)

  await page.getByRole('button', { name: '全屏预览', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '全屏预览' })
  const fullScreenSheet = page.locator('[role="dialog"] .resume-preview .resume-page').first()
  await assertA4(fullScreenSheet)
  await dialog.getByRole('button', { name: '关闭预览', exact: true }).click()
  await fullScreenSheet.waitFor({ state: 'detached' })
  await assertA4(sheet)

  await body.fill('# A4 样例\n\n更新后的正文')
  await preview.getByText('更新后的正文', { exact: true }).waitFor()
  await assertA4(sheet)
})

test('split tables preserve the measured column widths on every sheet', async t => {
  const content = '正文段落。\n\n'.repeat(31) + '| 甲 | 乙 |\n| --- | --- |\n' +
    ('| 短 | ' + '较长的数据'.repeat(28) + ' |\n').repeat(5) +
    ('| ' + '左侧较长的数据'.repeat(65) + ' | 短 |\n').repeat(9)
  const { page } = await editor(t, { content })
  const measurement = page.locator('.resume-measure table')
  const tables = page.getByRole('article', { name: '简历预览' }).locator('table')
  await tables.nth(1).waitFor()
  const columnWidths = table => Array.from(table.querySelectorAll('thead th'), cell => parseFloat(getComputedStyle(cell).width))
  const expected = await measurement.evaluate(columnWidths)
  for (const table of await tables.all()) {
    const actual = await table.evaluate(columnWidths)
    assert.equal(actual.length, expected.length)
    assert.ok(actual.every((width, index) => Math.abs(width - expected[index]) < 1))
  }
  assert.equal(await tables.locator('tbody tr').count(), 14)
})

test('a rejected LaTeX download locates the formula in the mobile Markdown editor', async t => {
  const formula = '$x%$'
  const prefix = '# 公式验收\r\n' + '用于滚动核验的正文\r\n'.repeat(40) + '中文😀 '
  const { page, body, resume } = await editor(t, { content: prefix + formula, mobile: true, colorScheme: 'dark' })
  await page.getByRole('button', { name: '预览', exact: true }).click()
  const downloads = []
  page.on('download', download => downloads.push(download.suggestedFilename()))
  await page.getByRole('button', { name: '导出', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '导出简历' })
  await dialog.getByRole('button', { name: 'LaTeX (.tex)', exact: true }).click()
  await dialog.getByRole('button', { name: '下载 LaTeX (.tex)', exact: true }).click()
  const diagnostic = dialog.getByText('第 42 行第 6 列', { exact: true })
  await diagnostic.waitFor()
  await dialog.getByText('x%', { exact: true }).waitFor()
  await dialog.getByText(/未转义的 %/).waitFor()
  assert.equal(await dialog.getByRole('button', { name: '下载 HTML' }).isEnabled(), true)
  assert.equal(await dialog.getByRole('button', { name: '打印 / 另存为 PDF' }).isEnabled(), true)
  await dialog.getByRole('button', { name: '下载 HTML' }).click()
  await dialog.getByRole('alert').filter({ hasText: /公式无法渲染/ }).waitFor()

  const markdown = page.waitForEvent('download')
  await dialog.getByRole('button', { name: '下载 Markdown' }).click()
  await markdown
  assert.deepEqual(downloads, [resume.title + '.md'])

  await dialog.getByRole('button', { name: '定位到公式' }).click()
  await dialog.waitFor({ state: 'hidden' })
  await page.waitForFunction(() => document.activeElement?.id === 'resume-markdown')
  const start = prefix.replaceAll('\r\n', '\n').length
  assert.deepEqual(await body.evaluate(input => [input.selectionStart, input.selectionEnd,
    input.value.slice(input.selectionStart, input.selectionEnd)]), [start, start + formula.length, formula])
  assert.equal(await body.evaluate(input => {
    const { top } = input.getBoundingClientRect()
    const { paddingTop, lineHeight } = getComputedStyle(input)
    const lineTop = top + parseFloat(paddingTop) + 41 * parseFloat(lineHeight) - input.scrollTop
    return lineTop >= 0 && lineTop + parseFloat(lineHeight) <= window.innerHeight
  }), true)
})

const katexChunk = /\/katex(?:-[^/?]+)?\.m?js(?:\?|$)/

test('finishing a stash clears diagnostics and cancels HTML for the replaced draft', async t => {
  const releaseStash = Promise.withResolvers()
  const releaseKatex = Promise.withResolvers()
  t.after(() => { releaseStash.resolve(); releaseKatex.resolve() })
  const { page, body, resume, resource } = await editor(t)
  await page.route('**' + resource + '/version/stash', async route => {
    await releaseStash.promise
    await route.continue()
  })
  await page.route(katexChunk, async route => {
    await releaseKatex.promise
    await route.continue()
  })

  const requested = page.waitForRequest(katexChunk)
  await body.fill('# 储藏草稿\n\n中文 $x%$')
  await requested
  await page.getByRole('button', { name: '更多操作', exact: true }).click()
  await page.getByRole('menuitem', { name: '暂存草稿', exact: true }).click()
  await page.getByRole('button', { name: '导出', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '导出简历' })
  const locate = dialog.getByRole('button', { name: '定位到公式' })
  const html = dialog.getByRole('button', { name: '下载 HTML' })
  await dialog.getByRole('button', { name: 'LaTeX (.tex)', exact: true }).click()
  await dialog.getByRole('button', { name: '下载 LaTeX (.tex)', exact: true }).click()
  await locate.waitFor()
  await html.click()
  assert.equal(await html.isDisabled(), true)

  releaseStash.resolve()
  await page.getByText('草稿已暂存，可在版本历史中取回。', { exact: true }).waitFor()
  assert.equal(await dialog.isVisible(), true)
  assert.equal(await locate.count(), 0)
  assert.equal(await html.isEnabled(), true)

  releaseKatex.resolve()
  const downloaded = page.waitForEvent('download')
  await html.click()
  const exported = await readFile(await (await downloaded).path(), 'utf8')
  assert.ok(exported.includes(`<h1 class="resume-name">${resume.content.slice(2)}</h1>`))
  assert.ok(!exported.includes('$x%$'))
})

test('local HTML and print wait for MathML and closing the dialog cancels the pending download', async t => {
  const release = Promise.withResolvers()
  t.after(() => release.resolve())
  const { page, body, resume } = await editor(t)
  const requests = []
  page.on('request', request => { if (katexChunk.test(request.url())) requests.push(request.url()) })
  const openExport = page.getByRole('button', { name: '导出', exact: true })
  const dialog = page.getByRole('dialog', { name: '导出简历' })
  const html = dialog.getByRole('button', { name: '下载 HTML' })
  const print = dialog.getByRole('button', { name: '打印 / 另存为 PDF' })
  await openExport.click()
  const plainDownload = page.waitForEvent('download')
  await html.click()
  assert.equal((await plainDownload).suggestedFilename(), resume.title + '.html')
  assert.equal(await page.evaluate(() => performance.getEntriesByType('resource')
    .some(entry => /\/katex(?:[-.]|\/)/.test(entry.name))), false)
  assert.deepEqual(requests, [])
  await dialog.getByRole('button', { name: '关闭', exact: true }).click()

  await page.route(katexChunk, async route => {
    await release.promise
    await route.continue()
  })
  const requested = page.waitForRequest(katexChunk)
  await body.fill('速度 $a_1$\n\n$$E=mc^2$$\n\n![证书](asset:certificate.png)')
  await requested
  const downloads = []
  page.on('download', download => downloads.push(download.suggestedFilename()))
  await openExport.click()
  await html.click()
  assert.equal(await html.isDisabled(), true)
  assert.equal(await print.isDisabled(), true)
  await dialog.getByRole('button', { name: '关闭', exact: true }).click()
  await openExport.click()
  assert.equal(await html.isEnabled(), true)
  release.resolve()

  const preview = page.getByRole('article', { name: '简历预览', includeHidden: true })
  await preview.locator('math').nth(1).waitFor({ state: 'attached' })
  const htmlDownload = page.waitForEvent('download')
  await html.click()
  const exportedHtml = await readFile(await (await htmlDownload).path(), 'utf8')
  assert.equal((exportedHtml.match(/<math(?:\s|>)/g) ?? []).length, 2)
  assert.deepEqual(downloads, [resume.title + '.html'])

  await page.evaluate(() => {
    document.addEventListener('load', event => {
      const frame = event.target
      if (!(frame instanceof HTMLIFrameElement) || frame.title !== '简历打印视图') return
      frame.contentWindow.print = () => {
        window.printedResume = frame.contentDocument.querySelectorAll('math').length
        frame.contentWindow.dispatchEvent(new Event('afterprint'))
      }
    }, true)
  })
  await print.click()
  await page.waitForFunction(() => window.printedResume === 2)
  assert.equal(await page.locator('iframe[title="简历打印视图"]').count(), 0)

  const texDownload = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'LaTeX (.tex)', exact: true }).click()
  await dialog.getByRole('button', { name: '下载 LaTeX (.tex)', exact: true }).click()
  await dialog.getByRole('status').getByText(/本地导出未包含图片.*certificate\.png/).waitFor()
  const tex = await texDownload
  assert.equal(tex.suggestedFilename(), resume.title + '.tex')
  assert.ok((await readFile(await tex.path(), 'utf8')).includes(String.raw`\resumebody{速度 \(a_1\)}`))
})

test('a failed math chunk allows an explicit HTML download with formula source', async t => {
  const { page, body, resume } = await editor(t)
  await page.route(katexChunk, route => route.abort())
  await body.fill('速度 $a_1$')
  await page.getByRole('button', { name: '导出', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '导出简历' })
  const downloads = []
  page.on('download', download => downloads.push(download.suggestedFilename()))
  await dialog.getByRole('button', { name: '下载 HTML' }).click()
  await dialog.getByRole('alert').filter({ hasText: /公式渲染器加载失败.*重试/ }).waitFor()
  const downloaded = page.waitForEvent('download')
  await dialog.getByRole('button', { name: '保留公式源码并继续' }).click()
  const html = await readFile(await (await downloaded).path(), 'utf8')
  assert.ok(html.includes('<p>速度 $a_1$</p>'))
  assert.ok(!html.includes('<math'))
  assert.deepEqual(downloads, [resume.title + '.html'])
})

for (const mobile of [false, true]) {
  test('Word export lazy-loads, cancels and retries locally on ' + (mobile ? 'mobile' : 'desktop'), {
    skip: process.env.VITE_RESUME_DOCX_EXPORT !== 'true' && 'Enable Word export on the isolated QA frontend',
  }, async t => {
    const { page, resume } = await editor(t, {
      content: '# 陈小明\n\n- 负责项目',
      mobile,
      colorScheme: mobile ? 'dark' : 'light',
    })
    const chunk = /\/resume-docx-worker(?:-[^/?]+)?\.(?:ts|js)(?:\?|$)/
    const release = Promise.withResolvers()
    t.after(() => release.resolve())
    const requests = []
    page.on('request', request => requests.push(request.url()))
    const downloads = []
    page.on('download', download => downloads.push(download.suggestedFilename()))
    const origin = new URL(baseURL).origin
    await page.getByRole('button', { name: '导出', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: '导出简历' })
    await dialog.getByRole('button', { name: '格式说明', exact: true }).click()
    await dialog.getByText(/表格逐行转为文字.*图片保留文字占位.*公式保留源码/).waitFor()
    assert.equal(await page.evaluate(pattern => performance.getEntriesByType('resource')
      .some(entry => new RegExp(pattern).test(entry.name)), String.raw`/(?:resume-docx(?:-worker)?|docx)[-.]`), false)

    await page.route(chunk, async route => {
      await release.promise
      await route.continue()
    })
    const word = dialog.getByRole('button', { name: '导出 Word (.docx)', exact: true })
    const firstRequest = page.waitForRequest(chunk)
    await word.press('Enter')
    await firstRequest
    await dialog.getByRole('button', { name: '取消 Word 导出' }).click()
    assert.equal(await word.isEnabled(), true)
    assert.equal(await word.evaluate(button => button === document.activeElement), true)
    release.resolve()

    // Simulate a browser download handoff failure after generation.
    await page.evaluate(() => {
      const create = URL.createObjectURL
      URL.createObjectURL = blob => {
        if (blob.type.endsWith('wordprocessingml.document')) {
          URL.createObjectURL = create
          throw new Error('Simulated download failure')
        }
        return create(blob)
      }
    })
    await word.click()
    await dialog.getByRole('alert').getByText(/Word 导出失败/).waitFor()
    assert.deepEqual(downloads, [])
    const downloaded = page.waitForEvent('download')
    await word.click()
    const file = await downloaded
    assert.equal(file.suggestedFilename(), resume.title + '.docx')
    const bytes = await readFile(await file.path())
    assert.equal(bytes.subarray(0, 4).toString('hex'), '504b0304')
    assert.deepEqual(downloads, [resume.title + '.docx'])
    assert.ok(requests.some(url => chunk.test(url)))
    assert.deepEqual(requests.filter(url => {
      const resource = new URL(url)
      return resource.origin !== origin || resource.pathname.startsWith('/api/')
    }), [])
    await shot(page, mobile ? 'resume-word-mobile' : 'resume-word-desktop')
  })
}

test('desktop editing keeps separate form and Markdown positions with visible formatting tools', async t => {
  const content = '# 简历\n\n## 工作经历\n' + '- 2023 年 07 月 - 至今｜某某公司｜前端开发工程师\n'.repeat(8)
    + '\n## 项目经历\n' + '正文段落\n'.repeat(100)
  const { page, body } = await editor(t, { content, startInForm: true })
  const pane = page.getByRole('region', { name: '编辑区', exact: true })
  const position = () => pane.evaluate(el => el.scrollTop)
  const markdown = page.getByRole('button', { name: '高级 Markdown' })
  const form = page.getByRole('button', { name: '表单', exact: true })
  const bold = page.getByRole('button', { name: '加粗', exact: true })
  const toolsVisible = () => bold.evaluate(el => {
    const rect = el.getBoundingClientRect()
    return el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))
  })
  await pane.evaluate(el => { el.scrollTop = el.scrollHeight })
  const bottom = await position()
  assert.ok(bottom > 0)
  await markdown.click()
  assert.equal(await position(), 0)
  assert.ok(await toolsVisible())
  await body.fill(content + '未保存')
  await pane.evaluate(el => { el.scrollTop = 600 })
  assert.ok(await toolsVisible())
  await form.click()
  assert.equal(await position(), bottom)
  await pane.evaluate(el => { el.scrollTop = 0 })
  await markdown.click()
  assert.equal(await position(), 600)
  assert.ok(await toolsVisible())
  assert.equal(await body.inputValue(), content + '未保存')
})

for (const activation of ['desktop pointer', 'desktop keyboard', 'mobile viewport']) {
  test('native undo removes only toolbar bold with ' + activation, async t => {
    const mobile = activation === 'mobile viewport'
    const { page, body } = await editor(t, { content: '', mobile })
    await body.focus()
    await page.keyboard.insertText('Codex input')
    await body.press('Control+a')
    const bold = page.getByRole('button', { name: '加粗', exact: true })
    if (activation === 'desktop keyboard') {
      await bold.focus()
      await bold.press('Enter')
    } else if (mobile) await bold.tap()
    else await bold.click()
    assert.equal(await body.inputValue(), '**Codex input**')
    assert.deepEqual(await body.evaluate(input => [
      document.activeElement === input, input.selectionStart, input.selectionEnd,
    ]), [true, 2, 13])
    await page.keyboard.press('Control+z')
    assert.equal(await body.inputValue(), 'Codex input')
    if (activation !== 'desktop keyboard') await shot(page, mobile ? 'undo-mobile' : 'undo-desktop')
  })
}

test('the mobile action bar keeps save reachable after scrolling to the end of a long draft', async t => {
  const { page, body } = await editor(t, { mobile: true })
  await body.fill('# 长文\n\n' + '正文段落\n\n'.repeat(200))
  await body.evaluate(input => {
    window.scrollTo(0, document.documentElement.scrollHeight)
    input.scrollTop = input.scrollHeight
  })
  const save = page.getByRole('button', { name: '保存', exact: true })
  await save.waitFor()
  const box = await save.boundingBox()
  assert.ok(box, 'save button is rendered')
  assert.ok(box.y >= 0 && box.y + box.height <= 844, 'save stays inside the mobile viewport')
  assert.equal(await save.isEnabled(), true)
  await save.focus()
  assert.equal(await page.evaluate(() => document.activeElement?.textContent?.trim()), '保存')
})

test('inserting an image from mobile preview returns to the editor and preserves native undo', async t => {
  const { page, body, resume } = await editor(t, { mobile: true })
  await body.press('End')
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await page.getByRole('button', { name: '更多操作', exact: true }).click()
  await page.getByRole('menuitem', { name: '图片素材', exact: true }).click()
  const assets = page.getByRole('dialog', { name: '图片素材管理' })
  const name = 'undo-' + randomUUID().slice(0, 8) + '.png'
  await assets.getByLabel('拖放或选择图片').setInputFiles({
    name,
    mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1XcAAAAASUVORK5CYII=', 'base64'),
  })
  await assets.getByRole('button', { name: '插入光标' }).click()
  await page.waitForFunction(() => document.activeElement?.id === 'resume-markdown')
  assert.ok((await body.inputValue()).includes(name + ')'))
  await page.keyboard.press('Control+z')
  assert.equal(await body.inputValue(), resume.content)
})

test('a popped stash can be committed after refresh while HEAD still points to V1', async t => {
  const { page, body, path, resume, resource, api } = await editor(t)
  const recovered = '# 从储藏恢复的 V2'
  await api('POST', resource + '/version/stash', { content: recovered })
  await page.getByRole('link', { name: '版本历史' }).click()
  await page.getByRole('button', { name: '高级版本操作' }).click()
  await page.getByRole('button', { name: '取回最近暂存', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: '取回最近暂存' }).click()
  await page.waitForURL(path + '/edit')
  await page.getByRole('button', { name: '高级 Markdown' }).click()
  await body.waitFor()
  assert.equal(await body.inputValue(), recovered)

  await page.route('**' + resource + '/version/recent?**', route =>
    route.fulfill({ status: 503, json: { code: 503 } }), { times: 1 })
  await page.reload()
  await page.getByRole('button', { name: '高级 Markdown' }).click()
  await body.waitFor()
  assert.equal(await body.inputValue(), recovered)
  const save = page.getByRole('button', { name: '保存', exact: true })
  assert.equal(await save.isDisabled(), true)
  await page.getByRole('button', { name: '重新读取', exact: true }).click({ timeout: 2500 })
  assert.equal(await body.inputValue(), recovered)
  const workspace = await api('GET', resource)
  assert.equal(workspace.content, recovered)
  assert.equal(workspace.headCommit, resume.headCommit)
  assert.equal(workspace.stashStack.length, 0)
  await page.getByText('已恢复到编辑区，尚未保存').waitFor()
  await page.getByText('当前版本 ' + resume.headCommit.slice(0, 8)).waitFor()
  assert.equal(await save.isEnabled(), true)
  assert.equal(await page.getByRole('textbox', { name: '修改说明（可选）' }).inputValue(), '')
  await shot(page, 'stash-recovered-after-refresh')

  await save.click()
  await page.getByText('简历已保存。', { exact: true }).waitFor()
  await page.reload()
  await page.getByRole('link', { name: '版本历史' }).click()
  await page.getByText('更新简历', { exact: true }).waitFor()
  const [latest, initial] = await api('GET', resource + '/version/history')
  assert.equal(latest.content, recovered)
  assert.equal(initial.id, resume.headCommit)
  assert.deepEqual(latest.parentCommits, [initial.id])
  await shot(page, 'stash-committed-history')
})

test('the stash stack offers to add the current workspace text even when it contains an older stash', async t => {
  const { page, resume, resource, api } = await editor(t)
  await api('POST', resource + '/version/stash', { content: '# 旧储藏正文' })
  await page.getByRole('link', { name: '版本历史' }).click()
  await page.getByRole('button', { name: '高级版本操作' }).click()
  await page.getByText('已暂存 1 项').waitFor()
  await page.getByRole('button', { name: '暂存当前正文', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '暂存草稿' })
  await dialog.getByText(/当前编辑区正文/).waitFor()
  assert.equal(await dialog.getByRole('textbox', { name: '要暂存的正文' }).inputValue(), resume.content)
  await shot(page, 'stash-create-workspace')
  await dialog.getByRole('button', { name: '暂存草稿' }).click()
  await page.getByText('已暂存 2 项').waitFor()
  const workspace = await api('GET', resource)
  assert.equal(workspace.headCommit, resume.headCommit)
  assert.deepEqual(workspace.stashStack.map(entry => entry.content), [resume.content, '# 旧储藏正文'])
})

for (const applied of [false, true]) {
  test('an unconfirmed 500 opens a read-only version check when the commit was ' +
    (applied ? 'applied' : 'not applied'), async t => {
    const { page, body, path, resume, resource, api } = await editor(t)
    const draft = '# 等待核对的草稿'
    const remark = '核对专用提交备注'
    const note = page.getByRole('textbox', { name: '修改说明（可选）' })
    await body.fill(draft)
    await note.fill(remark)
    await page.route('**' + resource + '/version/commit', async route => {
      if (applied) {
        const response = await route.fetch()
        assert.equal(response.ok(), true)
      }
      await route.fulfill({ status: 500, json: { code: 500 } })
    }, { times: 1 })

    const nativeDialogs = []
    page.on('dialog', async dialog => {
      nativeDialogs.push(dialog.type())
      await dialog.dismiss()
    })
    await page.getByRole('button', { name: '保存', exact: true }).click()
    const alert = page.getByRole('alert').filter({ hasText: /结果未确认/ })
    await alert.waitFor()
    const requests = []
    const onRequest = request => {
      const url = new URL(request.url())
      if (url.pathname.startsWith(resource)) requests.push([request.method(), url.pathname])
    }
    page.on('request', onRequest)
    const check = alert.getByRole('button', { name: '核对最新版本' })
    await check.click()
    const dialog = page.getByRole('dialog', { name: '核对最新版本' })
    const [latest] = await api('GET', resource + '/version/history')
    await dialog.getByText('当前版本 ' + latest.id.slice(0, 8)).waitFor()
    await dialog.getByText(latest.message, { exact: true }).waitFor()
    await dialog.getByText(applied ? draft : resume.content, { exact: true }).waitFor()
    assert.equal(requests.length > 0 && requests.every(([method]) => method === 'GET'), true)
    assert.equal(new URL(page.url()).pathname, path + '/edit')
    await shot(page, applied ? 'check-commit-applied' : 'check-commit-unconfirmed')
    await dialog.getByRole('button', { name: '返回编辑' }).click()
    await dialog.waitFor({ state: 'hidden' })
    page.off('request', onRequest)
    assert.equal(await body.inputValue(), draft)
    assert.equal(await note.inputValue(), remark)
    assert.deepEqual(nativeDialogs, [])
    if (!applied) {
      await page.getByRole('button', { name: '保存', exact: true }).click()
      await page.getByText('简历已保存。', { exact: true }).waitFor()
    }
    const history = await api('GET', resource + '/version/history')
    assert.equal(history.length, 2)
    assert.equal(history[0].message, remark)
    assert.equal(history[0].content, draft)
  })
}

test('continuing editing retains the caret and scroll, and only discarding leaves the draft', async t => {
  const { page, body, path, resume } = await editor(t)
  await page.getByRole('link', { name: '版本历史' }).click()
  await page.getByRole('link', { name: '返回编辑器' }).click()
  await page.getByRole('button', { name: '高级 Markdown' }).click()
  await body.waitFor()
  const draft = '# 仅在当前编辑页保留的草稿\n' + '用于滚动核验的合成正文\n'.repeat(100)
  await body.fill(draft)
  await body.evaluate(input => input.setSelectionRange(530, 538, 'backward'))
  const editorPane = page.getByRole('region', { name: '编辑区', exact: true })
  await editorPane.evaluate(pane => pane.scrollTo(0, 540))
  const editorPosition = () => body.evaluate(input => ({
    focused: document.activeElement === input,
    scroll: input.closest('[role="region"]').scrollTop,
    textareaScroll: input.scrollTop,
    selection: [input.selectionStart, input.selectionEnd, input.selectionDirection],
  }))
  const position = await editorPosition()
  assert.equal(position.focused, true)
  assert.ok(position.scroll > 0)

  const nativeDialogs = []
  page.on('dialog', async dialog => {
    nativeDialogs.push(dialog.type())
    await dialog.dismiss()
  })
  await page.evaluate(() => history.back())
  const dialog = page.getByRole('dialog', { name: '丢弃未保存的更改？' })
  await dialog.waitFor()
  await shot(page, 'leave-draft-confirmation')
  await dialog.getByRole('button', { name: '继续编辑' }).click()
  await page.waitForURL(path + '/edit')
  await page.waitForFunction(() => document.activeElement?.id === 'resume-markdown')
  assert.equal(await body.inputValue(), draft)
  assert.deepEqual(await editorPosition(), position)

  // Reload takes the real beforeunload path, unlike a synthetic Event.
  const reloadConfirmation = page.waitForEvent('dialog')
  await page.evaluate(() => location.reload())
  assert.equal((await reloadConfirmation).type(), 'beforeunload')
  assert.deepEqual(nativeDialogs, ['beforeunload'])
  assert.equal(await body.inputValue(), draft)
  await page.getByText(/已自动暂存/).waitFor()
  const hasDraft = storage => page.evaluate(key =>
    Object.values(window[key]).some(value => value.includes('仅在当前编辑页保留的草稿')), storage)
  assert.equal(await hasDraft('localStorage'), false)
  assert.equal(await hasDraft('sessionStorage'), true)

  await page.getByRole('link', { name: '版本历史' }).click()
  await dialog.getByRole('button', { name: '丢弃更改' }).click()
  await page.waitForURL(path + '/versions')
  assert.equal(await hasDraft('sessionStorage'), false)
  await page.getByRole('link', { name: '返回编辑器' }).click()
  await page.getByRole('button', { name: '高级 Markdown' }).click()
  await body.waitFor()
  assert.equal(await body.inputValue(), resume.content)
  await page.getByText('编辑区正文对应当前版本').waitFor()
  await shot(page, 'leave-draft-reopened')
})

test('the leave dialog can stash the draft in place and keep its unsaved note', async t => {
  const { page, body, path, resume, resource, api } = await editor(t)
  const draft = '# 从离开确认中储藏的正文'
  const remark = '备注仍在编辑页'
  const note = page.getByRole('textbox', { name: '修改说明（可选）' })
  await body.fill(draft)
  await note.fill(remark)
  await page.getByRole('link', { name: '版本历史' }).click()
  const dialog = page.getByRole('dialog', { name: '丢弃未保存的更改？' })
  await dialog.getByRole('button', { name: '暂存正文' }).click()
  await page.getByText('草稿已暂存，可在版本历史中取回。').waitFor()
  assert.equal(new URL(page.url()).pathname, path + '/edit')
  assert.equal(await note.inputValue(), remark)
  assert.equal(await body.inputValue(), resume.content)
  const workspace = await api('GET', resource)
  assert.equal(workspace.stashStack[0].content, draft)
  assert.equal(workspace.headCommit, resume.headCommit)
})

test('row and manual comparisons agree and reveal the first change without trailing page overflow', async t => {
  const { page, resource } = await editor(t)
  const prefix = '共同内容\n'.repeat(120)
  await page.route('**' + resource + '/version/history', route => route.fulfill({
    json: { code: 200, data: [
      { id: 'new', branch: 'work', content: prefix + '新稿', commitTime: '2026-11-29T22:17:00Z' },
      { id: 'old', branch: 'main', content: prefix + '旧稿', commitTime: '2026-11-29T16:17:00Z' },
    ] },
  }))
  await page.getByRole('link', { name: '版本历史' }).click()
  const rows = page.getByRole('region', { name: '版本记录' })
  const compare = rows.getByRole('button', { name: '选作对比', exact: true })
  const form = page.getByRole('form', { name: '比较版本' })
  const earlier = form.getByRole('combobox', { name: /版本 A/ })
  const later = form.getByRole('combobox', { name: /版本 B/ })
  for (const order of ['new first', 'old first', 'manual']) {
    await earlier.selectOption('')
    await later.selectOption('')
    if (order === 'manual') {
      await earlier.selectOption('new')
      await later.selectOption('old')
    } else {
      await compare.nth(order === 'new first' ? 0 : 1).click()
      await compare.nth(order === 'new first' ? 1 : 0).click()
    }
    assert.equal(await earlier.inputValue(), 'old')
    assert.equal(await later.inputValue(), 'new')
    const items = rows.getByRole('listitem')
    assert.match(await items.first().innerText(), /版本 B/)
    assert.match(await items.last().innerText(), /版本 A/)
    await form.getByRole('button', { name: '比较', exact: true }).click()
    const diff = form.getByRole('list', { name: '逐行正文差异' })
    await diff.waitFor()
    assert.match(await form.getByRole('heading', { name: /正文逐行对比/ }).innerText(), /版本 A.*old.*→.*版本 B.*new/s)
    assert.match(await diff.innerText(), /旧稿[\s\S]*新稿/)
    assert.match(await diff.getByText('新稿', { exact: true }).locator('..').textContent(), /新增/)
    assert.ok(await diff.evaluate(el => el.scrollTop > 0 && el.clientWidth > 600))
    assert.ok(await page.evaluate(() => document.documentElement.scrollHeight < 1800))
  }
})

test('desktop split follows available space and respects an explicit single pane', async t => {
  const { page, body } = await editor(t)
  const split = page.getByRole('button', { name: '并排', exact: true })
  const preview = page.getByRole('heading', { name: '实时预览' })
  const sidebar = page.getByTitle('切换侧栏（⌘B / Ctrl+B）')
  const workspace = page.getByRole('group', { name: '简历工作区' })
  await page.setViewportSize({ width: 1280, height: 800 })
  await split.waitFor()
  await page.setViewportSize({ width: 1279, height: 800 })
  await sidebar.click()
  await split.waitFor()
  assert.ok((await body.boundingBox()).x < (await preview.boundingBox()).x)
  await page.getByRole('button', { name: '单栏', exact: true }).click()
  await workspace.getByRole('button', { name: '编辑' }).click()
  await page.setViewportSize({ width: 900, height: 800 })
  await split.waitFor({ state: 'hidden' })
  await page.setViewportSize({ width: 1440, height: 900 })
  await split.waitFor()
  assert.equal(await preview.isVisible(), false)
  await split.click()
  await preview.waitFor()
  assert.ok(await body.isVisible())
})

test('tablet editing uses one pane and phone reading keeps A4 at actual size with local panning', async t => {
  const { page } = await editor(t, { mobile: true })
  for (const width of [768, 820, 390]) {
    await page.setViewportSize({ width, height: 844 })
    const workspace = page.getByRole('group', { name: '简历工作区' })
    await workspace.getByRole('button', { name: '预览' }).click()
    assert.equal(await page.getByRole('textbox', { name: '简历正文' }).count(), 0)
  }
  await page.getByRole('button', { name: '全屏预览', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '全屏预览' })
  const viewport = dialog.getByRole('region', { name: '简历页面' })
  const sheet = viewport.locator('.resume-preview .resume-page').first()
  const width = () => sheet.evaluate(el => el.getBoundingClientRect().width)
  assert.ok(Math.abs(await width() - 794) < 2)
  await dialog.getByRole('button', { name: '放大 125%' }).click()
  assert.ok(await width() > 980)
  assert.ok(await viewport.evaluate(el => { el.scrollLeft = 200; return el.scrollLeft === 200 }))
  await dialog.getByRole('button', { name: '适宽' }).click()
  assert.ok(await width() <= 390)
  assert.ok(await viewport.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
})

test('mobile history opened from the list returns to the list with an explicit edit link', async t => {
  const { page, path, resume } = await editor(t, { mobile: true })
  await page.getByRole('link', { name: '我的简历' }).click()
  const row = page.getByRole('listitem').filter({ hasText: resume.title })
  await row.getByRole('link', { name: '版本历史' }).click()
  await page.getByRole('link', { name: '返回列表' }).click()
  await row.getByRole('link', { name: '编辑', exact: true }).click()
  await page.waitForURL(path + '/edit')
})
