import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { readFileSync, statSync, createReadStream } from 'node:fs'
import { resolve, join, extname } from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { accounts, AccountError, profile } from './accounts.ts'
import { z } from 'zod'
import { registry, snapshot, type Plugin, type Registration, type Module } from '../shared/contract.ts'

const project = fileURLToPath(new URL('../', import.meta.url))
const types: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
}
function json(res: ServerResponse, body: unknown, code = 200) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(body))
}
async function read(req: IncomingMessage) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw Error()
  let size = 0
  const parts: Buffer[] = []
  for await (const part of req) {
    size += part.length
    if (size > 4096) throw Error()
    parts.push(part)
  }
  return JSON.parse(Buffer.concat(parts).toString('utf8'))
}
export type Options = { data?: string; config?: unknown }
export async function createCenter({ data = join(project, 'data'), config }: Options = {}) {
  const definitions = registry
    .parse(config ?? JSON.parse(readFileSync(join(project, 'modules.json'), 'utf8')))
    .filter((m) => m.enabled)
  const auth = accounts(
    data,
    'yanyuSession',
    definitions.map((def) => def.slug),
  )
  async function mount(data: string) {
    const mounted = new Map<string, { def: Registration; plugin: Plugin }>()
    const failed: string[] = []
    for (const def of definitions) {
      try {
        const folder = join(project, 'modules', def.slug)
        const adapter = await import(pathToFileURL(join(folder, 'center.ts')).href)
        const root = join(folder, 'dist')
        if (
          def.build &&
          !statSync(join(root, 'index.html'), { throwIfNoEntry: false })?.isFile() &&
          data !== ':memory:'
        )
          throw Error('请先构建模块')
        const plugin: Plugin = await adapter.mount({
          root,
          base: '/' + def.slug,
          directory: data === ':memory:' ? data : resolve(data, def.slug),
        })
        if (plugin.id !== def.id) {
          plugin.server.emit('close')
          throw Error('模块 ID 不匹配')
        }
        mounted.set(def.slug, { def, plugin })
      } catch (e) {
        console.error(def.id, '加载失败', e instanceof Error ? e.message : '')
        failed.push(def.name)
      }
    }
    if (!mounted.size) throw Error('没有可用的学习模块')
    return { mounted, failed }
  }
  // On a fresh install, avoid creating a legacy archive before anyone signs up.
  const pending = auth.setup().initial && !auth.setup().legacy && data !== ':memory:'
  const original = await mount(pending ? ':memory:' : data).catch((error) => {
    auth.close()
    throw error
  })
  const workspaces = new Map<string, ReturnType<typeof mount>>()
  const moduleNames = new Set(definitions.map((def) => def.slug))
  function workspace(user: { id: string; owner: number }) {
    if (user.owner && !pending) return original
    let ready = workspaces.get(user.id)
    if (!ready) {
      ready = mount(user.owner || data === ':memory:' ? data : join(data, 'users', user.id))
      workspaces.set(user.id, ready)
      ready.catch(() => workspaces.delete(user.id))
    }
    return ready
  }
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    )
    const host = req.headers.host
    const addr = server.address()
    if (
      !addr ||
      typeof addr === 'string' ||
      !['127.0.0.1:' + addr.port, 'localhost:' + addr.port].includes(host ?? '')
    )
      return json(res, { error: '仅限本机访问' }, 403)
    const url = new URL(req.url ?? '/', 'http://' + host)
    const path = url.pathname,
      post = req.method === 'POST'
    const api = path.startsWith('/api/')
    if (
      url.host !== host ||
      (req.headers['sec-fetch-site'] === 'cross-site' && (api || post)) ||
      (req.headers.origin && req.headers.origin !== 'http://' + host) ||
      ((api || post) && req.headers['x-pace'] !== '1')
    )
      return json(res, { error: '来源不匹配' }, 403)
    const token = req.headers.cookie?.match(/(?:^|;\s*)yanyuSession=([a-f0-9]{64})/)?.[1] ?? ''

    const offset = Number(req.headers['x-offset'])
    const today = new Date(
      Date.now() -
        (Number.isInteger(offset) && Math.abs(offset) <= 840 ? offset : new Date().getTimezoneOffset()) *
          60000,
    )
      .toISOString()
      .slice(0, 10)
    try {
      if (path === '/health')
        return json(res, { status: original.failed.length ? 'degraded' : 'ok', version: 1 })
      const user = auth.identify(token)
      const expected = req.headers['x-account']
      if (expected && expected !== user?.id) return json(res, { error: '登录状态已改变，请刷新。' }, 401)
      if (path === '/api/v1/session' && req.method === 'GET')
        return json(
          res,
          user ? { user: profile(user), owner: !!user.owner } : { user: null, ...auth.setup() },
        )
      const action = /^\/api\/v1\/(login|register|logout|profile|password)$/.exec(path)?.[1]
      if (action && post) {
        await auth.change(action, await read(req), token, res)
        return json(res, { ok: true })
      }
      const key = path.split('/')[1]
      if ((api || moduleNames.has(key)) && !user) {
        if (moduleNames.has(key) && req.headers['sec-fetch-dest'] === 'document') {
          res.writeHead(302, { Location: '/' })
          res.end()
          return
        }
        return json(res, { error: '请先登录' }, 401)
      }
      const { mounted, failed } = user && (api || moduleNames.has(key)) ? await workspace(user) : original
      const entry = mounted.get(key)
      if (entry) {
        entry.plugin.server.emit('request', req, res)
        return
      }
      if (path === '/api/v1/minutes' && post) {
        const { slug, minutes, revision } = z
          .object({ slug: z.string(), minutes: z.int().min(5).max(1440), revision: z.int().nonnegative() })
          .parse(await read(req))
        const plugin = mounted.get(slug)?.plugin
        if (minutes > (mounted.get(slug)?.def.maxMinutes ?? 240))
          return json(res, { error: '每日时长超出范围' }, 400)
        if (!plugin?.setMinutes) return json(res, { error: '该模块不支持调整时间' }, 400)
        try {
          plugin.setMinutes(minutes, revision, today)
        } catch {
          return json(res, { error: '档案已变化，请刷新后重试' }, 409)
        }
        return json(res, { ok: true })
      }
      if (!['GET', 'HEAD'].includes(req.method ?? '')) return json(res, { error: '方法不支持' }, 405)
      if (path === '/api/v1/modules')
        return json(res, {
          version: 1,
          modules: [...mounted.values()].map(({ def }) => ({ ...def, base: '/' + def.slug + '/' })),
          failed,
        })
      if (path === '/api/v1/center') {
        const modules: Module[] = [],
          errors = [...failed]
        for (const { def, plugin } of mounted.values()) {
          try {
            const value = snapshot.parse(plugin.snapshot(today))
            if (value.calendar[0].date !== today) throw Error()
            modules.push({ ...def, ...value, adjustable: !!plugin.setMinutes })
          } catch (e) {
            console.warn('学情读取失败', def.id, e instanceof Error ? e.name : '')
            errors.push(def.name)
          }
        }
        return json(res, {
          version: 1,
          today,
          modules,
          failed: errors,
          protected: true,
          account: profile(user!),
        })
      }
      const file = path === '/' ? 'index.html' : path.slice(1)
      const mime = types[extname(file)]
      if (!/^(assets\/)?[a-z0-9_.-]+$/i.test(file) || !mime) return json(res, { error: '未找到' }, 404)
      const target =
        file === 'welcome.png'
          ? join(project, 'modules', 'kaoyan', 'dist', 'alpine.png')
          : join(project, 'dist', file)
      if (!statSync(target, { throwIfNoEntry: false })?.isFile())
        return json(res, { error: '请先执行 npm run build' }, 404)
      res.setHeader('Content-Type', mime + '; charset=utf-8')
      createReadStream(target)
        .on('error', () => res.destroy())
        .pipe(res)
    } catch (e) {
      if (e instanceof AccountError) return json(res, { error: e.message }, e.status)
      json(res, { error: '操作未完成，请检查输入' }, 400)
    }
  })
  server.once('close', () => {
    auth.close()
    function shutdown(space: typeof original) {
      for (const { plugin } of space.mounted.values()) plugin.server.emit('close')
    }
    shutdown(original)
    for (const space of workspaces.values()) space.then(shutdown, () => {})
  })
  return server
}
