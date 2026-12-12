import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'

const origin = process.env.CONSOLE_TEST_ORIGIN
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const desktop = { width: 1440, height: 900 }
let browser
before(async () => {
  assert.ok(origin, 'Set CONSOLE_TEST_ORIGIN to the local audit mock')
  const probe = await fetch(origin + '/api/v1/boss/basic/city-name-list')
  assert.equal(probe.headers.get('X-BossAnalyze-Preview'), 'mock')
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE })
})
after(async () => browser?.close())

async function openConsole(t, path) {
  const page = await browser.newPage({ viewport: desktop })
  t.after(() => page.close())
  await page.goto(origin + '/login?redirect=' + encodeURIComponent(path))
  await page.locator('input[type=email]').fill('demo@bossanalyze.invalid')
  await page.locator('input[type=password]').fill('demo-only')
  await page.getByRole('button', { name: '登录', exact: true }).click()
  await page.waitForURL(origin + path)
  return page
}

test('workbench keeps tasks visible and restores authorized shortcuts without the full sidebar', async t => {
  const page = await openConsole(t, '/console')
  const main = page.getByRole('main')
  const shortcuts = main.getByRole('navigation', { name: '授权快捷入口' })
  await main.getByRole('heading', { name: '最近更新的简历' }).waitFor()
  await main.getByRole('link', { name: '选择城市与职位' }).waitFor()
  await main.getByRole('link', { name: '查看权限明细' }).waitFor()
  assert.equal(await shortcuts.count(), 0)
  const toggle = page.getByRole('banner').getByRole('button', { name: '切换侧栏', exact: true })
  await toggle.click()
  const users = shortcuts.getByRole('link', { name: '用户管理' })
  await users.waitFor()
  await toggle.click()
  await shortcuts.waitFor({ state: 'hidden' })
  await page.setViewportSize({ width: 390, height: 844 })
  await users.click()
  await page.waitForURL(origin + '/console/users')
})

test('workbench distinguishes the full snapshot peak from generation and cutoff times', async t => {
  const page = await openConsole(t, '/console')
  const overview = page.getByRole('region', { name: '日志访问概览' })
  await overview.locator('time').waitFor()
  const text = await overview.innerText()
  assert.match(text, /全快照峰值小时\s*[\d,]+\s*次\s*\d{4}-\d{2}-\d{2} \d{2}:00/)
  assert.match(text, /记录时区未知/)
  assert.match(await overview.locator('p').filter({ has: page.locator('time') }).textContent(), /快照生成时间.*数据截止时间未知/s)
})

test('settings offers in-page links only when sections span screens and keeps keyboard access', async t => {
  const page = await openConsole(t, '/console/settings')
  const nav = page.getByRole('navigation', { name: '设置分区' })
  const service = page.getByRole('region', { name: '服务状态' })
  await page.getByRole('button', { name: '重新检查' }).waitFor()
  await nav.waitFor({ state: 'hidden' })
  await page.getByRole('link', { name: '前往个人中心' }).press('Tab')
  assert.ok(await service.evaluate(element => element === document.activeElement))

  await page.setViewportSize({ width: 1440, height: 400 })
  const jump = nav.getByRole('link', { name: '服务状态' })
  await jump.press('Enter')
  await page.waitForURL(origin + '/console/settings#service-status')
  await page.waitForFunction(() => document.activeElement.id === 'service-status')
  assert.equal(await jump.getAttribute('aria-current'), 'location')
  await page.setViewportSize(desktop)
  await nav.waitFor({ state: 'hidden' })
})
