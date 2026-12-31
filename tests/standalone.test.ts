import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createCenter } from '../server/center.ts'
test('研径独立登录、汇总与目标同步', async (t) => {
  const app = await createCenter({ data: ':memory:' })
  app.listen(0, '127.0.0.1')
  await once(app, 'listening')
  t.after(() => {
    app.close()
  })
  const a = app.address()
  assert(a && typeof a !== 'string')
  const url = 'http://127.0.0.1:' + a.port
  const headers = { 'X-Pace': '1', 'Content-Type': 'application/json', cookie: '' }
  const send = (path: string, value?: object) =>
    fetch(url + path, {
      headers,
      method: value ? 'POST' : 'GET',
      body: value ? JSON.stringify(value) : undefined,
    })
  assert.equal((await send('/kaoyan/api/state')).status, 401)
  const r = await send('/api/v1/register', { username:'tester', password:'testing-123' })
  headers.cookie = r.headers.get('set-cookie')!.split(';')[0]
  assert.match(headers.cookie, /^yanyuSession=/)
  const summary = await (await send('/api/v1/center')).json()
  assert.deepEqual(
    summary.modules.map((m: { slug: string }) => m.slug),
    ['kaoyan'],
  )
  assert.equal((await send('/api/v1/minutes', { slug: 'kaoyan', revision: 0, minutes: 360 })).status, 200)
  assert.equal((await (await send('/kaoyan/api/state')).json()).goal, 360)
  await send('/api/v1/logout', {})
  assert.equal((await send('/kaoyan/api/state')).status, 401)
})
