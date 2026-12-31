import { registerBrowser } from './signin.ts'
import { chromium } from 'playwright'
import { once } from 'node:events'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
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
const page = await browser.newPage({ viewport: { width: 1440, height: 960 } })
await registerBrowser(page,site)
page.setDefaultTimeout(10000)
mkdirSync('.work/ky', { recursive: true })
const errors: string[] = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (e) => {
  if (e.type() === 'warning') console.log(e.text())
  if (e.type() === 'error') errors.push(e.text())
})
page.on('response', (r) => {
  if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
})
const click = (name: string) => page.getByRole('button', { name, exact: true }).first().click()
const see = (name: string) => page.getByText(name).first().waitFor()
const shot = async (name: string) => {
  await page.waitForTimeout(230)
  return page.screenshot({ path: '.work/ky/' + name + '.png' })
}
const go = async (path: string) => {
  await page.goto(site + '/kaoyan/#/' + path)
  await page.locator('main').waitFor()
  await page.waitForTimeout(130)
}

await page.addInitScript(() => {
  class MockSpeech {
    lang = 'zh-CN'
    onresult!: (e: object) => void
    onend!: () => void
    start() {
      this.onresult({ results: [[{ transcript: '说明' }]] })
      this.onresult({ results: [[{ transcript: '请解释' }], [{ transcript: '先序遍历' }]] })
    }
    stop() {
      this.onend()
    }
    abort() {}
  }
  Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: MockSpeech })
})
const draft = page.getByLabel('语音草稿')
const landscape = page.getByRole('dialog', { name: '沉浸专注' })
try {
  await go('focus')
  await shot('focus')
  const checkScene = async (id: string, expected: boolean) => {
    const scene = page.locator('.lake[data-view="' + id + '"]')
    await scene.waitFor()
    await page.waitForFunction(() => {
      const img = document.querySelector<HTMLImageElement>('.lake img')
      const c = document.querySelector<HTMLCanvasElement>('.lake canvas')
      return (
        img?.naturalWidth &&
        ((c?.style.opacity === '1' && c.width > 0) || !!document.querySelector('.scene-top button:disabled'))
      )
    })
    if (expected) {
      const canvas = scene.locator('canvas')
      assert.equal(await canvas.count(), 1)
      await page.waitForTimeout(750)
      const first = await canvas.screenshot()
      await page.waitForTimeout(270)
      assert.ok(!first.equals(await canvas.screenshot()), id + ' animation must change')
    }
    await shot(id)
  }
  await click('选择专注场景')
  await click('雨天自习室')
  await see('窗外落雨，桌上留着一盏暖灯')
  await shot('preview')
  await click('选用场景')
  await page.reload()
  await page.locator('.scenery-label').filter({ hasText: '雨天自习室' }).waitFor()
  await click('选择专注场景')
  await click('日落海边')
  await click('返回计时')
  await page.locator('.scenery-label').filter({ hasText: '雨天自习室' }).waitFor()
  await click('选择专注场景')
  await click('雪山晨光')
  await click('选用场景')
  await click('开始专注')
  await landscape.waitFor()
  await page.waitForFunction(() => {
    const lake = document.querySelector<HTMLCanvasElement>('.lake canvas')
    return (
      (lake?.style.opacity === '1' && lake.width > 300) ||
      !!document.querySelector('.scene-top button:disabled')
    )
  })
  const dynamic = await page.locator('.lake canvas').count()
  console.log('WebGL rendering active:', !!dynamic)
  await page.waitForTimeout(850)
  await shot('alpine')
  if (dynamic) {
    await click('动态')
    await page.locator('.lake canvas').waitFor({ state: 'detached' })
    await click('静态')
  }
  const sceneButton = (name: string) => landscape.getByRole('button', { name, exact: true })
  await sceneButton('雨天自习室').click()
  await checkScene('rain', true)
  await click('开启环境声')
  await see('窗边雨声')
  await page.getByRole('slider', { name: '环境声音量' }).fill('18')
  await sceneButton('晨光森林').click()
  await see('林间风声')
  await click('关闭环境声')
  await checkScene('forest', true)
  await sceneButton('日落海边').click()
  await checkScene('sea', !!dynamic)
  await page.setViewportSize({ width: 320, height: 680 })
  for (const name of ['雨天自习室', '晨光森林', '日落海边']) {
    await sceneButton(name).click()
    await page.waitForTimeout(580)
    const rect = await page.locator('.scene-tabs').evaluate((el) => ({
      width: el.clientWidth,
      scroll: el.scrollWidth,
      left: el.getBoundingClientRect().left,
    }))
    assert.ok(rect.left >= 0 && rect.scroll <= rect.width + 1, JSON.stringify(rect))
    await shot('small-' + name)
  }
  await page.setViewportSize({ width: 1440, height: 960 })
  await click('月下静湖')
  await page.waitForTimeout(900)
  await shot('moon')
  await landscape.getByRole('button', { name: '暂停', exact: true }).click()
  const frozen = await landscape.getByRole('timer').getAttribute('aria-label')
  await sceneButton('雨天自习室').click()
  await click('开启环境声')
  await see('已静音')
  await click('月下静湖')
  await click('关闭环境声')
  assert.equal(await landscape.getByRole('timer').getAttribute('aria-label'), frozen)
  await page.setViewportSize({ width: 390, height: 800 })
  await shot('focus-mobile')
  await page.keyboard.press('Escape')
  await landscape.waitFor({ state: 'detached' })
  await see('继续计时')
  await click('进入风景')
  await landscape.getByRole('button', { name: '继续计时', exact: true }).click()
  await click('退出风景')
  await click('结束计时')
  await see('开始专注')
  await page.getByRole('switch').click()
  await click('开始专注')
  await see('结束计时')
  assert.equal(await landscape.count(), 0)
  await click('结束计时')
  await see('开始专注')
  await page.setViewportSize({ width: 1440, height: 960 })
  await go('knowledge')
  await click('新建知识库')
  await page.getByPlaceholder('知识库名称').fill('408 · 数据结构')
  await page.locator('dialog').getByRole('button', { name: '新建知识库' }).click()
  await see('改名')
  await click('关闭弹窗')
  await click('粘贴正文')
  await page.getByPlaceholder('资料名称').fill('树的遍历')
  await page.getByPlaceholder('粘贴可检索的资料正文').fill('先序遍历先访问根节点，再访问左子树和右子树。')
  await click('保存资料')
  await see('树的遍历')
  const question = page.getByPlaceholder(/向课件提问/)
  await question.fill('请问，')
  await click('语音输入')
  await click('开始听写')
  assert.equal(await draft.inputValue(), '请解释先序遍历')
  await click('停止听写')
  assert.equal(await question.inputValue(), '请问，')
  assert.equal(await page.getByRole('button', { name: '提问', exact: true }).isDisabled(), true)
  await question.press('Control+Enter')
  assert.equal(await page.locator('.turn').count(), 0)
  await draft.fill('二叉树先序遍历的访问顺序是什么？')
  await page.locator('.toast').waitFor({ state: 'hidden' })
  await page.getByRole('button', { name: '确认填入' }).hover()
  assert.notEqual(
    await page.locator('.vc-accept').evaluate((el) => getComputedStyle(el).backgroundColor),
    'rgb(255, 255, 255)',
  )
  await shot('speech')
  await page.setViewportSize({ width: 375, height: 812 })
  await draft.scrollIntoViewIfNeeded()
  await shot('speech-mobile')
  await click('确认填入')
  assert.equal(await question.inputValue(), '请问，二叉树先序遍历的访问顺序是什么？')
  assert.equal(await page.locator('.turn').count(), 0)
  await click('提问')
  await see('摘录到笔记')
  await click('摘录到笔记')
  await page.locator('.note-pane .dictate-btn').click()
  await click('开始听写')
  await click('关闭侧栏')
  await click('侧栏笔记')
  assert.equal(await draft.isEditable(), true)
  await draft.fill('手动校对的摘录')
  await click('确认填入')
  assert.match(await page.getByPlaceholder(/输入笔记/).inputValue(), /手动校对的摘录/)
  await click('保存笔记')
  await see('笔记已保存')
  await go('bottles')
  await click('记录成果')
  await click('语音输入')
  await click('开始听写')
  await click('取消听写')
  assert.equal(await page.getByPlaceholder(/今天学会/).inputValue(), '')
  await click('取消编辑')
  assert.deepEqual(errors, [])
  console.log('PASS: scenes, timer continuity, voice review and cancellation, notes and knowledge')
} catch (e) {
  await shot('scene-failure')
  console.error(errors, (await page.locator('body').innerText()).slice(-450))
  throw e
} finally {
  await browser.close()
  app.close()
}
