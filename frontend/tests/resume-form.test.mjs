import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseResumeForm, renderResumeForm, resumeFormValues } from '../src/lib/resume-form.ts'

const source = [
  '# 张三',
  '',
  '## 个人信息',
  '- 姓名：张三',
  '- 电话：138-0000-0000',
  '- 邮箱：zhangsan@example.com',
  '- 城市：北京',
  '- 求职意向：前端开发工程师',
  '',
  '## 教育经历',
  '- 2019 年 09 月 - 2023 年 06 月｜某某大学｜计算机科学与技术｜本科',
  '- 主修数据结构、操作系统等课程。',
  '',
  '## 工作经历',
  '- 2023 年 07 月 - 至今｜某某公司｜前端开发工程师',
  '- 负责核心页面开发。',
  '',
  '## 项目经历',
  '- 表格与公式保持原文：| 指标 | 值 |',
].join('\n')

test('form parses the supported three sections without touching the rest', () => {
  const doc = parseResumeForm(source)
  assert.deepEqual(doc.values.basics, {
    name: '张三',
    phone: '138-0000-0000',
    email: 'zhangsan@example.com',
    city: '北京',
    objective: '前端开发工程师',
  })
  assert.deepEqual(doc.values.education, [{
    period: '2019 年 09 月 - 2023 年 06 月',
    school: '某某大学',
    major: '计算机科学与技术',
    degree: '本科',
    details: '主修数据结构、操作系统等课程。',
  }])
  assert.deepEqual(doc.values.work, [{
    period: '2023 年 07 月 - 至今',
    company: '某某公司',
    role: '前端开发工程师',
    details: '负责核心页面开发。',
  }])
  assert.deepEqual(doc.duplicateSections, [])
})

test('rendering unchanged form values returns the source byte for byte', () => {
  const doc = parseResumeForm(source)
  assert.equal(renderResumeForm(doc, resumeFormValues(doc)), source)
})

test('an untouched CRLF document keeps its line endings', () => {
  const crlf = source.replaceAll('\n', '\r\n')
  const doc = parseResumeForm(crlf)
  assert.equal(renderResumeForm(doc, resumeFormValues(doc)), crlf)
})

