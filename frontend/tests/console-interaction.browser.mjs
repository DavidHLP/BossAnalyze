import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { join } from 'node:path'

// Run separately against the same-origin interaction-audit mock.
const origin = process.env.CONSOLE_TEST_ORIGIN
const screenshots = process.env.CONSOLE_SCREENSHOTS
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
let browser
before(async () => {
  assert.ok(origin, 'Set CONSOLE_TEST_ORIGIN to the local audit mock')
  const probe = await fetch(origin + '/api/v1/boss/basic/city-name-list')
  assert.equal(probe.headers.get('X-BossAnalyze-Preview'), 'mock')
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE })
})
after(async () => browser?.close())

const desktop = { width: 1440, height: 900 }
const mobile = { width: 390, height: 844 }
async function logIn(page, email = 'demo@bossanalyze.invalid', password = 'demo-only', path = '/console') {
  await page.goto(origin + '/login?redirect=' + encodeURIComponent(path))
  await page.locator('input[type=email]').fill(email)
  await page.locator('input[type=password]').fill(password)
  await page.getByRole('button', { name: '登录', exact: true }).click()
  await page.waitForURL(origin + path)
}
async function registered(page) {
  await page.goto(origin + '/login')
  const email = 'issue81-' + crypto.randomUUID() + '@bossanalyze.invalid'
  const password = 'synthetic-password'
  const send = await page.request.post(origin + '/api/auth/sendRegisterEmail', { data: { email } })
  assert.equal(send.status(), 200)
  const create = await page.request.post(origin + '/api/auth/register', {
    data: { email, password, name: '验收用户', code: '246810' },
  })
  assert.equal(create.status(), 200)
  return { email, password }
}
async function screenshot(page, name) {
  if (screenshots) await page.screenshot({ path: join(screenshots, name + '.png'), animations: 'disabled' })
}

function paintedScroll(page) {
  return page.evaluate(() => new Promise(resolve => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve(scrollY)))
  }))
}

test('workbench retries only the failed resume list and links to the latest edit', async t => {
  const page = await browser.newPage({ viewport: mobile })
  t.after(() => page.close())
  await page.route('**/api/auth/getUserBaseInfo', async route => {
    const response = await route.fetch()
    const body = await response.json()
    body.data.id = 4
    await route.fulfill({ response, json: body })
  })
  let reads = 0
  await page.route('**/api/resume', route => {
    assert.equal(route.request().method(), 'GET')
    if (++reads === 1) return route.fulfill({ status: 503, json: { code: 503 } })
    return route.fulfill({ json: { code: 200, data: [
      { id: 'other', userId: 6, title: '无权读取', updatedAt: '2026-12-10' },
      { id: 'mine', userId: 4, title: '产品设计师', updatedAt: '2026-12-01' },
    ] } })
  })
  await logIn(page)
  const overview = page.getByRole('region', { name: '日志访问概览' })
  await overview.locator('time').waitFor()
  const snapshot = await overview.locator('time').innerText()
  await page.getByRole('button', { name: '重试简历' }).click()
  await page.getByText('产品设计师', { exact: true }).waitFor()
  assert.equal(await page.getByText('无权读取').count(), 0)
  assert.equal(await page.getByRole('link', { name: '继续编辑' }).getAttribute('href'), '/resumes/mine/edit')
  assert.equal(await overview.locator('time').innerText(), snapshot)
  assert.equal(reads, 2)
})

for (const delay of ['immediate', 'delayed']) {
  test(`mobile history keeps the workbench reading position after ${delay} responses`, async () => {
    const page = await browser.newPage({ viewport: { ...mobile, height: 600 }, hasTouch: true, isMobile: true })
    const welcome = page.getByRole('heading', { name: /欢迎回来/ })
    const overview = page.getByRole('region', { name: '日志访问概览' })
    const loaded = async () => {
      await overview.locator('time').waitFor()
      await page.getByText('演示管理员', { exact: true }).first().waitFor()
    }
    const role = '**/api/auth/getUserRole'
    const response = Promise.withResolvers()
    try {
      await logIn(page)
      await loaded()
      await page.evaluate(() => scrollTo(0, 220))
      const previous = await paintedScroll(page)
      assert.equal(previous, 220)
      await overview.getByRole('link', { name: '进入数据看板' }).tap()
      await page.waitForURL(origin + '/console/dashboard')
      await page.getByRole('heading', { name: '数据看板', exact: true }).waitFor()

      if (delay === 'delayed') {
        await page.route(role, async route => {
          await response.promise
          await route.continue()
        })
      }
      await page.goBack()
      await welcome.waitFor()
      if (delay === 'delayed') {
        await overview.locator('time').waitFor()
        await page.waitForFunction(y => scrollY === y, previous)
        response.resolve()
      }
      await loaded()
      const restored = await paintedScroll(page)
      assert.ok(Math.abs(restored - previous) <= 2, `workbench scroll ${previous} → ${restored}`)
    } finally {
      response.resolve()
      await page.close()
    }
  })
}

