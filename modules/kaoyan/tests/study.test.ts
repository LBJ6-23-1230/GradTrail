import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { Store } from '../server/store.ts'
import { parseRows } from '../src/files.ts'
import { totals, segments } from '../types.ts'
const time = new Date(2026, 4, 5, 23, 59, 30).getTime()
function room(t: TestContext) {
  const db = new Store(':memory:')
  t.after(() => db.db.close())
  const doIt = (action: string, value: object = {}, at = time) =>
    db.dispatch({ action, revision: db.raw().revision, value }, at)
  return { db, doIt, project: db.raw().projects[0].id }
}
test('independent check-ins, once per day and safe against stale tabs', async (t) => {
  const { db, doIt } = room(t)
  await doIt('check', { type: 'end' })
  await assert.rejects(doIt('check', { type: 'end' }), /已完成/)
  await assert.rejects(
    db.dispatch({ action: 'goal', revision: 0, value: { exam: '', minutes: 50 } }, time),
    /更新/,
  )
  await doIt('check', { type: 'start' }, time + 30000)
  assert.deepEqual(db.raw().checks, { '2026-05-05': { end: time }, '2026-05-06': { start: time + 30000 } })
})
test('stopwatch split at local midnight excludes pause and prevents double starts', async (t) => {
  const { db, doIt, project } = room(t)
  await doIt('start', { project, minutes: 0 })
  const id = db.raw().timer!.id
  await assert.rejects(doIt('start', { project, minutes: 1 }))
  assert.deepEqual(
    segments(db.raw().timer!, time + 45000).map((l) => l.ms),
    [30000, 15000],
  )
  await doIt('pause', { id }, time + 45000)
  await doIt('resume', { id }, time + 105000)
  await doIt('stop', { id }, time + 110000)
  assert.deepEqual(
    [...totals(db.raw().logs)],
    [
      ['2026-05-05', 30000],
      ['2026-05-06', 20000],
    ],
  )
  await assert.rejects(doIt('stop', { id }))
})
test('late countdown settlement caps elapsed time once even after the app is closed', async (t) => {
  const { db, doIt, project } = room(t)
  await doIt('start', { project, minutes: 1 })
  assert.equal(db.load(time + 120000).timer, null)
  assert.deepEqual(
    db.load(time + 240000).logs.map((l) => l.ms),
    [30000, 30000],
  )
})
test('CSV and spreadsheet rows accept common Chinese units, reject bad dates and split overnight sessions', () => {
  const { result, issues } = parseRows(
    [
      ['日期', '任务', '专注时长', '开始时间'],
      ['2026/05/04', '英语', '01:30:00', '23:45'],
      ['2026-02-30', '英语', '1'],
      ['2026-05-04', '政治', '1小时2分3秒'],
      ['2026年5月5日', '数学', '25'],
      ['2026-05-06', '数学', '50'],
    ],
    '2026-05-05',
  )
  assert.deepEqual(
    result.map((r) => [r.day, r.ms / 1000]),
    [
      ['2026-05-04', 900],
      ['2026-05-05', 4500],
      ['2026-05-04', 3723],
      ['2026-05-05', 1500],
    ],
  )
  assert.equal(issues.length, 2)
})
test('import preserves repeated sessions in one sheet and skips re-uploads even when reordered', async (t) => {
  const { db, doIt } = room(t)
  const rows = [
    ['2026-05-04', '英语', '30'],
    ['2026-05-04', '数学', '45'],
    ['2026-05-04', '英语', '30'],
  ]
  const read = () => parseRows([['日期', '项目', '时长'], ...rows], '2026-05-05').result
  await doIt('import', { rows: read() })
  rows.unshift(['2026-05-05', '概率论', '22'])
  await doIt('import', { rows: read() })
  await assert.rejects(doIt('import', { rows: read() }), /已导入/)
  assert.equal(db.raw().logs.length, 4)
  assert.equal(db.raw().projects.length, 5)
})
test('journal edits roll back together with their attachments', async (t) => {
  const { db, doIt } = room(t)
  const upload = { id: randomUUID(), name: '图.png', data: Buffer.from('user text').toString('base64') }
  const data = {
    kind: 'bottles',
    day: '2026-05-01',
    group: '',
    source: '',
    text: '课后作业',
    title: '',
    keep: [],
    uploads: [upload],
    id: '',
  }
  await doIt('journal', data)
  const { id, files } = db.raw().bottles[0]
  assert.equal(files[0].image, false)
  await assert.rejects(doIt('journal', { ...data, id, uploads: [{ ...upload, data: '' }] }))
  assert.equal(db.db.prepare('SELECT * FROM files').all().length, 1)
  await doIt('delete', { kind: 'bottles', id })
  assert.equal(db.db.prepare('SELECT * FROM files').all().length, 0)
})
test('removing a group preserves notes and their titles', async (t) => {
  const { db, doIt } = room(t)
  await doIt('group', { name: '专业课' })
  const group = db.raw().groups[1].id
  await doIt('journal', {
    kind: 'notes',
    day: '2026-05-01',
    group,
    source: '',
    text: '复习',
    title: '遍历',
    keep: [],
    uploads: [],
    id: '',
  })
  await doIt('delete', { kind: 'group', id: group })
  assert.equal(db.raw().notes[0].group, 'inbox')
  assert.equal(db.raw().notes[0].title, '遍历')
})
test('model opt-in, scoped material, stored quiz grading and access change require fresh consent', async (t) => {
  const { db, doIt } = room(t)
  const secret = 'private-test-key'
  const mock = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(String(url), 'https://model.invalid/v1/chat/completions')
    assert.equal((init.headers as Record<string, string>).Authorization, 'Bearer ' + secret)
    assert.ok(String(init.body).includes('先序遍历'))
    assert.ok(!String(init.body).includes('隐藏内容'))
    return Response.json({
      choices: [
        {
          message: {
            content: JSON.stringify([
              {
                question: '首先访问？',
                options: ['根', '左', '右', '无'],
                correct: 0,
                why: '先序遍历先访问根 [1]',
              },
            ]),
          },
        },
      ],
    })
  })
  await doIt('library', { name: '专业课' })
  const lib = db.raw().libs[0].id
  await doIt('doc', { lib, name: '课件一', text: '先序遍历首先访问根节点。' })
  await doIt('doc', { lib, name: '课件二', text: '隐藏内容' })
  const doc = db.raw().libs[0].docs[0].id
  await doIt('configure', { name: 'mock', url: 'https://model.invalid/v1', key: secret })
  assert.ok(!JSON.stringify(db.boot(time)).includes(secret))
  const input = { lib, doc, mode: 'quiz', question: '', cloud: true, providerId: db.boot(time).providerId }
  await doIt('ask', { ...input, mode: 'summary', cloud: false })
  assert.equal(mock.mock.callCount(), 0)
  await doIt('ask', input)
  const id = db.raw().libs[0].turns[1].id
  await doIt('grade', { lib, id, picks: [0] })
  await assert.rejects(doIt('grade', { lib, id, picks: [2] }))
  await doIt('delete', { kind: 'doc', lib, id: doc })
  assert.equal(db.text(doc), '')
  assert.ok(db.raw().libs[0].turns[1].refs[0].text.includes('先序遍历'))
  await doIt('forget')
  await assert.rejects(doIt('ask', { ...input, doc: '' }), /变更/)
  assert.equal(mock.mock.callCount(), 1)
})
