import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import {
  dateKey,
  segments,
  activeTime,
  type State,
  type Attachment,
  type Boot,
  type RecordItem,
  type Log,
} from '../types.ts'
import { answer, endpoint, environment, retrieve, type Endpoint } from './knowledge.ts'
const uuid = () => randomUUID()
const id = z.string().min(1).max(90)
const title = z.string().trim().min(1).max(100)
const day = z.iso.date()
const file = z.object({ id: z.uuid(), name: z.string().min(1).max(220), data: z.string().max(35000000) })
const entry = z.object({
  day,
  project: title,
  ms: z.int().min(1000).max(86400000),
  stamp: z.string().max(100),
  source: z.enum(['补录', '导入']),
})
export class Invalid extends Error {
  status: number
  constructor(text: string, status = 400) {
    super(text)
    this.status = status
  }
}
function check(v: unknown, msg: string): asserts v {
  if (!v) throw new Invalid(msg)
}
function seed(): State {
  return {
    revision: 0,
    goal: 120,
    exam: '',
    projects: ['数学', '英语', '政治', '专业课'].map((name) => ({ id: uuid(), name })),
    timer: null,
    logs: [],
    checks: {},
    bottles: [],
    notes: [],
    groups: [{ id: 'inbox', name: '收集箱' }],
    libs: [],
  }
}
export class Store {
  db: DatabaseSync
  model?: Endpoint
  providerId = uuid() as string
  constructor(directory: string) {
    if (directory !== ':memory:') mkdirSync(directory, { recursive: true })
    this.db = new DatabaseSync(directory === ':memory:' ? directory : join(directory, 'kaoyan.sqlite'))
    this.db.exec(
      'PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;CREATE TABLE IF NOT EXISTS learner(id INTEGER PRIMARY KEY,json TEXT);CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY,body BLOB,type TEXT,name TEXT);CREATE TABLE IF NOT EXISTS texts(id TEXT PRIMARY KEY,body TEXT)',
    )
    this.db.prepare('INSERT OR IGNORE INTO learner VALUES(1,?)').run(JSON.stringify(seed()))
  }
  raw(): State {
    return JSON.parse(String(this.db.prepare('SELECT json FROM learner WHERE id=1').get()!.json))
  }
  save(s: State) {
    s.revision++
    this.db.prepare('UPDATE learner SET json=? WHERE id=1').run(JSON.stringify(s))
  }
  transaction(fn: (s: State) => void, revision?: number) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const s = this.raw()
      if (revision != null && s.revision !== revision)
        throw new Invalid('另一页更新了档案，已刷新，请重新确认。', 409)
      fn(s)
      this.save(s)
      this.db.exec('COMMIT')
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
  }
  load(now = Date.now()) {
    const s = this.raw()
    if (s.timer?.limit && activeTime(s.timer, now) >= s.timer.limit) {
      this.transaction((data) => {
        if (data.timer) {
          data.logs.push(...segments(data.timer, now))
          data.timer = null
        }
      })
      return this.raw()
    }
    return s
  }
  boot(now = Date.now()): Boot {
    return {
      ...this.load(now),
      providerId: this.providerId,
      now,
      today: dateKey(new Date(now)),
      model: (this.model || environment())?.name || '',
      temporary: !!this.model,
    }
  }
  attachment(input: z.infer<typeof file>): Attachment {
    const body = Buffer.from(input.data, 'base64')
    check(body.length && body.length <= 25 * 1024 * 1024, '附件为空或大于 25 MB。')
    const head = body.subarray(0, 12).toString('hex')
    const type = head.startsWith('89504e470d0a1a0a')
      ? 'image/png'
      : head.startsWith('ffd8ff')
        ? 'image/jpeg'
        : head.startsWith('47494638')
          ? 'image/gif'
          : head.startsWith('52494646') && head.endsWith('57454250')
            ? 'image/webp'
            : 'application/octet-stream'
    check(!this.db.prepare('SELECT id FROM files WHERE id=?').get(input.id), '附件已保存，请勿重复提交。')
    this.db.prepare('INSERT INTO files VALUES(?,?,?,?)').run(input.id, body, type, input.name)
    return { id: input.id, name: input.name, size: body.length, image: type.startsWith('image/') }
  }
  remove(file?: Attachment) {
    if (file) this.db.prepare('DELETE FROM files WHERE id=?').run(file.id)
  }
  text(key: string) {
    return String(this.db.prepare('SELECT body FROM texts WHERE id=?').get(key)?.body || '')
  }
  async dispatch(payload: unknown, now = Date.now()) {
    const {
      action,
      revision,
      value: v,
    } = z
      .object({
        action: z.string(),
        revision: z.int().min(0),
        value: z.record(z.string(), z.unknown()).default({}),
      })
      .parse(payload)
    const today = dateKey(new Date(now))
    const state = this.load(now)
    if (action === 'configure') {
      const settings = z.object({ url: z.string().max(500), name: title, key: z.string().max(2000) }).parse(v)
      try {
        this.model = endpoint(settings.url, settings.name, settings.key)
        this.providerId = uuid()
      } catch {
        throw new Invalid('请使用 HTTPS 地址和密钥，或本机 HTTP 服务。')
      }
      return
    }
    if (action === 'forget') {
      this.model = undefined
      this.providerId = uuid()
      return
    }
    if (action === 'ask') {
      const input = z
        .object({
          lib: id,
          mode: z.enum(['ask', 'summary', 'quiz']),
          doc: z.string(),
          question: z.string().trim().max(3000),
          cloud: z.boolean(),
          providerId: z.string().optional(),
        })
        .parse(v)
      const lib = state.libs.find((l) => l.id === input.lib)
      check(lib, '请选择知识库。')
      check(input.mode !== 'ask' || input.question, '请填写问题。')
      const refs = retrieve(lib, input.question, input.mode, (k) => this.text(k), input.doc)
      check(refs.length, '请先上传能提取文字的课件。')
      check(!input.cloud || input.providerId === this.providerId, '模型配置已变更，请刷新并重新授权。')
      const provider = input.cloud ? this.model || environment() : undefined
      check(!input.cloud || provider, '请先配置模型。')
      let turn
      try {
        turn = await answer(lib, input.mode, input.question, refs, provider)
      } catch (e) {
        throw new Invalid((e as Error).message)
      }
      this.transaction((s) => {
        const current = s.libs.find((l) => l.id === input.lib)
        check(
          current && current.docs.map((d) => d.id).join() === lib.docs.map((d) => d.id).join(),
          '课件发生变动，请重新提问。',
        )
        current.turns.push(turn)
      })
      return
    }
    this.transaction((s) => {
      switch (action) {
        case 'goal': {
          const data = z
            .object({ minutes: z.int().min(5).max(1440), exam: z.union([z.literal(''), day]) })
            .parse(v)
          s.goal = data.minutes
          s.exam = data.exam
          break
        }
        case 'check': {
          const type = z.enum(['start', 'end']).parse(v.type)
          const row = (s.checks[today] ??= {})
          check(!row[type], '今天已完成这次打卡。')
          row[type] = now
          break
        }
        case 'project':
        case 'group':
        case 'library': {
          const name = title.parse(v.name)
          const all = action === 'project' ? s.projects : action === 'group' ? s.groups : s.libs
          check(!all.some((p) => p.id !== v.id && p.name === name), '名称已存在。')
          if (v.id) {
            const item = all.find((p) => p.id === v.id)
            check(item, '该项目不存在。')
            item.name = name
          } else if (action === 'library') s.libs.push({ name, id: uuid(), docs: [], turns: [] })
          else (action === 'project' ? s.projects : s.groups).push({ name, id: uuid() })
          break
        }
        case 'start': {
          check(!s.timer, '已有计时在进行。')
          const project = id.parse(v.project)
          check(
            s.projects.some((p) => p.id === project),
            '请先选择项目。',
          )
          const limit = z.int().min(0).max(1440).parse(v.minutes) * 60000
          s.timer = { id: uuid(), start: now, elapsed: 0, limit, project }
          break
        }
        case 'pause':
        case 'resume':
        case 'stop': {
          const t = s.timer
          check(t && t.id === v.id, '计时已结束，请刷新。')
          if (action === 'resume') {
            check(!t.start, '已恢复')
            t.start = now
          } else {
            if (t.start) {
              s.logs.push(...segments(t, now))
              t.elapsed = activeTime(t, now)
              t.start = 0
            }
            if (action === 'stop') s.timer = null
          }
          break
        }
        case 'import': {
          const rows = z.array(entry).min(1).max(3000).parse(v.rows)
          const keys = new Set(
            s.logs.filter((l) => l.source === '导入').map((l) => [l.day, l.project, l.ms, l.stamp].join('|')),
          )
          let added = 0
          for (const row of rows) {
            check(row.day <= today, '不能录入未来的学习时间。')
            let project = s.projects.find((p) => p.name === row.project)
            if (!project) {
              project = { id: uuid(), name: row.project }
              s.projects.push(project)
            }
            const item: Log = { ...row, id: uuid(), project: project.id }
            const key = [item.day, item.project, item.ms, item.stamp].join('|')
            if (item.source === '导入' && keys.has(key)) continue
            s.logs.push(item)
            keys.add(key)
            added++
          }
          check(added, '所有记录均已导入。')
          break
        }
        case 'journal': {
          const data = z
            .object({
              kind: z.enum(['notes', 'bottles']),
              id: z.string(),
              day,
              title: z.string().trim().max(140),
              text: z.string().max(150000),
              group: z.string(),
              source: z.string().max(400),
              keep: z.array(z.string()),
              uploads: z.array(file).max(20),
            })
            .parse(v)
          check(data.day <= today, '请选择今天或以前的日期。')
          if (data.kind === 'notes')
            check(
              s.groups.some((g) => g.id === data.group),
              '分组不存在。',
            )
          const rows = s[data.kind]
          const old = rows.find((r) => r.id === data.id)
          check(!data.id || old, '找不到之前的记录。')
          const files = old?.files.filter((f) => data.keep.includes(f.id)) || []
          for (const f of old?.files || []) if (!data.keep.includes(f.id)) this.remove(f)
          for (const f of data.uploads) files.push(this.attachment(f))
          check(files.length || data.text.trim(), '请写些内容或添加文件。')
          const saved: RecordItem = {
            id: old?.id || uuid(),
            title: data.title || files[0]?.name || data.text.slice(0, 28),
            day: data.day,
            text: data.text,
            updated: now,
            group: data.group,
            source: data.source,
            files,
          }
          if (old) rows.splice(rows.indexOf(old), 1)
          rows.unshift(saved)
          break
        }
        case 'doc': {
          const input = z
            .object({
              lib: id,
              name: title,
              text: z.string().trim().min(1).max(1200000),
              upload: file.optional(),
            })
            .parse(v)
          const lib = s.libs.find((l) => l.id === input.lib)
          check(lib, '找不到知识库。')
          const key = uuid()
          this.db.prepare('INSERT INTO texts VALUES(?,?)').run(key, input.text)
          lib.docs.push({
            id: key,
            name: input.name,
            characters: input.text.length,
            file: input.upload ? this.attachment(input.upload) : undefined,
          })
          break
        }
        case 'grade': {
          const t = s.libs.find((l) => l.id === v.lib)?.turns.find((t) => t.id === v.id)
          check(t?.quiz && !t.picks, '此题已提交或不存在。')
          t.picks = z.array(z.int().min(0).max(3)).length(t.quiz.length).parse(v.picks)
          break
        }
        case 'delete': {
          const target = id.parse(v.id)
          if (v.kind === 'log') {
            check(!s.timer || !target.startsWith(s.timer.id), '结束本次计时后才能删除。')
            s.logs = s.logs.filter((l) => l.id !== target)
          } else if (v.kind === 'notes' || v.kind === 'bottles') {
            const rows = s[v.kind]
            const item = rows.find((x) => x.id === target)
            check(item, '记录不存在。')
            item.files.forEach((f) => this.remove(f))
            rows.splice(rows.indexOf(item), 1)
          } else if (v.kind === 'group') {
            check(target !== 'inbox', '收集箱需保留。')
            s.groups = s.groups.filter((g) => g.id !== target)
            for (const n of s.notes) if (n.group === target) n.group = 'inbox'
          } else if (v.kind === 'project') {
            check(
              s.projects.length > 1 &&
                s.timer?.project !== target &&
                !s.logs.some((l) => l.project === target),
              '使用中的项目或最后一个项目可改名，不能删除。',
            )
            s.projects = s.projects.filter((p) => p.id !== target)
          } else {
            const lib = s.libs.find((l) => l.id === v.lib)
            check(lib, '找不到知识库。')
            if (v.kind === 'turn') {
              lib.turns = lib.turns.filter((t) => t.id !== target)
              break
            }
            check(v.kind === 'doc' || (v.kind === 'library' && target === lib.id), '删除项目无效。')
            for (const doc of lib.docs)
              if (v.kind === 'library' || doc.id === target) {
                this.remove(doc.file)
                this.db.prepare('DELETE FROM texts WHERE id=?').run(doc.id)
              }
            if (v.kind === 'library') s.libs = s.libs.filter((l) => l.id !== target)
            else lib.docs = lib.docs.filter((d) => d.id !== target)
          }
          break
        }
        default:
          throw new Invalid('未知操作。')
      }
    }, revision)
  }
}