test('fresh mobile workbench keeps visible content anchored while role details load', async (t) => {
  const page = await browser.newPage({ viewport: { ...mobile, height: 600 }, hasTouch: true, isMobile: true })
  const response = Promise.withResolvers()
  t.after(async () => {
    response.resolve()
    await page.close()
  })
  await logIn(page, undefined, undefined, '/console/dashboard')
  await page.route('**/api/auth/getUserRole', async route => {
    await response.promise
    await route.continue()
  })
  await page.goto(origin + '/console')
  await page.getByRole('region', { name: '日志访问概览' }).locator('time').waitFor()
  const shortcuts = page.getByRole('heading', { name: '授权快捷入口' })
  await shortcuts.waitFor()
  await shortcuts.evaluate(element => element.scrollIntoView({ block: 'center' }))
  assert.ok(await paintedScroll(page) > 0)
  const before = await shortcuts.boundingBox()
  response.resolve()
  await page.getByText('演示管理员', { exact: true }).first().waitFor()
  await paintedScroll(page)
  const after = await shortcuts.boundingBox()
  assert.ok(before && after && Math.abs(before.y - after.y) <= 2,
    `visible shortcuts shifted from ${before?.y} to ${after?.y}`)
})

test('mobile history keeps the logs reading position as the snapshot arrives', async () => {
  const page = await browser.newPage({ viewport: mobile, hasTouch: true, isMobile: true })
  const response = Promise.withResolvers()
  const ready = page.getByRole('button', { name: '刷新缓存' })
  try {
    await logIn(page, undefined, undefined, '/console/logs')
    await ready.waitFor()
    await page.evaluate(() => scrollTo(0, 600))
    const previous = await paintedScroll(page)
    assert.equal(previous, 600)
    await page.keyboard.press('Control+b')
    await page.getByRole('dialog').getByRole('link', { name: '工作台', exact: true }).tap()
    await page.waitForURL(origin + '/console')

    await page.route('**/api/v1/system/logs/dashboard/stats', async route => {
      await response.promise
      await route.continue()
    })
    await page.goBack()
    await page.waitForURL(origin + '/console/logs')
    await page.waitForFunction(y => scrollY === y, previous)
    response.resolve()
    await ready.waitFor()
    const restored = await paintedScroll(page)
    assert.ok(Math.abs(restored - previous) <= 2, `logs scroll ${previous} → ${restored}`)
  } finally {
    response.resolve()
    await page.close()
  }
})

test('the mobile sidebar remains tappable at depth in both themes and returns focus on close', async () => {
  const page = await browser.newPage({ viewport: mobile, hasTouch: true, isMobile: true })
  const trigger = page.getByRole('button', { name: '切换侧栏', exact: true })
  const drawer = page.getByRole('dialog', { name: '控制台导航' })
  try {
    await logIn(page, undefined, undefined, '/console/logs')
    await page.getByRole('heading', { name: '访问时间热力图' }).waitFor()
    await page.getByRole('button', { name: '刷新缓存' }).waitFor()
    for (const colorScheme of ['light', 'dark']) {
      const depth = await page.evaluate(dark => {
        const target = dark ? document.documentElement.scrollHeight - innerHeight : 700
        scrollTo(0, target)
        return target
      }, colorScheme === 'dark')
      assert.equal(await paintedScroll(page), depth)
      await page.emulateMedia({ colorScheme })
      const box = await trigger.boundingBox()
      assert.ok(box && box.y >= 0 && box.y + box.height < mobile.height,
        `sidebar trigger is outside the viewport at scrollY=${depth} in ${colorScheme} mode`)
      await page.waitForFunction(dark => document.documentElement.classList.contains('dark') === dark,
        colorScheme === 'dark')
      const background = await trigger.evaluate(button => {
        const header = button.closest('header')
        return getComputedStyle(header).backgroundColor === getComputedStyle(document.body).backgroundColor
      })
      assert.ok(background, `opaque sidebar header in ${colorScheme} mode`)
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
      await drawer.waitFor()
      await drawer.getByRole('button', { name: '关闭', exact: true }).tap()
      await drawer.waitFor({ state: 'hidden' })
      await page.waitForFunction(() => document.activeElement?.textContent?.trim() === '切换侧栏')
      assert.equal(await paintedScroll(page), depth)
    }
  } finally {
    await page.close()
  }
})

