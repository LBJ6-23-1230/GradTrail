import { DatabaseSync } from 'node:sqlite'
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { ServerResponse } from 'node:http'
import { z } from 'zod'

const lifetime = 7 * 86400
const digest = (text: string) => createHash('sha256').update(text).digest('hex')
const loginName = z
  .string()
  .trim()
  .min(3)
  .max(32)
  .regex(/^[\p{L}\p{N}_.-]+$/u)
  .toLowerCase()
const password = z
  .string()
  .min(8)
  .max(128)
  .refine((value) => value.trim().length >= 8)
const details = z.object({
  nickname: z.string().trim().min(1).max(24),
  avatar: z.int().min(0).max(5),
  goal: z.string().trim().max(100),
})
type User = z.infer<typeof details> & {
  id: string
  username: string
  created: number
  owner: number
  secret: string
}
export class AccountError extends Error {
  status: number
  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}
function derive(value: string, salt = randomBytes(16).toString('hex')) {
  return new Promise<string>((resolve, reject) =>
    scrypt(value, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (err, key) => {
      if (err) reject(err)
      else resolve(salt + ':' + key.toString('hex'))
    }),
  )
}
async function matches(value: string, secret?: string) {
  const computed = await derive(value, secret?.split(':')[0])
  return !!secret && timingSafeEqual(Buffer.from(computed), Buffer.from(secret))
}
export function profile({ id, username, created, nickname, avatar, goal }: User) {
  return { id, username, created, nickname, avatar, goal }
}
export function accounts(directory: string, cookie: string, slugs: string[]) {
  const memory = directory === ':memory:'
  if (!memory) mkdirSync(directory, { recursive: true })
  const db = new DatabaseSync(memory ? directory : join(directory, 'accounts.sqlite'))
  db.exec(`
    CREATE TABLE IF NOT EXISTS users(
      id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL, secret TEXT NOT NULL,
      created INTEGER NOT NULL, nickname TEXT NOT NULL, goal TEXT NOT NULL DEFAULT '',
      avatar INTEGER NOT NULL DEFAULT 0, owner INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS first_user ON users(owner) WHERE owner = 1;
    CREATE TABLE IF NOT EXISTS sessions(
      token TEXT PRIMARY KEY, userId TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_by_user ON sessions(userId);
  `)
  const first = () => !db.prepare('SELECT 1 FROM users LIMIT 1').get()
  const legacy =
    !memory &&
    first() &&
    slugs.some((slug) => {
      const folder = join(directory, slug)
      return existsSync(folder) && readdirSync(folder).some((file) => file.endsWith('.sqlite'))
    })
  function identify(token: string) {
    return db
      .prepare(
        'SELECT users.* FROM users JOIN sessions ON users.id=sessions.userId WHERE token=? AND expires>?',
      )
      .get(digest(token), Date.now()) as User | undefined
  }
  function issue(res: ServerResponse, key = '') {
    res.setHeader(
      'Set-Cookie',
      cookie + '=' + key + '; Max-Age=' + (key ? lifetime : 0) + '; HttpOnly; Path=/; SameSite=Strict',
    )
  }
  const attempts: number[] = []
  function limit() {
    while (attempts.length && attempts[0] < Date.now() - 60000) attempts.shift()
    if (attempts.length >= 15) throw new AccountError('尝试次数过多，请一分钟后重试。', 429)
    attempts.push(Date.now())
  }
  function transaction(operation: () => void) {
    db.exec('BEGIN IMMEDIATE')
    try {
      operation()
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  async function change(action: string, input: unknown, token: string, res: ServerResponse) {
    const current = identify(token)
    if (action === 'logout') {
      db.prepare('DELETE FROM sessions WHERE token=?').run(digest(token))
      issue(res)
      return
    }
    if (action === 'profile' || action === 'password') {
      if (!current) throw new AccountError('请重新登录', 401)
      if (action === 'profile') {
        const { nickname, goal, avatar } = details.parse(input)
        db.prepare('UPDATE users SET nickname=?, goal=?, avatar=? WHERE id=?').run(
          nickname,
          goal,
          avatar,
          current.id,
        )
        return
      }
      limit()
      const info = z.object({ old: z.string().max(128), password }).parse(input)
      if (!(await matches(info.old, current.secret))) throw new AccountError('当前密码不正确')
      if (info.old === info.password) throw new AccountError('新密码需要与当前密码不同')
      const secret = await derive(info.password)
      const key = randomBytes(32).toString('hex')
      transaction(() => {
        if (identify(token)?.secret !== current.secret)
          throw new AccountError('登录状态已改变，请重新登录', 401)
        db.prepare('UPDATE users SET secret=? WHERE id=?').run(secret, current.id)
        db.prepare('DELETE FROM sessions WHERE userId=?').run(current.id)
        saveSession(key, current.id)
      })
      issue(res, key)
      return
    }
    limit()
    const fields = z.object({ username: loginName, password }).safeParse(input)
    if (!fields.success)
      throw new AccountError('用户名需 3–32 位，可用中英文、数字、点、短横线和下划线。密码需 8–128 位。')
    const data = fields.data
    const key = randomBytes(32).toString('hex')
    if (action === 'register') {
      const id = randomUUID()
      const secret = await derive(data.password)
      transaction(() => {
        const initial = first()
        const inserted = db
          .prepare(
            'INSERT OR IGNORE INTO users(id,username,secret,created,nickname,owner) VALUES(?,?,?,?,?,?)',
          )
          .run(
            id,
            data.username,
            secret,
            Date.now(),
            Array.from(data.username).slice(0, 12).join(''),
            Number(initial),
          )
        if (!inserted.changes) throw new AccountError('该用户名已被使用，请换一个。', 409)
        saveSession(key, id)
      })
    } else {
      const user = db.prepare('SELECT * FROM users WHERE username=?').get(data.username) as User | undefined
      if (!(await matches(data.password, user?.secret)) || !user)
        throw new AccountError('用户名或密码不正确', 401)
      transaction(() => {
        if (!db.prepare('SELECT 1 FROM users WHERE id=? AND secret=?').get(user.id, user.secret))
          throw new AccountError('密码已更新，请重新登录', 401)
        saveSession(key, user.id)
      })
    }
    issue(res, key)
    function saveSession(value: string, id: string) {
      db.prepare('DELETE FROM sessions WHERE expires<=? OR token=?').run(Date.now(), digest(token))
      db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(value), id, Date.now() + lifetime * 1000)
    }
  }
  return {
    identify,
    change,
    close: () => db.close(),
    setup: () => ({
      initial: first(),
      legacy: legacy && first(),
    }),
  }
}
