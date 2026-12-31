import { createServer, type IncomingMessage } from 'node:http'
import { createReadStream, statSync } from 'node:fs'
import { join, extname } from 'node:path'
import { z } from 'zod'
import type { Context, Plugin } from '../../shared/contract.ts'
import { shift } from '../../shared/learning.ts'
import { Store, Invalid } from './server/store.ts'
import { segments, totals, span } from './types.ts'
async function body(req: IncomingMessage) {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 45 * 1024 * 1024) throw new Invalid('单次上传过大，请分次保存。')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}
export function mount({ root, directory, base }: Context): Plugin {
  const store = new Store(directory)
  const server = createServer(async (req, res) => {
    const send = (v: unknown, status = 200) =>
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(v))
    try {
      const path = new URL(req.url || '/', 'http://localhost').pathname.slice(base.length)
      if (!path) return res.writeHead(308, { Location: base + '/' }).end()
      if (path.startsWith('/api/')) {
        if (req.headers['x-pace'] !== '1') return send({ error: '请从研径打开。' }, 403)
        if (path === '/api/state' && req.method === 'GET') return send(store.boot())
        if (path === '/api/action' && req.method === 'POST') {
          await store.dispatch(await body(req))
          return send(store.boot())
        }
        if (path.startsWith('/api/text/')) return send({ text: store.text(path.slice(10)) })
        return send({}, 404)
      }
      if (req.method !== 'GET') return send({}, 405)
      if (path.startsWith('/files/')) {
        const f = store.db.prepare('SELECT * FROM files WHERE id=?').get(path.slice(7))
        if (!f) return send({}, 404)
        res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox")
        res.setHeader(
          'Content-Disposition',
          (String(f.type).startsWith('image/') ? 'inline' : 'attachment') +
            "; filename*=UTF-8''" +
            encodeURIComponent(String(f.name)).replaceAll("'", '%27'),
        )
        res.writeHead(200, { 'Content-Type': String(f.type) })
        res.end(f.body)
        return
      }
      const file = path === '/' ? 'index.html' : path.slice(1)
      const mime: Record<string, string> = {
        '.html': 'text/html',
        '.js': 'text/javascript',
        '.mjs': 'text/javascript',
        '.css': 'text/css',
        '.svg': 'image/svg+xml',
        '.png': 'image/png',
        '.wasm': 'application/wasm',
        '.bcmap': 'application/octet-stream',
        '.ttf': 'font/ttf',
        '.pfb': 'application/octet-stream',
      }
      if (
        !/^(?:assets\/|cmaps\/|fonts\/)?[a-zA-Z0-9._-]+$/.test(file) ||
        !mime[extname(file)] ||
        !statSync(join(root, file), { throwIfNoEntry: false })?.isFile()
      )
        return send({}, 404)
      res.writeHead(200, { 'Content-Type': mime[extname(file)] })
      createReadStream(join(root, file))
        .on('error', () => res.destroy())
        .pipe(res)
    } catch (e) {
      return e instanceof Invalid
        ? send({ error: e.message }, e.status)
        : e instanceof z.ZodError
          ? send({ error: '请检查日期、时长及文字长度。' }, 400)
          : send({ error: '操作未完成，请检查文件和存储空间。' }, 500)
    }
  })
  server.on('close', () => store.db.close())
  return {
    id: 'pace.kaoyan',
    server,
    snapshot(today) {
      const s = store.load()
      const summary = totals(s.timer ? s.logs.concat(segments(s.timer, Date.now())) : s.logs)
      for (const d of Object.keys(s.checks)) if (!summary.has(d)) summary.set(d, 0)
      const calendar = Array.from({ length: 7 }, (_, i) => {
        const date = shift(today, i),
          ms = summary.get(date) || 0
        const tasks = [
          {
            title: '每日打卡',
            route: 'calendar',
            skill: 'check',
            minutes: 0,
            detail: '开始或结束学习时打卡',
            done: !!s.checks[date],
          },
          {
            title: '考研专注',
            route: 'focus',
            skill: 'focus',
            minutes: ms >= s.goal * 60000 ? s.goal : Math.ceil((s.goal * 60000 - ms) / 60000),
            detail: '今日累计 ' + span(ms),
            done: ms >= s.goal * 60000,
          },
          {
            title: '记录学习成果',
            route: 'bottles',
            skill: 'bottle',
            minutes: 3,
            detail: '装入今天的漂流瓶',
            done: s.bottles.some((b) => b.day === date),
          },
        ]
        return { date, tasks }
      })
      const first = calendar[0].tasks
      const quizzes = s.libs
        .flatMap((l) => l.turns.filter((t) => t.quiz).map((t) => ({ lib: l.name, t })))
        .sort((a, b) => b.t.time - a.t.time)
      const completed = quizzes.filter(({ t }) => t.picks)
      const marked = completed.flatMap(({ t }) => t.quiz!.map((q, i) => t.picks![i] === q.correct))
      const errors = completed.find(({ t }) => t.quiz!.some((q, i) => t.picks![i] !== q.correct))
      const pending = quizzes.find(({ t }) => !t.picks)
      const skills = [
        {
          id: 'course-quiz',
          name: '课件自测',
          attempts: completed.length,
          accuracy: marked.length ? Math.round((100 * marked.filter(Boolean).length) / marked.length) : null,
        },
      ]
      const lessons = quizzes.map(({ lib, t }) => ({
        title: lib.slice(0, 100) + ' · ' + t.question.slice(0, 60),
        category: new Date(t.time).toLocaleString('zh-CN'),
        subtitle:
          t.quiz!.length +
          ' 道题 · ' +
          (t.picks ? '答对 ' + t.quiz!.filter((q, i) => q.correct === t.picks![i]).length + ' 道' : '待作答'),
        route: 'knowledge/' + t.id,
        skill: 'course-quiz',
        minutes: t.quiz!.length * 2,
        done: !!t.picks,
      }))
      const suggestion = pending
        ? {
            title: '完成自测',
            text: '还有一份「' + pending.lib + '」自测未提交，先闭卷作答。',
            route: 'knowledge/' + pending.t.id,
          }
        : errors
          ? {
              title: '错题复盘',
              text: '回到「' + errors.lib + '」核对解析和课件原文，再把易错点记入笔记。',
              route: 'knowledge/' + errors.t.id,
            }
          : undefined
      return {
        skills,
        lessons,
        revision: s.revision,
        goal: '',
        exam: s.exam,
        minutes: s.goal,
        links: {
          home: 'home',
          settings: 'settings',
          progress: 'stats',
          calendar: 'calendar',
          focus: 'focus',
          library: 'knowledge',
          notes: 'notes',
          bottles: 'bottles',
        },
        today: {
          seconds: Math.floor((summary.get(today) || 0) / 1000),
          completed: first.filter((t) => t.done).length,
          total: first.length,
        },
        calendar,
        history: [...summary].map(([day, ms]) => ({ day, seconds: Math.floor(ms / 1000) })),
        advice: suggestion || {
          title: '主动回忆',
          text: s.libs.length
            ? '从本周课件出一组题，先作答再查看解析。'
            : '建一个知识库，放入第一份复习资料。',
          route: 'knowledge',
        },
      }
    },
    setMinutes(minutes, revision) {
      store.transaction((s) => {
        s.goal = minutes
      }, revision)
    },
  }
}