test('tablet navigation leaves the workspace full width without changing the desktop preference', async (t) => {
  const page = await browser.newPage({ viewport: desktop })
  t.after(() => page.close())
  await logIn(page, undefined, undefined, '/console/users')
  const trigger = page.getByRole('banner').getByRole('button', { name: '切换侧栏' })
  await trigger.click()
  assert.equal(await trigger.getAttribute('aria-expanded'), 'false')
  await page.setViewportSize({ width: 820, height: 940 })
  const main = page.getByRole('main')
  await page.waitForFunction(() => document.querySelector('main')?.getBoundingClientRect().x === 0, null, { timeout: 2000 })
  await trigger.click()
  const drawer = page.getByRole('dialog', { name: '控制台导航' })
  await drawer.getByRole('link', { name: '我的简历' }).click({ timeout: 2500 })
  await page.waitForURL(origin + '/resumes')
  await drawer.waitFor({ state: 'hidden' })
  assert.equal(await main.evaluate(el => el === document.activeElement), true)
  await page.setViewportSize(desktop)
  await page.getByRole('button', { name: '切换侧栏', expanded: false }).first().waitFor()
  assert.equal(await trigger.getAttribute('aria-expanded'), 'false')
})

test('mobile navigation focuses main, restores history, and preserves anchors and filters', async () => {
  const page = await browser.newPage({ viewport: mobile, hasTouch: true, isMobile: true })
  const atTopWithMainFocused = () => page.waitForFunction(
    () => window.scrollY === 0 && document.activeElement?.id === 'main-content',
    undefined, { timeout: 3500 },
  )
  const trigger = page.getByRole('button', { name: '切换侧栏', exact: true })
  await logIn(page)
  await atTopWithMainFocused()
  for (const [name, path] of [
    ['招聘数据分析', '/recruitment'],
    ['我的简历', '/resumes'],
    ['扩展日志分析', '/console/logs'],
    ['数据看板', '/console/dashboard'],
    ['工作台', '/console'],
  ]) {
    const rect = await trigger.boundingBox()
    assert.ok(rect.y >= 0 && rect.y + rect.height < mobile.height)
    await trigger.click()
    await page.getByRole('dialog').getByRole('link', { name, exact: true }).click()
    await page.waitForURL(origin + path)
    await atTopWithMainFocused()
  }
  for (const path of ['/recruitment', '/resumes', '/console/dashboard', '/console/logs', '/console']) {
    await page.goto(origin + path)
    await atTopWithMainFocused()
    assert.ok((await trigger.boundingBox()).y >= 0)
  }

  await page.goto(origin + '/console/logs')
  await page.getByRole('heading', { name: '访问时间热力图' }).waitFor()
  await atTopWithMainFocused()
  assert.equal(
    await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle),
    'none',
    'main content must not paint a focus ring',
  )
  await screenshot(page, 'mobile-logs-entry')
  await page.waitForFunction(() => document.documentElement.scrollHeight - innerHeight > 900)
  const oldScroll = await page.evaluate(() => {
    scrollTo(0, document.documentElement.scrollHeight - innerHeight - 50)
    return scrollY
  })
  await page.keyboard.press('Control+b')
  await page.getByRole('dialog').getByRole('link', { name: '工作台', exact: true }).click()
  await page.waitForURL(origin + '/console')
  await atTopWithMainFocused()
  const shortly = () => new Promise(resolve => setTimeout(resolve, 700))
  await page.route(url => url.pathname.startsWith('/api/v1/system/logs'), async route => {
    await shortly()
    await route.continue()
  })
  await page.goBack()
  await page.waitForURL(origin + '/console/logs')
  await page.waitForFunction(y => Math.abs(scrollY - y) <= 2, oldScroll, { timeout: 6000 })
  await page.getByRole('button', { name: '刷新缓存' }).waitFor()
  const restored = await paintedScroll(page)
  assert.ok(Math.abs(restored - oldScroll) <= 2, `logs scroll ${oldScroll} → ${restored}`)
  assert.equal(await page.evaluate(() => document.activeElement.id), 'main-content')

  const anchorBelowHeader = id => page.waitForFunction(id => {
    const target = document.getElementById(id)
    const header = document.querySelector('header:has([data-sidebar="trigger"])')
    if (!target || !header) return false
    const { top } = target.getBoundingClientRect()
    return scrollY > 0 && top >= header.getBoundingClientRect().bottom && top < innerHeight
  }, id)
  await page.goto(origin + '/console/settings#appearance')
  await anchorBelowHeader('appearance')
  await page.getByRole('link', { name: '服务状态' }).click()
  await page.waitForURL(origin + '/console/settings#service-status')
  await page.waitForFunction(() => document.activeElement.id === 'service-status')
  await anchorBelowHeader('service-status')
  assert.equal(await page.getByRole('link', { name: '服务状态' }).getAttribute('aria-current'), 'location')
  assert.equal(await page.getByRole('navigation', { name: '设置分区' }).locator('[aria-current="location"]').count(), 1)
  await page.close()

  const filters = await browser.newPage({ viewport: desktop })
  await logIn(filters, undefined, undefined, '/console/users')
  await filters.getByRole('row', { name: /陈晓/ }).waitFor()
  const desktopTrigger = filters.getByRole('banner').getByRole('button', { name: '切换侧栏', exact: true })
  const top = await desktopTrigger.boundingBox()
  await filters.evaluate(() => scrollTo(0, 100))
  assert.equal(await paintedScroll(filters), 100)
  assert.equal((await desktopTrigger.boundingBox()).y, top.y - 100)
  await filters.evaluate(() => scrollTo(0, 0))
  const name = filters.getByRole('textbox', { name: /姓名/ })
  await name.fill('陈')
  await name.press('Enter')
  await filters.waitForURL(origin + '/console/users?name=%E9%99%88')
  assert.notEqual(await filters.evaluate(() => document.activeElement.id), 'main-content')
  await filters.getByRole('row', { name: /陈晓/ }).waitFor()
  const roleFilter = filters.getByRole('combobox', { name: '筛选角色' })
  await name.fill('周')
  await name.press('Tab')
  assert.equal(await roleFilter.evaluate(input => document.activeElement === input), true)
  assert.equal(await roleFilter.getAttribute('aria-expanded'), 'false')
  await filters.keyboard.press('Enter')
  await filters.waitForURL(url => url.searchParams.get('name') === '周', { timeout: 3000 })
  await filters.close()
})

