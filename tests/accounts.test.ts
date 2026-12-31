import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { existsSync, mkdtempSync, readFileSync, rmSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createCenter } from '../server/center.ts'

test('account migration, access control, user isolation, session expiry after password change, restart', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'trail-account-'))
  const slug = JSON.parse(readFileSync('modules.json', 'utf8')).find(
    (m: { enabled: boolean }) => m.enabled,
  ).slug
  mkdirSync(join(dir, slug))
  writeFileSync(join(dir, slug, 'legacy.sqlite'), '')
  async function start() {
    const app = await createCenter({ data: dir })
    app.listen(0, '127.0.0.1')
    await once(app, 'listening')
    const addr = app.address()
    assert(addr && typeof addr !== 'string')
    const root = 'http://127.0.0.1:' + addr.port
    return {
      request: (path: string, cookie = '', body?: object, expected = '') =>
        fetch(root + path, {
          method: body ? 'POST' : 'GET',
          body: JSON.stringify(body),
          headers: { 'X-Pace': '1', 'Content-Type': 'application/json', cookie, 'X-Account': expected },
        }),
      async close() {
        app.close()
        await once(app, 'close')
      },
    }
  }
  let app = await start()
  t.after(async () => {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const call = (action: string, cookie = '', body?: object, expected = '') =>
    app.request('/api/v1/' + action, cookie, body, expected)
  const cookie = async (value: Promise<Response>) => {
    const response = await value
    assert.equal(response.status, 200)
    return response.headers.get('set-cookie')!.split(';')[0]
  }
  const original = { username: 'Alice', password: 'test-first-123' }
  assert.equal((await call('center')).status, 401)
  assert.equal((await app.request('/' + slug + '/')).status, 401)
  const alice = await cookie(call('register', '', original))
  assert.equal(existsSync(join(dir, '首次认领码.txt')), false)
  assert.equal((await call('session', alice)).status, 200)
  assert.equal((await call('register', '', { ...original, username: 'alice' })).status, 409)
  const center = async (key: string) => (await call('center', key)).json()
  const info = await center(alice)
  assert.equal('secret' in info.account, false)
  const minutes = info.modules[0].minutes === 40 ? 45 : 40
  const change = { slug, minutes, revision: info.modules[0].revision }
  assert.equal((await call('minutes', alice, change)).status, 200)
  assert.equal(
    (await call('profile', alice, { nickname: '测试昵称', goal: '按时复习', avatar: 3 })).status,
    200,
  )
  const bob = await cookie(call('register', '', { username: '用户乙', password: 'test-second-123' }))
  assert.equal((await call('minutes', bob, change, info.account.id)).status, 401)
  assert.equal((await center(bob)).modules[0].minutes, info.modules[0].minutes)
  assert.equal((await center(bob)).account.goal, '')
  const other = await cookie(call('login', '', original))
  const password = 'new-password-123'
  assert.equal((await call('password', alice, { old: 'invalid', password })).status, 400)
  const fresh = await cookie(call('password', alice, { old: original.password, password }))
  for (const key of [alice, other]) assert.equal((await call('center', key)).status, 401)
  assert.equal((await call('login', '', original)).status, 401)
  await app.close()
  app = await start()
  assert.equal((await center(fresh)).account.nickname, '测试昵称')
  assert.equal((await center(fresh)).modules[0].minutes, minutes)
  assert.equal((await center(bob)).account.username, '用户乙')
  assert.equal((await call('logout', fresh, {})).status, 200)
  assert.equal((await call('center', fresh)).status, 401)
  const again = await cookie(call('login', '', { username: 'alice', password }))
  assert.equal((await center(again)).account.avatar, 3)
})
