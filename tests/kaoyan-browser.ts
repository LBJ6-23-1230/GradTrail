import { registerBrowser } from './signin.ts'
import { chromium } from 'playwright'
import { once } from 'node:events'
import { mkdirSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createCenter } from '../server/center.ts'
import { strToU8, zipSync } from 'fflate'
import { dateKey } from '../modules/kaoyan/types.ts'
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
page.setDefaultTimeout(5200)
mkdirSync('.work/ky', { recursive: true })
const errors: string[] = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (e) => {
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
const file = (name: string, buffer: Buffer, mimeType = 'application/octet-stream') => ({
  name,
  buffer,
  mimeType,
})
const word = (path: string) =>
  Buffer.from(zipSync({ [path]: strToU8('<doc><p><t>知识点：图的遍历。</t></p></doc>') }))
try {
  await page.goto(site)
  await page.locator('.module.violet').waitFor()
  assert.equal(await page.locator('.module').count(), 1)
  await shot('home')
  await page.locator('.module.violet').click()
  await see('开始打卡')
  const png = await shot('study')
  await click('开始打卡')
  await page.locator('.punch button').first().filter({ hasText: /开始 / }).waitFor()
  await click('结束打卡')
  await page.locator('.punch button').last().filter({ hasText: /结束 / }).waitFor()
  await go('calendar')
  const [ical] = await Promise.all([page.waitForEvent('download'), click('导出日历')])
  assert.match(
    readFileSync(await ical.path(), 'utf8'),
    /^BEGIN:VCALENDAR[\s\S]+考研打卡 开始 \d\d:\d\d 结束 \d\d:\d\d/,
  )
  await go('focus')
  await click('正计时')
  await click('开始专注')
  await see('暂停')
  await page.waitForTimeout(1080)
  await page.getByRole('dialog', { name: '沉浸专注' }).getByRole('button', { name: '暂停' }).click()
  await see('继续计时')
  await page.reload()
  await click('继续计时')
  await see('暂停')
  await click('结束计时')
  await see('开始专注')
  await go('stats')
  await page
    .getByLabel('导入时长文件')
    .setInputFiles(
      file('time.csv', Buffer.from('日期,项目,时长(分钟)\n' + dateKey() + ',数据结构,45'), 'text/csv'),
    )
  await click('确认导入')
  await page.locator('dialog').filter({ hasText: '确认导入' }).waitFor({ state: 'detached' })
  await see('数据结构')
  const sheet = Buffer.from(
    zipSync({
      'xl/worksheets/sheet1.xml': strToU8(
        '<worksheet><sheetData><row><c r="A1"><t>日期</t></c><c r="B1"><t>项目</t></c><c r="C1"><t>时长</t></c></row><row><c r="A2"><t>' +
          dateKey() +
          '</t></c><c r="B2"><t>概率论</t></c><c r="C2"><v>15</v></c></row></sheetData></worksheet>',
      ),
    }),
  )
  await page.getByLabel('导入时长文件').setInputFiles(file('study.xlsx', sheet))
  await click('确认导入')
  await page.locator('dialog').filter({ hasText: '确认导入' }).waitFor({ state: 'detached' })
  await see('概率论')
  await go('home')
  // CSV and Excel total 60 minutes, plus the short stopwatch session above.
  const progress = await page.getByLabel('今日学习进度').evaluate((el) => (el as HTMLProgressElement).position)
  assert.ok(progress >= 0.5 && progress < 0.51, 'expected half of the 120 minute goal, got ' + progress)
  await go('bottles')
  await click('记录成果')
  await page.getByPlaceholder(/今天学会/).fill('掌握了二叉树的三种遍历。')
  await page.getByLabel('插入图片').setInputFiles(file('笔记.png', png, 'image/png'))
  await page.getByLabel('添加附件').setInputFiles(file('练习.txt', Buffer.from('postorder'), 'text/plain'))
  await click('存入漂流瓶')
  await see('掌握了二叉树')
  await page.reload()
  await page.waitForFunction(() => document.querySelector<HTMLImageElement>('.prose img')?.naturalWidth)
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('.files a').filter({ hasText: '练习.txt' }).first().click(),
  ])
  assert.equal(readFileSync(await dl.path(), 'utf8'), 'postorder')
  const other = await browser.newContext()
  const signup = await other.request.post(site+'/api/v1/register',{
    headers:{'X-Pace':'1'},data:{username:'other-user',password:'test-only-5678'}
  })
  assert.equal(signup.status(),200)
  const image=await page.locator('.prose img').first().evaluate(el=>(el as HTMLImageElement).src)
  assert.equal((await other.request.get(image)).status(),404)
  const isolated=await other.request.get(site+'/kaoyan/api/state',{headers:{'X-Pace':'1'}})
  assert.deepEqual((await isolated.json()).bottles,[])
  await other.close()
  await shot('bottle')
  await go('knowledge')
  await click('新建知识库')
  await page.getByPlaceholder('知识库名称').fill('408 · 数据结构')
  await page.locator('dialog').getByRole('button', { name: '新建知识库' }).click()
  await see('改名')
  await click('关闭弹窗')
  const material =
    '二叉树的先序遍历先访问根节点，再遍历左子树和右子树。中序遍历先遍历左子树，再访问根节点，最后遍历右子树。后序遍历在左右子树都遍历完毕之后访问根节点。层序遍历使用队列，逐层访问节点。'
  const add = async (name: string, buffer: Buffer) => {
    await page.getByLabel('上传课件').setInputFiles(file(name, buffer))
    await page.locator('.doc').filter({ hasText: name }).waitFor()
  }
  await add('二叉树.txt', Buffer.from(material))
  await page.getByPlaceholder(/向课件提问/).fill('先序遍历')
  await click('提问')
  await see('摘录到笔记')
  await click('总结')
  await page.getByRole('button', { name: '摘录到笔记' }).nth(1).waitFor()
  await click('出题自测')
  await see('提交自测')
  for (const q of await page.locator('.quiz').all()) await q.locator('input').first().check()
  await click('提交自测')
  await see('答对')
  await click('摘录到笔记')
  await page.getByPlaceholder('笔记标题').fill('二叉树遍历')
  await click('保存笔记')
  await see('笔记已保存')
  await page.locator('.toast').waitFor({ state: 'hidden', timeout: 7000 })
  await shot('knowledge')
  await page.reload()
  await see('答对')
  await add('图论.docx', word('word/document.xml'))
  await add('课件.pptx', word('ppt/slides/slide1.xml'))
  const doc = await browser.newPage()
  await doc.setContent('<p>Binary trees have at most two children per node.</p>')
  await add('trees.pdf', await doc.pdf())
  await doc.close()
  await page.goto(site + '/#/library')
  await page.locator('.lesson.violet').first().click()
  await see('答对')
  assert.ok(page.url().includes('#/knowledge/'))
  await go('notes')
  await see('二叉树遍历')
  await click('编辑')
  await page.getByPlaceholder(/输入笔记/).fill('修改了笔记')
  page.once('dialog', async (dialog) => {
    await dialog.dismiss()
  })
  await page.goto(site + '/kaoyan/#/focus')
  await page.waitForURL('**/#/notes')
  assert.equal(await page.getByPlaceholder(/输入笔记/).inputValue(), '修改了笔记')
  await click('保存笔记')
  await see('笔记已保存')
  await page.goto(site + '/#/report')
  await see('课件自测')
  await shot('report')
  await page.goto(site + '/#/plan')
  await see('考研专注')
  await shot('plan')
  for (const width of [390, 320, 900, 1280]) {
    await page.setViewportSize({ width, height: 820 })
    for (const path of [
      'home',
      'calendar',
      'stats',
      'bottles',
      'focus',
      'knowledge',
      'notes',
      'settings',
      'center',
    ]) {
      if (path === 'center') {
        await page.goto(site)
        await page.locator('.module').first().waitFor()
      } else await go(path)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      if (overflow > 1) errors.push(path + ' at ' + width + ' overflows by ' + overflow)
      if (width === 390) await shot('mobile-' + path)
    }
  }
  assert.deepEqual(errors, [])
  console.log('PASS: center, timer, imports, journal, attachments, knowledge, notes, PDF/Office, layouts')
} catch (e) {
  await shot('failure')
  console.error(errors, (await page.locator('body').innerText()).slice(-700))
  throw e
} finally {
  await browser.close()
  app.close()
}