test('management errors prioritize field and role evidence from authorized reads', async () => {
  const page = await browser.newPage({ viewport: desktop })
  await logIn(page, undefined, undefined, '/console/users')
  await page.getByRole('row', { name: /周宁/ }).waitFor()
  await page.getByRole('button', { name: '新增用户', exact: true }).first().click()
  const editor = page.getByRole('dialog')
  const name = editor.getByRole('textbox', { name: '姓名' })
  const email = editor.getByRole('textbox', { name: '邮箱' })
  const picker = editor.getByRole('combobox', { name: '用户角色' })
  await name.fill('验证草稿')
  await email.fill('demo@bossanalyze.invalid')
  await editor.locator('input[type=password]').fill('synthetic-password')
  await picker.click()
  await page.getByRole('option', { name: '访问审计员', exact: true }).click()
  await editor.getByRole('button', { name: '创建用户' }).click()
  await editor.getByText(/邮箱已被其他账号使用/).waitFor({ timeout: 2500 })
  assert.equal(await name.inputValue(), '验证草稿')
  assert.equal(await email.inputValue(), 'demo@bossanalyze.invalid')
  assert.equal(await email.getAttribute('aria-invalid'), 'true')
  assert.equal(await email.evaluate(node => node === document.activeElement), true)
  await screenshot(page, 'duplicate-email-focus')

  const rejectRequest = route => route.fulfill({ status: 400, json: { code: 400, message: 'server-internal-details' } })
  const releasedEmail = async route => {
    const response = await route.fetch()
    const body = await response.json()
    const formerOwner = body.data.content.find(user => user.email === 'demo@bossanalyze.invalid')
    if (formerOwner) formerOwner.email = 'released-email@bossanalyze.invalid'
    await route.fulfill({ response, json: body })
  }
  await page.route('**/api/user/addUser', rejectRequest)
  await page.route('**/api/user/getUserManageInfo', releasedEmail)
  await editor.getByRole('button', { name: '创建用户' }).click()
  await editor.getByText(/参数未通过校验/).waitFor({ timeout: 2500 })
  assert.equal(await email.getAttribute('aria-invalid'), 'false')
  await page.unroute('**/api/user/addUser', rejectRequest)
  await page.unroute('**/api/user/getUserManageInfo', releasedEmail)


  await email.fill('new-synthetic@bossanalyze.invalid')
  let changedRole = false
  const bindRoleFailure = route => {
    changedRole = true
    return route.fulfill({ status: 400, json: { code: 400, message: 'server-internal-role-details' } })
  }
  await page.route('**/api/user/addUser', bindRoleFailure)
  await page.route('**/api/role/getRoleList?**', async route => {
    const response = await route.fetch()
    const body = await response.json()
    if (changedRole) body.data.find(role => role.id === 2).status = 0
    await route.fulfill({ response, json: body })
  })
  await editor.getByRole('button', { name: '创建用户' }).click()
  await editor.getByText(/该角色已停用/).waitFor({ timeout: 2500 })
  assert.equal(await picker.evaluate(node => node === document.activeElement), true)
  assert.equal(await name.inputValue(), '验证草稿')
  assert.equal(await editor.getByText('server-internal-role-details').count(), 0)
  await screenshot(page, 'stale-role-focus')

  await picker.fill('数据分析员')
  await page.getByRole('option', { name: '数据分析员', exact: true }).click()
  await editor.getByRole('button', { name: '创建用户' }).click()
  await editor.getByText(/参数未通过校验/).waitFor({ timeout: 2500 })
  assert.equal(await email.getAttribute('aria-invalid'), 'false')
  assert.equal(await editor.getByText(/邮箱已被其他账号使用|server-internal-role-details/).count(), 0)
  await page.close()

  const rolePage = await browser.newPage({ viewport: desktop })
  await logIn(rolePage, undefined, undefined, '/console/roles')
  await rolePage.route('**/api/user/getUserManageInfo', route =>
    route.fulfill({ json: { code: 200, data: { content: [], totalElements: 0 } } }), { times: 1 })
  await rolePage.route('**/api/auth/deleteRole', route =>
    route.fulfill({ status: 500, json: { code: 500 } }))
  await rolePage.getByRole('button', { name: '删除访问审计员', exact: true }).click()
  const remove = rolePage.getByRole('dialog')
  await remove.getByRole('button', { name: '删除角色', exact: true }).click()
  await remove.getByText(/该角色仍有用户使用/).waitFor({ timeout: 2500 })
  const users = remove.getByRole('link', { name: '查看关联用户' })
  assert.equal(await users.getAttribute('href'), '/console/users?roleId=2')
  await screenshot(rolePage, 'role-bound-users')
  const read = rolePage.waitForRequest(request => request.url().endsWith('/getUserManageInfo'))
  await users.click()
  await rolePage.waitForURL(origin + '/console/users?roleId=2')
  assert.equal((await read).postDataJSON().query.roleId, 2)
  await rolePage.getByRole('row', { name: /陈晓/ }).waitFor()
  await rolePage.close()

  const rolesOnly = await browser.newPage({ viewport: desktop })
  const userReads = []
  await rolesOnly.route('**/api/auth/getRouters', async route => {
    const response = await route.fetch()
    const body = await response.json()
    const console = body.data.find(menu => menu.path === '/console')
    console.children = console.children.filter(menu => menu.path !== 'users')
    await route.fulfill({ response, json: body })
  })
  rolesOnly.on('request', request => {
    if (request.url().endsWith('/getUserManageInfo')) userReads.push(request.url())
  })
  await rolesOnly.route('**/api/auth/deleteRole', route => route.fulfill({
    status: 500, json: { code: 500, message: 'server-internal-delete-details' },
  }))
  await logIn(rolesOnly, undefined, undefined, '/console/roles')
  await rolesOnly.getByRole('button', { name: '删除访问审计员', exact: true }).click()
  const dialog = rolesOnly.getByRole('dialog')
  await dialog.getByRole('button', { name: '删除角色', exact: true }).click()
  await dialog.getByText(/服务暂不可用/).waitFor()
  assert.equal(await dialog.getByRole('link', { name: '查看关联用户' }).count(), 0)
  assert.equal(await dialog.getByText('server-internal-delete-details').count(), 0)
  assert.deepEqual(userReads, [])
  await rolesOnly.close()
})

