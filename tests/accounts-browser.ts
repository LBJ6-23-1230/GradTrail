import { chromium } from 'playwright'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createCenter } from '../server/center.ts'
const app = await createCenter({ data: ':memory:' })
app.listen(0, '127.0.0.1')
await once(app, 'listening')
const addr = app.address()
assert(addr && typeof addr !== 'string')
const site = 'http://127.0.0.1:' + addr.port
const browser = await chromium.launch({
  channel: process.env.PACE_BROWSER || (process.platform === 'win32' ? 'msedge' : 'chromium'),
  headless: true,
})
const context = await browser.newContext({ viewport: { width: 1280, height: 870 } })
const page = await context.newPage()
page.setDefaultTimeout(7000)
mkdirSync('.work/accounts', { recursive: true })
const shot = (name: string) => page.screenshot({ path: '.work/accounts/' + name + '.png', fullPage: true })
const button = (name: string) => page.getByRole('button', { name, exact: true }).click()
const fill = (name: string, value: string) => page.locator('input[name=' + name + ']').fill(value)
const enter = async (name: string, pwd: string, register: boolean) => {
  await fill('username', name)
  await fill('password', pwd)
  assert.equal(await page.locator('.auth-card input').count(), 2)
  await button(register ? '注册并登录' : '登录')
  await page.locator('.profile-link').waitFor()
}
const width = async () => {
  await page.setViewportSize({ width: 320, height: 760 })
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
  await page.setViewportSize({ width: 1280, height: 870 })
}
try {
  await page.goto(site)
  await page.getByText('创建账号', { exact: true }).waitFor()
  await width()
  await page.setViewportSize({ width: 390, height: 844 })
  await shot('mobile')
  await page.setViewportSize({ width: 1280, height: 870 })
  await shot('register')
  await enter('learner01', 'first-test-123', true)
  await page.locator('.profile-link').click()
  await fill('nickname', '林同学')
  await fill('goal', '每天专注学习 90 分钟')
  await button('青绿')
  await button('保存资料')
  await page.getByText('个人资料已保存').waitFor()
  await page.reload()
  await page.getByText('林同学', { exact: true }).waitFor()
  await width()
  await shot('profile')
  await fill('old', 'first-test-123')
  await fill('password', 'new-test-123')
  await fill('confirm', 'new-test-123')
  await button('修改密码')
  await page.getByText('密码已更新', { exact: false }).waitFor()
  const other = await page.context().newPage()
  await other.goto(site)
  await other.locator('.profile-link').waitFor()
  await button('退出登录')
  await other.getByText('欢迎回来').waitFor({ timeout: 7000 })
  await other.close()
  await page.getByText('欢迎回来').waitFor()
  await shot('login')
  await button('注册新账号')
  await enter('learner02', 'second-test-123', true)
  await page.locator('.profile-link').click()
  assert.equal(await page.locator('input[name=goal]').inputValue(), '')
  await button('退出登录')
  await enter('learner01', 'new-test-123', false)
  await page.locator('.profile-link').click()
  await page.getByText('林同学', { exact: true }).waitFor()
  console.log('PASS signup, profile, responsive layout, password, cross-tab logout, switch and login')
} catch (e) {
  await shot('failed')
  throw e
} finally {
  await browser.close()
  app.close()
}