test('editing basics rewrites only the basic section and keeps other sections verbatim', () => {
  const doc = parseResumeForm(source)
  const values = resumeFormValues(doc)
  values.basics.name = '李四'
  values.basics.objective = ''

  const rendered = renderResumeForm(doc, values)
  assert.match(rendered, /^## 个人信息\n- 姓名：李四\n- 电话：138-0000-0000\n- 邮箱：zhangsan@example.com\n- 城市：北京\n\n/m)
  assert.ok(!rendered.includes('求职意向'))
  assert.ok(rendered.includes('## 教育经历\n- 2019 年 09 月 - 2023 年 06 月｜某某大学｜计算机科学与技术｜本科\n- 主修数据结构、操作系统等课程。'))
  assert.ok(rendered.includes('## 项目经历\n- 表格与公式保持原文：| 指标 | 值 |'))
  assert.match(rendered, /^# 张三\n\n## 个人信息/)
})

test('duplicate supported headings stay verbatim and are reported instead of rewritten', () => {
  const duplicated = [
    '# 张三',
    '',
    '## 工作经历',
    '- 2023 年 07 月 - 至今｜甲公司｜前端开发',
    '',
    '## 工作经历',
    '- 2021 年 01 月 - 2023 年 06 月｜乙公司｜测试',
  ].join('\n')
  const doc = parseResumeForm(duplicated)
  assert.deepEqual(doc.duplicateSections, ['work'])
  assert.deepEqual(doc.values.work, [])

  const values = resumeFormValues(doc)
  values.basics.name = '张三'
  const rendered = renderResumeForm(doc, values)
  assert.ok(rendered.includes('## 工作经历\n- 2023 年 07 月 - 至今｜甲公司｜前端开发\n\n## 工作经历\n- 2021 年 01 月 - 2023 年 06 月｜乙公司｜测试'))
  assert.ok(rendered.includes('\n\n## 个人信息\n- 姓名：张三'))

  values.work.push({ period: '2020 年', company: '丙公司', role: '开发', details: '' })
  assert.ok(!renderResumeForm(doc, values).includes('丙公司'))
})

test('headings inside fenced code never become form sections', () => {
  const fenced = [
    '# 标题',
    '',
    '## 个人信息',
    '- 姓名：张三',
    '',
    '```md',
    '## 工作经历',
    '- 不该被解析',
    '```',
  ].join('\n')
  const doc = parseResumeForm(fenced)
  assert.deepEqual(doc.values.work, [])
  assert.deepEqual(doc.duplicateSections, [])

  const values = resumeFormValues(doc)
  values.basics.city = '上海'
  const rendered = renderResumeForm(doc, values)
  assert.ok(rendered.endsWith('```md\n## 工作经历\n- 不该被解析\n```'))
})

test('unknown lines inside a supported section survive a form edit', () => {
  const withExtra = [
    '## 教育经历',
    '- 2019 年 09 月 - 2023 年 06 月｜某某大学｜计算机｜本科',
    '> 交换生经历，原文保留',
    '- 主修课程',
  ].join('\n')
  const doc = parseResumeForm(withExtra)
  const values = resumeFormValues(doc)
  values.education[0].degree = '硕士'
  const rendered = renderResumeForm(doc, values)
  assert.ok(rendered.includes('- 2019 年 09 月 - 2023 年 06 月｜某某大学｜计算机｜硕士'))
  assert.ok(rendered.includes('- 主修课程'))
  assert.ok(rendered.includes('> 交换生经历，原文保留'))
})

test('missing sections are generated in canonical order when values are filled', () => {
  const doc = parseResumeForm('# 李四\n')
  const values = resumeFormValues(doc)
  values.basics.name = '李四'
  values.basics.phone = '139-0000-0000'
  values.work.push({ period: '2024 年 01 月 - 至今', company: '某某公司', role: '开发', details: '' })

  assert.equal(renderResumeForm(doc, values), [
    '# 李四',
    '',
    '## 个人信息',
    '- 姓名：李四',
    '- 电话：139-0000-0000',
    '',
    '## 工作经历',
    '- 2024 年 01 月 - 至今｜某某公司｜开发',
  ].join('\n'))
})

test('an empty form and empty additions do not create sections', () => {
  const doc = parseResumeForm('# 标题\n')
  assert.equal(renderResumeForm(doc, resumeFormValues(doc)), '# 标题\n')
  const values = resumeFormValues(doc)
  values.work.push({ period: '', company: '', role: '', details: '' })
  assert.equal(renderResumeForm(doc, values), '# 标题\n')
})

const profile = `# 合成姓名

// 软件工程师

城市: 合成城 / 24岁
电话: 13900000000
邮箱: [candidate@example.invalid](mailto:candidate@example.invalid)
微信: synthetic_wechat`

const internship = `## 实习经历

### 合成公司｜开发实习生（甲 · 乙）

// 2024.01 - 2024.06

- **职责**：保留 [链接](https://example.invalid/work)。`

const education = `## 教育背景与竞赛

### 合成大学｜计算机科学｜本科（GPA 3.5/4.0）｜前 10%

// 2020.09 - 2024.06

- 合成竞赛：一等奖。`

const liveSource = [profile, internship, education, '## 专业技能\n\n| 方向 | 内容 |'].join('\n\n')

test('the reported resume fixture opens with all three form sections and a clean Markdown draft', () => {
  const fixture = readFileSync(new URL('./fixtures/resumes/fullstack.md', import.meta.url), 'utf8')
  const doc = parseResumeForm(fixture)
  const values = resumeFormValues(doc)
  assert.ok(Object.values(values.basics).every(Boolean))
  assert.equal(values.education.length, 1)
  assert.equal(values.work.length, 1)
  assert.equal(renderResumeForm(doc, values), fixture)

  values.basics.name = '合成新姓名'
  const edited = renderResumeForm(doc, values)
  const expected = fixture.split('\n')
  expected[0] = '# 合成新姓名'
  assert.equal(edited, expected.join('\n'))
  assert.equal(parseResumeForm(edited).values.basics.name, '合成新姓名')
  assert.equal(parseResumeForm(edited).values.work.length, 1)
})

test('form edits replace only their source fields and advanced Markdown edits reappear in the form', () => {
  const source = liveSource.replaceAll('\n', '\r\n')
  const doc = parseResumeForm(source)
  const values = resumeFormValues(doc)
  assert.deepEqual(values.basics, {
    name: '合成姓名', objective: '软件工程师', city: '合成城', phone: '13900000000', email: 'candidate@example.invalid',
  })
  assert.deepEqual(values.education, [{ school: '合成大学', major: '计算机科学', degree: '本科',
    period: '2020.09 - 2024.06', details: '合成竞赛：一等奖。' }])
  assert.deepEqual(values.work, [{ company: '合成公司', role: '开发实习生',
    period: '2024.01 - 2024.06', details: '**职责**：保留 [链接](https://example.invalid/work)。' }])

  values.basics.city = '新城市'
  values.basics.email = 'new@example.invalid'
  values.work[0].company = '新公司'
  values.education[0].degree = '硕士'
  const rendered = renderResumeForm(doc, values)
  assert.equal(rendered, source.replace('合成城', '新城市').replaceAll('candidate@', 'new@')
    .replace('合成公司', '新公司').replace('本科', '硕士'))
  assert.deepEqual(parseResumeForm(rendered).values, values)
  const advanced = rendered.replace('软件工程师', '后端工程师')
  const reopened = parseResumeForm(advanced)
  assert.equal(reopened.values.basics.objective, '后端工程师')
  assert.equal(renderResumeForm(reopened, resumeFormValues(reopened)), advanced)
})

test('duplicate headings protect both versions even if only one contains editable entries', () => {
  const duplicate = liveSource + '\n\n## 教育背景与竞赛\n> 自定义竞赛记录'
  const doc = parseResumeForm(duplicate)
  const values = resumeFormValues(doc)
  assert.deepEqual(doc.duplicateSections, ['education'])
  assert.deepEqual(values.education, [])
  values.education.push({ school: '忽略', major: '', degree: '', period: '', details: '' })
  values.basics.name = '合成新姓名'
  assert.equal(renderResumeForm(doc, values), duplicate.replace('# 合成姓名', '# 合成新姓名'))
})

test('adding or removing an education entry leaves custom content in place', () => {
  const contest = '## 教育背景与竞赛\n> 原样保留的竞赛记录'
  const doc = parseResumeForm(contest)
  const entry = { school: '新大学', major: '新闻', degree: '本科', period: '2020.01 - 2024.06', details: '' }
  const added = resumeFormValues(doc)
  added.education.push(entry)
  const updated = renderResumeForm(doc, added)
  assert.ok(updated.startsWith(contest + '\n\n### '))
  const reopened = parseResumeForm(updated)
  assert.deepEqual(reopened.values.education, [entry])
  const removed = resumeFormValues(reopened)
  removed.education.pop()
  assert.equal(renderResumeForm(reopened, removed).trimEnd(), contest)
})

test('a custom email link stays in Markdown when editing nearby profile fields', () => {
  const linked = profile.replace('[candidate@example.invalid]', '[写信给我]')
  const doc = parseResumeForm(linked)
  assert.equal(doc.readonlyEmail, true)
  const values = resumeFormValues(doc)
  values.basics.email = 'edit@example.invalid'
  values.basics.city = '新城市'
  assert.equal(renderResumeForm(doc, values), linked.replace('合成城', '新城市'))
})

test('fields written inside a code example stay raw when editing a canonical section', () => {
  const source = ['## 个人信息', '- 姓名：原名', '', '```md', '邮箱：example@example.invalid', '', '```', '- 城市：上海'].join('\r\n')
  const doc = parseResumeForm(source)
  const values = resumeFormValues(doc)
  assert.equal(values.basics.email, '')
  values.basics.name = '新名'
  assert.equal(renderResumeForm(doc, values), source.replace('原名', '新名'))
})

test('canonical basics preserve the formatting and position of neighboring fields during edits', () => {
  const source = [
    '## 个人信息',
    '* **城市** :  原城市  ',
    '> 保留在城市和姓名之间',
    '+ __姓名__：  原姓名',
    '~~~md',
    '- 邮箱：code@example.invalid',
    '~~~',
    '* Email: [demo@example.invalid](MAILTO:demo@example.invalid)',
    '- 电话：原电话',
    '## 技能',
  ].join('\r\n')
  const doc = parseResumeForm(source)
  const values = resumeFormValues(doc)
  assert.equal(values.basics.email, 'demo@example.invalid')
  values.basics.name = '新姓名'
  values.basics.email = 'new@example.invalid'
  values.basics.phone = ''

  assert.equal(renderResumeForm(doc, values), source.replace('原姓名', '新姓名')
    .replaceAll('demo@example.invalid', 'new@example.invalid').replace('- 电话：原电话\r\n', ''))
})

test('a custom email link is read-only in the canonical section', () => {
  const source = '## 个人信息\n- 邮箱：[邮件联系](mailto:demo@example.invalid)\n> 原样保留\n- 姓名：原姓名'
  const doc = parseResumeForm(source)
  const values = resumeFormValues(doc)
  assert.equal(doc.readonlyEmail, true)
  values.basics.email = 'new@example.invalid'
  values.basics.name = '新姓名'

  assert.equal(renderResumeForm(doc, values), source.replace('原姓名', '新姓名'))
})

test('work and internship entries can be edited in their original sections', () => {
  const source = [
    '## 实习经历',
    '### 实习单位 ｜ 开发（兼职 · 远程）',
    '// 2023.01 - 2023.06',
    '- 实习详情',
    '',
    '## 其他',
    '> 原样保留的备注',
    '',
    '## 工作经历',
    '* 2024.01 - 至今 ｜ 工作单位 ｜ 开发  ',
    '> 工作条目内的备注',
    '+ 工作详情',
  ].join('\r\n')
  const doc = parseResumeForm(source)
  const values = resumeFormValues(doc)
  assert.deepEqual(doc.duplicateSections, [])
  assert.deepEqual(values.work.map(entry => entry.company), ['实习单位', '工作单位'])
  assert.equal(renderResumeForm(doc, values), source)

  values.work[0].role = '测试'
  values.work[1].company = '新单位'
  assert.equal(renderResumeForm(doc, values), source.replace('开发（', '测试（').replace('工作单位', '新单位'))
  values.work.shift()
  values.work.push({ period: '2025.01 - 至今', company: '新增单位', role: '产品', details: '' })
  const rendered = renderResumeForm(doc, values)
  assert.ok(rendered.startsWith('## 实习经历\r\n\r\n\r\n## 其他\r\n> 原样保留的备注\r\n\r\n'))
  assert.ok(rendered.endsWith('## 工作经历\r\n* 2024.01 - 至今 ｜ 新单位 ｜ 开发  \r\n> 工作条目内的备注\r\n+ 工作详情\r\n- 2025.01 - 至今｜新增单位｜产品'))
  assert.deepEqual(parseResumeForm(rendered).values.work, values.work)
})

test('a repeated internship heading protects all work and internship sections', () => {
  const source = '## 工作经历\n- 2024年｜单位｜开发\n\n## 实习经历\n- 2023年｜单位｜实习\n\n## 实习经历\n> 保留'
  const doc = parseResumeForm(source)
  const values = resumeFormValues(doc)
  assert.deepEqual(doc.duplicateSections, ['work'])
  assert.deepEqual(values.work, [])
  values.work.push({ period: '', company: '新增单位', role: '产品', details: '' })
  assert.equal(renderResumeForm(doc, values), source)
})