test('disabled roles cannot be assigned by pointer or keyboard and historical roles can be replaced', async () => {
  const page = await browser.newPage({ viewport: desktop })
  let reassigned = false
  await page.route('**/api/user/getUserManageInfo', async route => {
    const response = await route.fetch()
    const body = await response.json()
    if (!reassigned) {
      const historical = body.data.content.find(row => row.name === '陈晓')
      if (historical) Object.assign(historical, { roleId: 6, roleName: '历史数据查看员' })
    }
    await route.fulfill({ response, json: body })
  })
  page.on('response', (response) => {
    if (response.url().includes('/api/user/updateUser') && response.ok() &&
        response.request().postDataJSON().roleId !== 6) reassigned = true
  })
  await page.route('**/api/user/updateUser', async route => {
    const update = route.request().postDataJSON()
    if (update.roleId === 6) {
      assert.equal(update.introduction, '保留原角色并更新资料')
      await route.fulfill({ json: { code: 200 } })
    } else {
      await route.continue()
    }
  })
  await logIn(page, undefined, undefined, '/console/users')
  await page.getByRole('button', { name: '新增用户', exact: true }).first().click()
  const editor = page.getByRole('dialog')
  const picker = editor.getByRole('combobox', { name: '用户角色' })
  await picker.click()
  const disabled = page.getByRole('option', { name: /历史数据查看员/ })
  await disabled.waitFor()
  assert.equal(await disabled.isDisabled(), true)
  assert.match(await disabled.innerText(), /停用，无法指派/)
  await screenshot(page, 'disabled-role-option')
  const { x, y, width, height } = await disabled.boundingBox()
  await page.mouse.click(x + width / 2, y + height / 2)
  assert.ok(!(await picker.inputValue()).includes('历史数据查看员'))
  await picker.fill('历史数据查看员')
  await picker.press('ArrowDown')
  await picker.press('Enter')
  await editor.getByText('初始密码', { exact: false }).first().click()
  await page.waitForFunction(input => !input.value.includes('历史数据查看员'), await picker.elementHandle())
  await editor.getByRole('button', { name: '关闭用户面板' }).click()

  await page.getByRole('button', { name: '编辑陈晓' }).click()
  await editor.getByText(/原角色.*历史数据查看员.*停用/).waitFor()
  assert.match(await picker.inputValue(), /历史数据查看员/)
  await editor.getByRole('textbox', { name: '个人简介' }).fill('保留原角色并更新资料')
  await editor.getByRole('button', { name: '保存更改' }).click()
  await editor.waitFor({ state: 'hidden', timeout: 2500 })
  await page.getByRole('button', { name: '编辑陈晓' }).click()
  await picker.click()
  await picker.fill('数据分析员')
  await page.getByRole('option', { name: '数据分析员', exact: true }).click()
  assert.equal(await picker.inputValue(), '数据分析员')
  await screenshot(page, 'reassign-historical-role')
  await editor.getByRole('button', { name: '保存更改' }).click()
  await editor.waitFor({ state: 'hidden' })
  const row = page.getByRole('row', { name: /陈晓/ })
  await row.getByRole('cell', { name: '数据分析员', exact: true }).waitFor()
  await page.close()
})

