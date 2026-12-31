import { useScenery } from './Scenery.tsx'
import { useState } from 'react'
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Play,
  Pause,
  Square,
  Check,
  Trash2,
  Plus,
  Upload,
  Download,
  Timer,
  PenLine,
  Clock3,
  BookOpen,
  Sun,
  Sunset,
  Edit3,
  Target,
} from 'lucide-react'
import { activeTime, clock, segments, span, totals } from '../types.ts'
import { dateLabel, Empty, Modal, nameOf, shortcut, useRoom } from './context.tsx'
import { download, importSheet, type ImportRow } from './files.ts'

const shift = (d: string, days: number) =>
  new Date(Date.parse(d) + days * 86400000).toISOString().slice(0, 10)
const hhmm = (n: number) => new Date(n).toTimeString().slice(0, 5)
const colors = ['#745ac7', '#3183b9', '#d18448', '#319a86', '#c75b74']
function useReport() {
  const { data: s, now } = useRoom()
  const logs = s.timer ? s.logs.concat(segments(s.timer, now)) : s.logs
  const days = totals(logs)
  const today = days.get(s.today) || 0
  return { logs, days, today }
}
export function Punch() {
  const { data: s, run, busy } = useRoom()
  const c = s.checks[s.today] || {}
  return (
    <div className="punch">
      {(['start', 'end'] as const).map((type, i) => {
        const Icon = c[type] ? Check : i ? Sunset : Sun
        return (
          <button
            key={type}
            className={c[type] ? 'soft' : 'plain'}
            disabled={busy || !!c[type]}
            onClick={() => run('check', { type }, '已记录到打卡日历')}
          >
            <Icon size={16} />
            {i ? '结束' : '开始'}
            {c[type] ? ' ' + hhmm(c[type]!) : '打卡'}
          </button>
        )
      })}
    </div>
  )
}
export function Dashboard() {
  const { data: s, select } = useRoom()
  const { today, days } = useReport()
  const remaining = s.exam ? Math.round((Date.parse(s.exam) - Date.parse(s.today)) / 86400000) : 0
  let streak = 0
  for (let d = s.checks[s.today] ? s.today : shift(s.today, -1); s.checks[d]; d = shift(d, -1)) streak++
  const week = Array.from({ length: 7 }, (_, i) => days.get(shift(s.today, -i)) || 0).reduce(
    (x, y) => x + y,
    0,
  )
  return (
    <div className="stack">
      <section className="hero">
        <div>
          <div className="inline">
            <CalendarDays size={16} />
            {s.today}　星期{'日一二三四五六'[new Date(s.today + 'T12:00').getDay()]}
          </div>
          <h1>
            {s.exam && remaining >= 0
              ? remaining === 0
                ? '今天是考试日'
                : '距离考研还有 ' + remaining + ' 天'
              : '今日学习'}
          </h1>
          <p>
            已学 <b>{span(today)}</b>　/　目标 {s.goal} 分钟
          </p>
          <progress aria-label="今日学习进度" max={Math.max(1, s.goal * 60_000)} value={today} />
        </div>
        <Punch />
      </section>
      <div className="quick">
        {[
          [Timer, '专注计时', s.timer ? '计时进行中' : '近七天 ' + span(week), 'focus'],
          [CalendarDays, '打卡日历', '连续打卡 ' + streak + ' 天', 'calendar'],
          [BookOpen, '知识库', s.libs.length + ' 个知识库', 'knowledge'],
          [PenLine, '我的笔记', s.notes.length + ' 篇笔记', 'notes'],
        ].map(([Icon, name, stat, page]: any) => (
          <a className="panel" key={page} href={'#/' + page}>
            <i>
              <Icon />
            </i>
            <div>
              <b>{name}</b>
              <small>{stat}</small>
            </div>
            <ChevronRight size={16} />
          </a>
        ))}
      </div>
      <div className="columns">
        <Focus compact />
        <Calendar compact />
      </div>
      <section className="panel stack">
        <div className="between">
          <h2>今天的漂流瓶</h2>
          <a className="link" href="#/bottles" onClick={() => select(s.today)}>
            记录成果 →
          </a>
        </div>
        {s.bottles.filter((b) => b.day === s.today).length ? (
          s.bottles
            .filter((b) => b.day === s.today)
            .slice(0, 3)
            .map((b) => (
              <a key={b.id} onClick={() => select(s.today)} href="#/bottles">
                {b.title} · {b.files.length} 个附件
              </a>
            ))
        ) : (
          <p>把今天做过的题、整理的知识点和想留给自己的话装进瓶子。</p>
        )}
      </section>
    </div>
  )
}
export function Focus({ compact = false }: { compact?: boolean }) {
  const { data: s, now, run, busy } = useRoom()
  const t = s.timer
  const scene = useScenery(t)
  const [project, pick] = useState(t?.project || s.projects[0].id),
    [countdown, mode] = useState(t ? !!t.limit : true),
    [mins, duration] = useState(t?.limit ? t.limit / 60000 : 25),
    [manage, edit] = useState(false)
  const elapsed = t ? activeTime(t, now) : 0
  const limit = t ? t.limit : countdown ? mins * 60000 : 0
  const left = limit ? Math.max(0, limit - elapsed) : elapsed
  const selected = t?.project || s.projects.find((p) => p.id === project)?.id || s.projects[0].id
  const { today } = useReport()
  const view = (
    <section className="panel stack timer">
      {scene.modal}
      <div className="between">
        <h2>专注计时</h2>
        <button className="link" onClick={() => edit(true)}>
          <Edit3 size={14} />
          管理项目
        </button>
      </div>
      <div className="tabs">
        {['倒计时', '正计时'].map((label, i) => (
          <button key={label} disabled={!!t} className={!!limit === !i ? 'on' : ''} onClick={() => mode(!i)}>
            {label}
          </button>
        ))}
      </div>
      <div
        className="dial"
        style={{
          background:
            'conic-gradient(var(--green) ' +
            (limit ? Math.min(100, (elapsed / limit) * 100) : (elapsed % 3600000) / 36000) +
            '%, #ece8fb 0)',
        }}
      >
        <div>
          <span>{nameOf(s.projects, selected)}</span>
          <strong>{clock(left)}</strong>
          <small>{t ? (t.start ? '专注中' : '已暂停') : '准备开始'}</small>
        </div>
      </div>
      <div className="row center">
        <select aria-label="学习项目" disabled={!!t} value={selected} onChange={(e) => pick(e.target.value)}>
          {s.projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        {!t && countdown && (
          <label className="inline">
            <input
              aria-label="倒计时分钟"
              className="short"
              type="number"
              min={1}
              max={1440}
              value={mins || ''}
              onChange={(e) => duration(Number(e.target.value))}
            />
            分钟
          </label>
        )}
      </div>
      {!t && countdown && (
        <div className="row center">
          {[15, 25, 45, 60].map((n) => (
            <button className={n === mins ? 'pill active' : 'pill'} key={n} onClick={() => duration(n)}>
              {n} 分
            </button>
          ))}
        </div>
      )}
      <div className="row center">
        {t ? (
          <>
            <button
              className="primary"
              disabled={busy}
              onClick={() => run(t.start ? 'pause' : 'resume', { id: t.id })}
            >
              {t.start ? <Pause size={17} /> : <Play size={17} />}
              {t.start ? '暂停' : '继续计时'}
            </button>
            <button className="soft" disabled={busy} onClick={() => run('stop', { id: t.id }, '专注已结算')}>
              <Square size={14} />
              结束计时
            </button>
          </>
        ) : (
          <button
            className="primary"
            disabled={busy || (countdown && (!Number.isInteger(mins) || mins < 1 || mins > 1440))}
            onClick={async () => {
              const next = await run('start', { project: selected, minutes: countdown ? mins : 0 })
              if (next?.timer) scene.started(next.timer.id)
            }}
          >
            <Play size={16} fill="currentColor" />
            开始专注
          </button>
        )}
      </div>
      <div className="between">
        <small>今日累计 {span(today)}</small>
        {shortcut('时长统计与导入', 'stats')}
      </div>
      {scene.picker}
      {manage && <Manage kind="project" created={pick} close={() => edit(false)} />}
    </section>
  )
  return compact ? (
    view
  ) : (
    <div className="columns">
      {view}
      <aside className="stack">
        <section className="panel stack">
          <h2>今日打卡</h2>
          <Punch />
          <p>计时和打卡可以分开使用。正计时在关闭页面后继续，离开前可暂停。倒计时到点自动停止。</p>
          <p>按本机时间在零点分开结算。页面关闭时，下一次打开会按实际起止时间补算。</p>
        </section>
        <DaySummary day={s.today} />
      </aside>
    </div>
  )
}
export function Manage({
  kind,
  close,
  created,
}: {
  created?: (id: string) => void
  kind: 'project' | 'group' | 'library'
  close: () => void
}) {
  const { data: s, run, busy } = useRoom()
  const all = kind === 'project' ? s.projects : kind === 'library' ? s.libs : s.groups
  const [id, edit] = useState(''),
    [name, set] = useState('')
  const noun = kind === 'project' ? '项目' : kind === 'library' ? '知识库' : '分组'
  return (
    <Modal title={'管理' + noun} close={close}>
      <form
        className="row"
        onSubmit={async (e) => {
          e.preventDefault()
          const result = await run(kind, { id, name }, noun + '已保存')
          if (result) {
            if (!id && created)
              created(
                (kind === 'library' ? result.libs : kind === 'group' ? result.groups : result.projects).at(
                  -1,
                )!.id,
              )
            set('')
            edit('')
          }
        }}
      >
        <input
          placeholder={noun + '名称'}
          maxLength={80}
          required
          value={name}
          onChange={(e) => set(e.target.value)}
        />
        <button disabled={busy} className="primary">
          {id ? '保存' : '新建' + noun}
        </button>
      </form>
      {all.map((p) => (
        <div key={p.id} className="between line">
          <b>{p.name}</b>
          <div className="inline">
            <button
              className="link"
              onClick={() => {
                edit(p.id)
                set(p.name)
              }}
            >
              改名
            </button>
            {p.id !== 'inbox' && (
              <button
                className="icon"
                disabled={busy}
                aria-label={'删除' + p.name}
                onClick={() => {
                  if (
                    confirm(
                      '确认删除「' +
                        p.name +
                        '」？' +
                        (kind === 'library'
                          ? '其中课件和对话将一起删除。'
                          : kind === 'group'
                            ? '笔记将移至收集箱。'
                            : ''),
                    )
                  )
                    run('delete', { kind, id: p.id, lib: p.id })
                }}
              >
                <Trash2 size={15} />
              </button>
            )}
          </div>
        </div>
      ))}
    </Modal>
  )
}
function exportCalendar(s: ReturnType<typeof useRoom>['data']) {
  const events = Object.entries(s.checks).map(([day, c]) =>
    [
      'BEGIN:VEVENT',
      'UID:' + day + '-pace@local',
      'DTSTAMP:' + new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z',
      'DTSTART;VALUE=DATE:' + day.replaceAll('-', ''),
      'DTEND;VALUE=DATE:' + shift(day, 1).replaceAll('-', ''),
      'SUMMARY:考研打卡 ' + (c.start ? '开始 ' + hhmm(c.start) : '') + (c.end ? ' 结束 ' + hhmm(c.end) : ''),
      'END:VEVENT',
    ].join('\r\n'),
  )
  download(
    '考研打卡.ics',
    ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pace//Study//CN', ...events, 'END:VCALENDAR', ''].join(
      '\r\n',
    ),
    'text/calendar',
  )
}
export function Calendar({ compact = false }: { compact?: boolean }) {
  const { data: s, selected, select } = useRoom()
  const [month, change] = useState(selected.slice(0, 7))
  const first = month + '-01'
  const start = shift(first, -((new Date(first + 'T12:00').getDay() + 6) % 7))
  const { days } = useReport()
  const n = Object.keys(s.checks).filter((k) => k.startsWith(month)).length
  const calendar = (
    <section className="panel stack calendar">
      <div className="between">
        <h2>打卡日历</h2>
        <div className="inline">
          <button className="icon" aria-label="上个月" onClick={() => change(shift(first, -1).slice(0, 7))}>
            <ChevronLeft />
          </button>
          <b>{month.replace('-', ' 年 ')} 月</b>
          <button className="icon" aria-label="下个月" onClick={() => change(shift(first, 32).slice(0, 7))}>
            <ChevronRight />
          </button>
        </div>
      </div>
      <div className="month">
        {[...'一二三四五六日'].map((x) => (
          <small key={x}>{x}</small>
        ))}
        {Array.from({ length: 42 }, (_, i) => {
          const d = shift(start, i)
          return (
            <button
              key={d}
              aria-label={d}
              disabled={d > s.today}
              className={
                (d === selected ? 'chosen ' : '') +
                (d.startsWith(month) ? '' : 'out ') +
                (d === s.today ? 'current' : '')
              }
              onClick={() => {
                select(d)
                change(d.slice(0, 7))
              }}
            >
              {Number(d.slice(-2))}
              <span>
                {s.checks[d] && <i />}
                {s.bottles.some((b) => b.day === d) && <i className="yellow" />}
                {days.has(d) && <i className="teal" />}
              </span>
            </button>
          )
        })}
      </div>
      <div className="between">
        <small className="inline">
          <i />
          打卡 <i className="yellow" />
          漂流瓶 <i className="teal" />
          学习
        </small>
        <button
          className="link"
          onClick={() => {
            select(s.today)
            change(s.today.slice(0, 7))
          }}
        >
          今天
        </button>
      </div>
      <div className="between">
        <b>本月已打卡 {n} 天</b>
        {compact ? (
          shortcut(dateLabel(selected) + ' 详情', 'calendar')
        ) : (
          <button className="link" onClick={() => exportCalendar(s)}>
            <Download size={14} />
            导出日历
          </button>
        )}
      </div>
    </section>
  )
  return compact ? (
    calendar
  ) : (
    <div className="columns">
      {calendar}
      <aside className="stack">
        {selected === s.today && (
          <div className="panel">
            <Punch />
          </div>
        )}
        <DaySummary day={selected} />
        <section className="panel stack">
          <h2>当日漂流瓶</h2>
          {s.bottles
            .filter((b) => b.day === selected)
            .map((b) => (
              <p key={b.id}>{b.title}</p>
            ))}
          {shortcut('打开这一天的瓶子', 'bottles')}
        </section>
      </aside>
    </div>
  )
}
function DaySummary({ day }: { day: string }) {
  const { data: s } = useRoom()
  const { days, logs } = useReport()
  const check = s.checks[day]
  return (
    <section className="panel stack">
      <div className="between">
        <h2>{dateLabel(day)}</h2>
        <b>{span(days.get(day) || 0)}</b>
      </div>
      <p>
        开始打卡　{check?.start ? hhmm(check.start) : '—'}　　结束打卡　{check?.end ? hhmm(check.end) : '—'}
      </p>
      {s.projects.map((p, i) => {
        const ms = logs.filter((l) => l.day === day && l.project === p.id).reduce((n, l) => n + l.ms, 0)
        return ms ? (
          <div key={p.id} className="between">
            <span>{p.name}</span>
            <progress style={{ accentColor: colors[i % 5] }} max={days.get(day)} value={ms} />
            <small>{span(ms)}</small>
          </div>
        ) : null
      })}
      {shortcut('查看每日明细', 'stats')}
    </section>
  )
}
export function Stats() {
  const { data: s, selected: d, select, run, notify, busy } = useRoom()
  const { days, logs } = useReport()
  const [rows, preview] = useState<ImportRow[]>([]),
    [issues, warn] = useState<string[]>([]),
    [manual, edit] = useState(false)
  const dates = Array.from({ length: 7 }, (_, i) => shift(d, i - 6))
  const detail = logs.filter((l) => l.day === d).reverse()
  const max = Math.max(1, ...dates.map((day) => days.get(day) || 0))
  return (
    <div className="stack">
      <div className="between wrap">
        <input
          type="date"
          max={s.today}
          value={d}
          onChange={(e) => {
            if (e.target.value && e.target.value <= s.today) select(e.target.value)
          }}
        />
        <div className="row">
          <button className="soft" onClick={() => edit(true)}>
            <Plus size={16} />
            补录时长
          </button>
          <label className="primary">
            <Upload size={16} />
            导入时长
            <input
              hidden
              type="file"
              aria-label="导入时长文件"
              accept=".csv,.tsv,.xlsx"
              onChange={async (e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (!file) return
                try {
                  const parsed = await importSheet(file, s.today)
                  preview(parsed.result)
                  warn(parsed.issues)
                  if (!parsed.result.length && !parsed.issues.length) notify('未找到记录。')
                } catch (e: any) {
                  notify(e.message)
                }
              }}
            />
          </label>
        </div>
      </div>
      <div className="columns">
        <section className="panel stack">
          <div className="between">
            <h2>近七天学习时长</h2>
            <b>{span(dates.reduce((n, k) => n + (days.get(k) || 0), 0))}</b>
          </div>
          <div className="chart">
            {dates.map((day) => (
              <button key={day} title={day + ' ' + span(days.get(day) || 0)} onClick={() => select(day)}>
                <small>{Math.floor((days.get(day) || 0) / 60000)}m</small>
                <i style={{ height: 4 + (112 * (days.get(day) || 0)) / max }} />
                <small>{day.slice(5)}</small>
              </button>
            ))}
          </div>
        </section>
        <DaySummary day={d} />
      </div>
      <section className="panel stack">
        <div className="between">
          <h2>时长明细</h2>
          <button
            className="link"
            onClick={() =>
              download('考研时长模板.csv', '日期,项目,时长(分钟)\r\n' + s.today + ',数学,45\r\n', 'text/csv')
            }
          >
            <Download size={14} />
            下载模板
          </button>
        </div>
        <p>
          从番茄 ToDo 等工具导出 CSV、TSV 或 XLSX，按模板整理第一张表。数字默认分钟，也支持 01:25:00 或
          1小时25分钟。每日零点结算，导入数据按表内日期计入。
        </p>
        {!detail.length && <Empty>这一天还没有学习记录。</Empty>}
        {detail.map((l) => (
          <div className="between line" key={l.id}>
            <div>
              <b>{nameOf(s.projects, l.project)}</b>
              <small>
                {l.source} {l.source === '导入' ? '' : l.stamp}
              </small>
            </div>
            <div className="inline">
              <Clock3 size={14} />
              {clock(l.ms)}
              {!l.id.startsWith(s.timer?.id || '!') && (
                <button
                  className="icon"
                  aria-label="删除时长"
                  onClick={() => confirm('确认删除这条时长？') && run('delete', { kind: 'log', id: l.id })}
                >
                  <Trash2 size={15} />
                </button>
              )}
            </div>
          </div>
        ))}
      </section>
      {manual && (
        <Modal title="补录学习时长" close={() => edit(false)}>
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault()
              const f = new FormData(e.currentTarget)
              if (
                await run(
                  'import',
                  {
                    rows: [
                      {
                        day: f.get('day'),
                        project: f.get('project'),
                        ms: Number(f.get('minutes')) * 60000,
                        stamp: '',
                        source: '补录',
                      },
                    ],
                  },
                  '已补录',
                )
              ) {
                select(String(f.get('day')))
                edit(false)
              }
            }}
          >
            <label>
              学习日期
              <input required name="day" type="date" max={s.today} defaultValue={d} />
            </label>
            <label>
              项目
              <select name="project">
                {s.projects.map((p) => (
                  <option key={p.id}>{p.name}</option>
                ))}
              </select>
            </label>
            <label>
              时长（分钟）
              <input required name="minutes" type="number" min={1} max={1440} defaultValue={25} />
            </label>
            <button className="primary" disabled={busy}>
              确认补录
            </button>
          </form>
        </Modal>
      )}
      {(rows.length > 0 || issues.length > 0) && (
        <Modal
          title="确认导入"
          close={() => {
            preview([])
            warn([])
          }}
        >
          <p>
            {rows.length} 条可导入，共 {span(rows.reduce((n, l) => n + l.ms, 0))}
            。相同日期、项目、时长与开始时间（或同类记录序号）的重复导入会跳过。
          </p>
          {issues.length > 0 && (
            <p>
              将跳过 {issues.length} 条无效数据 · {issues.slice(0, 10).join('、')}
            </p>
          )}
          {rows.slice(0, 15).map((r, i) => (
            <p key={i}>
              {r.day}　{r.project}　{span(r.ms)}
            </p>
          ))}
          {rows.length > 15 && <p>仅预览前 15 条。</p>}
          <button
            className="primary"
            disabled={busy || !rows.length || rows.length > 3000}
            onClick={async () => {
              if (await run('import', { rows }, '导入完成')) {
                select(rows[0].day)
                warn([])
                preview([])
              }
            }}
          >
            确认导入
          </button>
        </Modal>
      )}
    </div>
  )
}
export function Settings() {
  const { data: s, run, busy } = useRoom()
  return (
    <div className="columns">
      <section className="panel stack">
        <h2 className="inline">
          <Target />
          备考目标
        </h2>
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault()
            const f = new FormData(e.currentTarget)
            await run('goal', { minutes: Number(f.get('minutes')), exam: f.get('exam') }, '学习目标已保存')
          }}
        >
          <label>
            初试日期（选填）
            <input type="date" name="exam" defaultValue={s.exam} />
          </label>
          <label>
            每日目标（分钟）
            <input type="number" name="minutes" required min={5} max={1440} defaultValue={s.goal} />
          </label>
          <button disabled={busy} className="primary">
            保存目标
          </button>
        </form>
        <p>本机零点结算。切换时区后已保存的日期不变。关闭窗口前记得暂停正计时。</p>
      </section>
      <aside className="stack">
        <section className="panel stack">
          <h2>考研资料备份</h2>
          <p>
            打卡、学习时长、漂流瓶原件、笔记、课件与历史保存在本机。停止研径后，复制整个数据目录（默认
            data）即可备份全部账号和学习资料。请妥善保管。
          </p>
          <button className="soft" onClick={() => exportCalendar(s)}>
            <Download size={16} />
            导出打卡日历
          </button>
          {shortcut('配置知识库模型', 'knowledge')}
        </section>
      </aside>
    </div>
  )
}