test('role search Enter only selects a role and explicit creation submits once', async (t) => {
  const page = await browser.newPage({ viewport: desktop })
  t.after(() => page.close())
  const createUrl = origin + '/api/user/addUser'
  const createdRoles = []
  page.on('request', (request) => {
    if (request.url() === createUrl) createdRoles.push(request.postDataJSON().roleId)
  })
  await logIn(page, undefined, undefined, '/console/users')

  const editor = page.getByRole('dialog')
  const picker = editor.getByRole('combobox', { name: '用户角色' })
  const create = editor.getByRole('button', { name: '创建用户', exact: true })
  const auditor = page.getByRole('option', { name: '访问审计员', exact: true })
  const analyst = page.getByRole('option', { name: '数据分析员', exact: true })
  async function openDraft(name, email) {
    await page.getByRole('button', { name: '新增用户', exact: true }).first().click()
    await editor.getByRole('textbox', { name: '姓名', exact: true }).fill(name)
    await editor.getByRole('textbox', { name: '邮箱', exact: true }).fill(email)
    await editor.locator('input[type=password]').fill('synthetic-password')
    await picker.click()
    await auditor.click()
  }
  async function pressSearchEnter(scenario) {
    const request = page.waitForRequest(createUrl, { timeout: 500 }).catch((error) => {
      if (error.name !== 'TimeoutError') throw error
      return null
    })
    await page.keyboard.press('Enter')
    assert.equal((await request)?.postDataJSON().roleId, undefined, scenario)
  }
  async function dismissSearch() {
    await picker.press('Escape')
    await page.waitForFunction(input => input.value === '访问审计员', await picker.elementHandle())
  }

  await openDraft('键盘角色验收', 'role-enter-keyboard@bossanalyze.invalid')
  const disabled = page.getByRole('option', { name: /历史数据查看员/ })
  await picker.fill('历史数据查看员')
  await disabled.waitFor()
  assert.equal(await disabled.isDisabled(), true)
  await picker.press('ArrowDown')
  await pressSearchEnter('Enter with only a disabled option')
  await dismissSearch()

  await picker.fill('没有匹配的角色xyz')
  await page.getByText('未找到角色', { exact: true }).waitFor()
  await picker.press('ArrowDown')
  await pressSearchEnter('Enter with no matches')
  await dismissSearch()

  await picker.fill('数据分析员')
  await analyst.waitFor()
  await picker.press('ArrowDown')
  await picker.selectText()
  const ime = await page.context().newCDPSession(page)
  await ime.send('Input.imeSetComposition', { text: '数据', selectionStart: 2, selectionEnd: 2 })
  await pressSearchEnter('Enter during Chinese IME composition')
  assert.equal(await picker.getAttribute('aria-expanded'), 'true')
  await ime.send('Input.insertText', { text: '数据分析员' })
  await dismissSearch()

  await picker.fill('数据分析员')
  await analyst.waitFor()
  await picker.press('ArrowDown')
  await page.waitForFunction(id => document.activeElement?.getAttribute('aria-activedescendant') === id,
    await analyst.getAttribute('id'))
  await pressSearchEnter('Enter with a highlighted enabled option')
  await analyst.waitFor({ state: 'hidden' })
  assert.equal(await picker.inputValue(), '数据分析员')

  await create.focus()
  assert.equal(await picker.inputValue(), '数据分析员', 'selection survives blur after an IME search')
  const keyboardSave = page.waitForResponse(createUrl)
  await page.keyboard.press('Enter')
  assert.equal((await keyboardSave).status(), 200)
  await editor.waitFor({ state: 'hidden' })
  assert.deepEqual(createdRoles, [3])

  await openDraft('点击角色验收', 'role-enter-click@bossanalyze.invalid')
  const pointerSave = page.waitForResponse(createUrl)
  await create.click()
  assert.equal((await pointerSave).status(), 200)
  await editor.waitFor({ state: 'hidden' })
  assert.deepEqual(createdRoles, [3, 2])
})

test('unreleased pages stay out of navigation and authorized users can follow a direct link', async () => {
  const page = await browser.newPage({ viewport: desktop })
  await logIn(page)
  const main = page.getByRole('main')
  assert.equal(await main.getByRole('link', { name: /运营中心/ }).count(), 0)
  await page.getByRole('link', { name: '用户管理', exact: true }).first().waitFor()
  assert.equal(await page.locator('a[href="/console/operations"]').count(), 0)
  await page.goto(origin + '/console/operations')
  await main.getByRole('heading', { name: '运营中心', exact: true }).waitFor()
  await main.getByText('此功能尚未开放').waitFor()
  assert.equal(await page.title(), '运营中心 · BossAnalyze')
  await screenshot(page, 'operations-reserved')
  await main.getByRole('button', { name: '返回上一页' }).click()
  await page.waitForURL(origin + '/console')
  await page.goto(origin + '/console/operations')
  await main.getByRole('link', { name: '返回工作台' }).click()
  await page.waitForURL(origin + '/console')
  await page.close()

  const ordinary = await browser.newPage()
  const { email, password } = await registered(ordinary)
  await logIn(ordinary, email, password)
  await ordinary.goto(origin + '/console/operations')
  await ordinary.waitForURL(origin + '/system-error/403')
  await ordinary.close()
})

test('new accounts can reach resumes and recruitment from the first screen and admins retain stats', async () => {
  let ordinary
  for (const [label, viewport] of [['desktop', desktop], ['mobile', mobile]]) {
    const page = await browser.newPage({ viewport })
    ordinary ??= await registered(page)
    const stats = []
    page.on('request', (request) => {
      if (request.url().includes('/dashboard/stats')) stats.push(request.url())
    })
    await logIn(page, ordinary.email, ordinary.password)
    const main = page.getByRole('main')
    for (const [title, url] of [['我的简历', '/resumes'], ['选择城市与职位', '/recruitment']]) {
      const link = main.getByRole('link', { name: title, exact: true })
      const rect = await link.boundingBox({ timeout: 3000 })
      assert.equal(await link.getAttribute('href'), url)
      assert.ok(rect.y >= 0 && rect.y + rect.height <= viewport.height)
    }
    assert.equal(await main.getByText('日志访问概览').count(), 0)
    assert.equal(await main.getByText('尚未分配管理功能', { exact: false }).count(), 0)
    assert.deepEqual(stats, [])
    await screenshot(page, 'workbench-' + label)
    await main.getByRole('link', { name: '我的简历', exact: true }).click()
    await page.waitForURL(origin + '/resumes')
    await page.goBack()
    await main.getByRole('link', { name: '选择城市与职位', exact: true }).click()
    await page.waitForURL(origin + '/recruitment')
    await page.close()
  }
  const admin = await browser.newPage({ viewport: desktop })
  await logIn(admin)
  await admin.getByRole('region', { name: '日志访问概览' }).locator('time').waitFor()
  await screenshot(admin, 'workbench-admin')
})

test('desktop users keep applied filters and column names visible while editing a filter draft', async t => {
  const page = await browser.newPage({ viewport: desktop })
  t.after(() => page.close())
  await logIn(page, undefined, undefined, '/console/users')
  await page.getByRole('radio', { name: '20 条/页' }).click()
  await page.getByRole('radio', { name: '启用', exact: true }).click()
  await page.getByRole('button', { name: '查询', exact: true }).click()
  const rows = page.getByRole('table').getByRole('row')
  await rows.nth(15).waitFor()
  await page.getByRole('radio', { name: '停用', exact: true }).click()
  await page.getByPlaceholder('按姓名搜索').fill('未应用')
  const count = await rows.count() - 1
  const summary = page.getByRole('heading', { name: /用户列表/ })
  assert.match(await summary.innerText(), new RegExp(`共\\s*${count}\\s*位用户`))
  const applied = page.getByText('已应用：启用', { exact: true })
  await applied.waitFor()
  await page.evaluate(() => window.scrollTo(0, 680))
  assert.ok(await paintedScroll(page) > 400)
  const header = await page.getByRole('columnheader', { name: '用户', exact: true }).boundingBox()
  for (const label of [summary, applied]) {
    const box = await label.boundingBox()
    assert.ok(box.y >= 0 && box.y + box.height <= header.y && header.y < 80)
  }

  await page.setViewportSize({ width: 1920, height: 1080 })
  const row = rows.nth(12)
  const identity = row.getByRole('button').first()
  await identity.focus()
  await page.keyboard.press('Tab')
  const edit = row.getByRole('button', { name: /^编辑/ })
  assert.ok(await edit.evaluate(button => button === document.activeElement))
  const name = await identity.boundingBox()
  const action = await edit.boundingBox()
  assert.ok(name.y > header.y + header.height && action.x - name.x < 1000)
  assert.ok(Math.abs(name.y - action.y) < 24)
  assert.notEqual(await row.evaluate(el => getComputedStyle(el).backgroundColor),
    await rows.nth(13).evaluate(el => getComputedStyle(el).backgroundColor))
})

test('desktop menu actions show the disabled reason on a separate aligned line', async t => {
  const page = await browser.newPage({ viewport: desktop, reducedMotion: 'reduce' })
  t.after(() => page.close())
  await logIn(page, undefined, undefined, '/console/menus')
  for (const viewport of [{ width: 1366, height: 768 }, desktop, { width: 1920, height: 1080 }]) {
    await page.setViewportSize(viewport)
    await page.getByRole('button', { name: '用户管理的更多操作', exact: true }).click()
    const remove = page.getByRole('menuitem', { name: '删除用户管理', exact: true })
    await remove.waitFor()
    assert.ok(await remove.isDisabled())
    const reason = await remove.getAttribute('aria-description')
    assert.equal(reason, '请先处理此菜单的子项。')
    const label = await remove.getByText('删除', { exact: true }).boundingBox()
    const detail = await remove.getByText(reason, { exact: true }).boundingBox()
    assert.ok(label.width > label.height && detail.y >= label.y + label.height)
    assert.ok(Math.abs(detail.x - label.x) < 1 && detail.x + detail.width <= viewport.width)
    assert.ok(await remove.evaluate(item => item.scrollWidth <= item.clientWidth))
    await page.keyboard.press('Escape')
    await remove.waitFor({ state: 'hidden' })
  }
})

test('desktop role confirmation follows the last field', async t => {
  const page = await browser.newPage({ viewport: desktop, reducedMotion: 'reduce' })
  t.after(() => page.close())
  await logIn(page, undefined, undefined, '/console/roles')
  await page.getByRole('button', { name: '新增角色' }).click()
  const panel = page.getByRole('dialog')
  const remark = await panel.getByLabel('备注').boundingBox()
  const create = await panel.getByRole('button', { name: '创建角色' }).boundingBox()
  const gap = create.y - remark.y - remark.height
  assert.ok(gap >= 0 && gap <= 64 && create.y + create.height <= desktop.height)
})

test('desktop menu shows route configuration above the fold and keeps the last field clear of save', async t => {
  const page = await browser.newPage({ viewport: desktop, reducedMotion: 'reduce' })
  t.after(() => page.close())
  await logIn(page, undefined, undefined, '/console/menus')
  await page.getByRole('button', { name: '新增顶级菜单' }).click()
  const panel = page.getByRole('dialog')
  const status = await panel.getByRole('radiogroup', { name: '菜单状态' }).boundingBox()
  const order = await panel.getByLabel('排序').boundingBox()
  assert.ok(status.x + status.width <= order.x && Math.abs(status.y - order.y) < 20)
  const path = await panel.getByLabel('路由路径').boundingBox()
  const save = panel.getByRole('button', { name: '创建菜单' })
  const initial = await save.boundingBox()
  assert.ok(path.y + path.height < initial.y && initial.y + initial.height <= desktop.height)
  const remark = panel.getByLabel('备注')
  await remark.scrollIntoViewIfNeeded()
  const last = await remark.boundingBox()
  assert.ok(last.y + last.height < (await save.boundingBox()).y)
})
