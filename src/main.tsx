import { Login, Profile, Avatar, Exit } from './Account.tsx'
import { accountFetch, identity } from '../shared/browser.ts'
import { useEffect, useState, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  LayoutGrid,
  CalendarDays,
  BookOpen,
  ChartNoAxesCombined,
  Settings2,
  Search,
  ArrowRight,
  ChevronRight,
  Clock3,
  Flame,
  Check,
  Sun,
  Headphones,
  Mic,
  PenLine,
  Layers3,
  NotebookPen,
  BookMarked,
  Sparkles,
  RotateCw,
  X,
  ArrowUpRight,
  Target,
  Timer,
  FolderOpen,
} from 'lucide-react'
import { queue, shift, metrics, href } from '../shared/learning.ts'
import type { Center, Module, Task } from '../shared/contract.ts'
import './style.css'
import './account.css'
const pages = [
  ['home', '学习总览', LayoutGrid],
  ['plan', '学习计划', CalendarDays],
  ['library', '自测库', BookOpen],
  ['report', '学情报告', ChartNoAxesCombined],
] as const
const icons: Record<string, typeof Sun> = {
  check: CalendarDays,
  focus: Timer,
  bottle: Layers3,
  listening: Headphones,
  reading: BookOpen,
  speaking: Mic,
  writing: PenLine,
  cards: Layers3,
  review: NotebookPen,
}
const weekdays = '日一二三四五六'
const dateOf = (s: string) => new Date(s + 'T12:00:00')
const weekday = (s: string) => weekdays[dateOf(s).getDay()]
const monthDay = (s: string) => Number(s.slice(5, 7)) + '月' + Number(s.slice(8)) + '日'
const time = (n: number) => (n && n < 60 ? n + ' 秒' : Math.floor(n / 60) + ' 分钟')
const count = (rows: Task[]) => rows.filter((t) => t.done).length
const duration = (rows: Task[]) => rows.reduce((n, t) => n + t.minutes, 0)
const idOf = (t: Task) => t.module.id + ':' + t.route
function route() {
  return location.hash.slice(2) || 'home'
}
async function request(endpoint: string, body?: unknown) {
  const r = await accountFetch('/api/v1/' + endpoint, {
    method: body ? 'POST' : 'GET',
    headers: {
      'X-Pace': '1',
      'Content-Type': 'application/json',
      'X-Offset': String(new Date().getTimezoneOffset()),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const result = await r.json()
  if (!r.ok) throw Object.assign(new Error(result.error || '读取失败'), { status: r.status })
  return result
}
function App() {
  const [data, set] = useState<Center>(),
    [page, show] = useState(route),
    [error, err] = useState(''),
    [query, search] = useState('')
  const [loading, wait] = useState(false),
    seq = useRef(0)
  async function refresh() {
    const key = ++seq.current
    wait(true)
    try {
      const value = await request('center')
      if (key === seq.current) {
        set(value)
        err('')
      }
    } catch (e: any) {
      if (key === seq.current) {
        err('暂时无法读取学习档案，请检查启动窗口。')
      }
    } finally {
      if (key === seq.current) wait(false)
    }
  }
  function find() {
    search('')
    location.hash = '/library'
    setTimeout(() => document.querySelector<HTMLInputElement>('#search')?.focus(), 60)
  }
  useEffect(() => {
    if (!identity?.user) return
    const hash = () => {
      show(route())
      window.scrollTo(0, 0)
      refresh()
    }
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        find()
      }
    }
    const reload = () => {
      if (!document.hidden) refresh()
    }
    addEventListener('hashchange', hash)
    addEventListener('keydown', onKey)
    addEventListener('pageshow', reload)
    document.addEventListener('visibilitychange', reload)
    const interval = setInterval(reload, 60000)
    refresh()
    return () => {
      clearInterval(interval)
      removeEventListener('hashchange', hash)
      removeEventListener('keydown', onKey)
      removeEventListener('pageshow', reload)
      document.removeEventListener('visibilitychange', reload)
    }
  }, [])
  const brand = (
    <a href="#/home" className="brand">
      <img src="/mark.svg" alt="" />
      研径<span>GradTrail</span>
    </a>
  )
  if (!identity?.user) return <Login brand={brand} description="考研研习室" />
  if (!data)
    return (
      <main className="splash">
        <div className="panel stack">
          {brand}
          {error ? (
            <>
              <p>{error}</p>
              <button onClick={refresh}>重新连接</button>
            </>
          ) : (
            '正在读取学习计划…'
          )}
        </div>
      </main>
    )
  const { modules, today } = data
  const rows = queue(modules, today)
  return (
    <>
      <header>
        <div className="wrap top">
          {brand}
          <nav>
            {pages.map(([id, name, I]) => (
              <a key={id} className={page === id ? 'active' : ''} href={'#/' + id} onClick={() => search('')}>
                <I size={18} />
                {name}
              </a>
            ))}
          </nav>
          <div className="tools">
            <button className="searchbutton" onClick={find} aria-label="搜索自测">
              <Search size={17} />
              <span>搜索自测</span>
              <kbd>Ctrl K</kbd>
            </button>
            <button className="icon" onClick={refresh} title="刷新进度" aria-label="刷新进度">
              <RotateCw size={18} className={loading ? 'rotate' : ''} />
            </button>
            <a
              className={'icon ' + (page === 'settings' ? 'active' : '')}
              href="#/settings"
              aria-label="研径设置"
              title="研径设置"
            >
              <Settings2 size={21} />
            </a>
            <a
              className="profile-link"
              aria-label="个人中心"
              title={data.account.nickname + ' · 个人中心'}
              href="#/profile"
            >
              <Avatar user={data.account} />
            </a>
          </div>
        </div>
      </header>
      <main className="wrap stack">
        {error && (
          <p role="alert" className="alert">
            {error}
          </p>
        )}
        {data.failed.length > 0 && (
          <p role="alert" className="alert">
            {data.failed.join('、')} 暂时无法加载，以下汇总仅含可用模块。
            <button onClick={refresh}>重试</button>
          </p>
        )}
        {page === 'profile' ? (
          <Profile data={data} refresh={refresh} />
        ) : page === 'settings' ? (
          <Settings data={data} refresh={refresh} />
        ) : !modules.length ? (
          <Empty text="暂无可用的学习模块，请检查启动窗口。" />
        ) : page === 'plan' ? (
          <Plan data={data} />
        ) : page === 'library' ? (
          <Library data={data} query={query} search={search} />
        ) : page === 'report' ? (
          <Report data={data} />
        ) : (
          <Home data={data} rows={rows} />
        )}
      </main>
    </>
  )
}
function Empty({ text }: { text: string }) {
  return <div className="empty">{text}</div>
}
function Tabs({
  modules,
  value,
  onChange,
}: {
  modules: Module[]
  value: string
  onChange: (s: string) => void
}) {
  if (modules.length < 2) return null
  return (
    <div className="tabs">
      {[['', '全部'], ...modules.map((m) => [m.slug, m.name])].map(([id, name]) => (
        <button key={id} className={value === id ? 'selected' : ''} onClick={() => onChange(id)}>
          {name}
        </button>
      ))}
    </div>
  )
}
function Tasks({ rows, limit = Infinity }: { rows: Task[]; limit?: number }) {
  return (
    <div className="tasks">
      {!rows.length && <Empty text="这一天暂无安排" />}
      {rows.slice(0, limit).map((t) => {
        const I = icons[t.skill] ?? BookMarked
        return (
          <a
            href={href(t.module, t.route)}
            key={idOf(t)}
            className={'task ' + t.module.theme + (t.done ? ' done' : '')}
          >
            <span className={'tile ' + t.skill}>{t.done ? <Check /> : <I />}</span>
            <div className="taskbody">
              <div className="inline">
                <b>{t.title}</b>
                <em>{t.module.name}</em>
              </div>
              <small>{t.detail}</small>
            </div>
            <small className="inline">
              <Clock3 size={14} />
              {t.minutes ? t.minutes + ' 分钟' : '即时'}
            </small>
            <span className="arrow">
              {t.done ? '已完成' : '开始'}
              <ChevronRight size={16} />
            </span>
          </a>
        )
      })}
    </div>
  )
}
function Home({ data, rows }: { data: Center; rows: Task[] }) {
  const { today, modules } = data
  const [filter, choose] = useState('')
  const [expanded, expand] = useState(false)
  const visible = rows.filter((t) => !filter || t.module.slug === filter)
  const remaining = visible.filter((t) => !t.done)
  const next = remaining[0]
  return (
    <div className="desk">
      <section className="hero">
        <div className="dateline">
          {monthDay(today)}　星期{weekday(today)}
          <span>{data.account.nickname}</span>
        </div>
        <h1>{next?.title ?? (visible.length ? '今日任务已完成' : '今天暂无任务')}</h1>
        <p>
          {next
            ? [next.module.name, next.minutes ? '约 ' + next.minutes + ' 分钟' : '', next.detail]
                .filter(Boolean)
                .join('　·　')
            : '查看近七天的学习记录'}
        </p>
        <a className="primary" href={next ? href(next.module, next.route) : '#/report'}>
          {next ? (count(visible) ? '继续学习' : '开始学习') : '查看学情'} <ArrowRight size={17} />
        </a>
      </section>
      <section className="portals panel">
        <div className="between">
          <h2>备考工具</h2>
          {modules.map((m) => (
            <a key={m.id} className={'module ' + m.theme} href={href(m, m.links.home)}>
              进入研习室 <ArrowUpRight size={16} />
            </a>
          ))}
        </div>
        <div className="shortcuts">
          {(
            [
              ['focus', '专注计时', Timer],
              ['calendar', '打卡日历', CalendarDays],
              ['knowledge', '课件研读', BookOpen],
              ['notes', '我的笔记', PenLine],
              ['bottles', '漂流瓶', Layers3],
              ['stats', '时长统计', ChartNoAxesCombined],
            ] as const
          ).map(([r, n, I]) => (
            <a key={r} href={'/kaoyan/#/' + r}>
              <I size={21} />
              {n}
            </a>
          ))}
        </div>
      </section>
      <section className="panel agenda">
        <div className="between">
          <h2>
            今日任务{' '}
            <small>
              {count(visible)} / {visible.length}
            </small>
          </h2>
          <a className="link" href="#/plan">
            完整计划 <ChevronRight size={15} />
          </a>
        </div>
        {modules.length > 1 && (
          <Tabs
            modules={modules}
            value={filter}
            onChange={(v) => {
              choose(v)
              expand(false)
            }}
          />
        )}
        <Tasks rows={visible} limit={expanded ? Infinity : 5} />
        <div className="between agenda-foot">
          <small>
            {remaining.length
              ? '剩余 ' +
                remaining.length +
                ' 项' +
                (duration(remaining) ? ' · 约 ' + duration(remaining) + ' 分钟' : '')
              : visible.length
                ? '全部完成'
                : ''}
          </small>
          {visible.length > 5 && (
            <button className="link" aria-expanded={expanded} onClick={() => expand(!expanded)}>
              {expanded ? '收起' : '展开全部 ' + visible.length + ' 项'}
            </button>
          )}
        </div>
      </section>
      <aside className="stack">
        <Week data={data} />
        <Reviews modules={modules} />
      </aside>
    </div>
  )
}

function Week({ data, full = false }: { data: Center; full?: boolean }) {
  const { week, streak, todaySeconds, weekSeconds, minutes } = metrics(data.modules, data.today)
  const max = Math.max(...week.map((d) => d.seconds), 60 * minutes, 1)
  return (
    <section className="panel week">
      <div className="between">
        <h2>学习概览</h2>
        {full ? (
          <a className="link" href="#/plan">
            学习计划 <ChevronRight size={15} />
          </a>
        ) : (
          <a className="link" href="#/report">
            学情报告 <ChevronRight size={15} />
          </a>
        )}
      </div>
      <div className="numbers">
        {[
          [Clock3, '今日学习', time(todaySeconds)],
          [CalendarDays, '近七天', time(weekSeconds)],
          [Flame, '连续学习', streak + ' 天'],
        ].map(([Icon, name, value]: any) => (
          <div key={name}>
            <small className="inline">
              <Icon size={14} />
              {name}
            </small>
            <strong>
              {value.split(' ')[0]} <small>{value.split(' ')[1]}</small>
            </strong>
          </div>
        ))}
      </div>
      {(full || weekSeconds > 0) && (
        <div className="bars">
          {week.map(({ date, seconds }) => (
            <div key={date} title={monthDay(date) + ' · ' + time(seconds)}>
              <div>
                <i style={{ height: seconds ? 'max(4px,' + (seconds / max) * 100 + '%)' : '0' }} />
              </div>
              <small>{date === data.today ? '今天' : '周' + weekday(date)}</small>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
function Reviews({ modules }: { modules: Module[] }) {
  return (
    <section className="panel reviews">
      <h2>自测与复盘</h2>
      {modules.map((m) => (
        <div className={'between ' + m.theme} key={m.slug}>
          <b>{m.name}</b>
          {m.links.mistakes && (
            <a href={href(m, m.links.mistakes)}>
              到期错题 <strong>{m.due.errors}</strong>
              <ChevronRight size={14} />
            </a>
          )}
          {m.links.review ? (
            <a href={href(m, m.links.review)}>
              待复习词 <strong>{m.due.words}</strong>
              <ChevronRight size={14} />
            </a>
          ) : (
            <a href={href(m, m.links.library)}>
              进入知识库 <ChevronRight size={14} />
            </a>
          )}
        </div>
      ))}
    </section>
  )
}
function Plan({ data }: { data: Center }) {
  const { modules, today } = data
  const [day, choose] = useState(0),
    [filter, pick] = useState(''),
    [budget, limit] = useState(0)
  const list = modules.filter((m) => !filter || filter === m.slug)
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = shift(today, i)
    return { date, rows: queue(list, date) }
  })
  const { rows, date } = days[day]
  let left = budget
  const tasks = budget
    ? rows.filter((t) => {
        if (t.done || t.minutes > left) return false
        left -= t.minutes
        return true
      })
    : rows
  return (
    <>
      <div className="between wrapline">
        <h1>学习计划</h1>
        <Tabs modules={modules} value={filter} onChange={pick} />
      </div>
      <div className="days">
        {days.map(({ date, rows }, i) => (
          <button key={date} onClick={() => choose(i)} className={day === i ? 'selected' : ''}>
            <span>{i ? '周' + weekday(date) : '今天'}</span>
            <b>{date.slice(-2)}</b>
            <small>{rows.length} 项</small>
          </button>
        ))}
      </div>
      <div className="columns">
        <section className="panel">
          <div className="between wrapline">
            <h2>
              {monthDay(date)} <small>{duration(tasks)} 分钟</small>
            </h2>
            <div className="tabs">
              {[0, 15, 30, 45].map((n) => (
                <button className={n === budget ? 'selected' : ''} key={n} onClick={() => limit(n)}>
                  {n ? n + ' 分钟' : '完整计划'}
                </button>
              ))}
            </div>
          </div>
          {tasks.length ? <Tasks rows={tasks} /> : <Empty text="没有符合时长的待办任务，试试完整计划。" />}
        </section>
        <aside className="stack">
          <section className="panel stack">
            <h2 className="inline">
              <Timer size={20} />
              按时间安排
            </h2>
            <p>选择可用时长后，筛选适合这段时间的备考任务。临时安排不会修改每日目标。</p>
            <p>未来六天为预排，随练习表现更新。提前打开其他日期的练习，记录计入实际学习日。</p>
            <a className="link" href="#/settings">
              调整每日目标 <ArrowRight size={16} />
            </a>
          </section>
          <Reviews modules={list} />
        </aside>
      </div>
    </>
  )
}
function Library({ data, query, search }: { data: Center; query: string; search: (s: string) => void }) {
  const [slug, set] = useState(''),
    [skill, filter] = useState(''),
    [mode, progress] = useState('all')
  const list = data.modules.filter((m) => !slug || slug === m.slug)
  const skills = new Map(list.flatMap((m) => m.skills.map((s) => [s.id, s.name] as const)))
  const items = list
    .flatMap((m) => m.lessons.map((l) => ({ ...l, m })))
    .filter(
      (l) =>
        (!skill || l.skill === skill) &&
        (mode === 'all' || l.done === (mode === 'done')) &&
        [l.title, l.subtitle, l.category, l.m.name, l.m.label, skills.get(l.skill)]
          .join(' ')
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
  return (
    <>
      <div className="between wrapline">
        <h1>
          自测库 <small>{items.length} 组</small>
        </h1>
        <Tabs
          modules={data.modules}
          value={slug}
          onChange={(x) => {
            set(x)
            filter('')
          }}
        />
      </div>
      <div className="inline filters">
        <label className="search">
          <Search size={18} />
          <input
            id="search"
            placeholder="搜索课件自测"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          {query && (
            <button className="icon" onClick={() => search('')} aria-label="清除搜索">
              <X size={17} />
            </button>
          )}
        </label>
        <select aria-label="训练专项" value={skill} onChange={(e) => filter(e.target.value)}>
          <option value="">全部专项</option>
          {[...skills].map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        <select aria-label="完成状态" value={mode} onChange={(e) => progress(e.target.value)}>
          <option value="all">全部进度</option>
          <option value="new">未完成</option>
          <option value="done">已完成</option>
        </select>
      </div>
      <div className="grid">
        {items.map((l) => (
          <a key={l.m.slug + l.route} className={'panel lesson ' + l.m.theme} href={href(l.m, l.route)}>
            <div className="inline">
              <em>{l.m.name}</em>
              <small>
                {skills.get(l.skill)} · {l.category}
              </small>
            </div>
            <h2>{l.title}</h2>
            <p>{l.subtitle}</p>
            <div className="between">
              <small className="inline">
                <Clock3 size={14} />
                {l.minutes} 分钟
              </small>
              <span className="link">
                {l.done ? (l.skill === 'course-quiz' ? '查看解析' : '再练一次') : '开始练习'}{' '}
                <ArrowRight size={16} />
              </span>
            </div>
          </a>
        ))}
      </div>
      {!items.length && <Empty text="暂无匹配的练习，试试其他关键词或筛选条件。" />}
      {list[0]?.links.library && list[0]?.skills.some((s) => s.id === 'course-quiz') && (
        <a className="link" href={href(list[0], list[0].links.library)}>
          去知识库，用课件创建自测 <ArrowRight size={16} />
        </a>
      )}
    </>
  )
}
function NextAction({ data }: { data: Center }) {
  const waiting = queue(data.modules, data.today).filter((t) => !t.done)
  const next = waiting[0]
  const revision = waiting.filter((t) => t.skill === 'review')
  const total = data.modules.reduce((n, m) => n + m.due.errors, 0)
  return (
    <section className="panel next-action">
      <div className="between">
        <b className="inline">
          <Sparkles size={17} />
          下一步建议
        </b>
        {next && (
          <a className="link" href={href(next.module, next.route)}>
            打开任务
            <ArrowRight size={15} />
          </a>
        )}
      </div>
      <p>
        {revision.length
          ? '今天还有 ' + total + ' 道错题到期，建议先回顾' + next.module.name + '错题，再开始新内容。'
          : next
            ? (next.minutes ? '先用 ' + next.minutes + ' 分钟完成' : '先完成') +
              next.module.name +
              '「' +
              next.title +
              '」。' +
              (waiting[1]
                ? '接下来练' + waiting[1].module.name + '「' + waiting[1].title + '」。'
                : '这是今天最后一项任务。')
            : '今日计划已经完成，可以回看复盘建议，挑一道难题复盘。'}
      </p>
    </section>
  )
}
function Report({ data }: { data: Center }) {
  const { modules, today } = data
  const stats = metrics(modules, today)
  return (
    <>
      <div className="between wrapline">
        <h1>学情报告</h1>
        <span>
          累计学习 {time(stats.totalSeconds)}　·　{stats.studied} 天
        </span>
      </div>
      <div className="modules">
        <Week data={data} full />
        <div className="stack">
          <Reviews modules={modules} />
          <NextAction data={data} />
        </div>
      </div>
      <div className="modules">
        {modules.map((m) => (
          <section key={m.id} className={'panel report stack ' + m.theme}>
            <div className="between">
              <h2>
                {m.name} <small>{m.label}</small>
              </h2>
              <a className="link" href={href(m, m.links.progress || m.links.home)}>
                详细学情 <ChevronRight size={15} />
              </a>
            </div>
            <p>
              {m.goal && '目标 ' + m.goal}
              {m.latest && '　最近录入 ' + m.latest}
              {m.exam && '　考试日 ' + m.exam}　今日学习 {time(m.today.seconds)}
            </p>
            {m.skills.map((s) => (
              <div key={s.id} className="between skill">
                <b>{s.name}</b>
                <span>{s.attempts} 组</span>
                <progress value={s.accuracy ?? 0} max={100} />
                <strong>{s.accuracy === null ? '—' : s.accuracy + '%'}</strong>
              </div>
            ))}
            {!!m.skills.length && <small>正确率仅统计已提交整组练习中的客观题，缺少样本显示 —。</small>}
            <div className="tip">
              <b className="inline">
                <Sparkles size={17} />
                {m.advice.title}
              </b>
              <p>{m.advice.text}</p>
              <div className="between">
                <a href={href(m, m.advice.route)} className="link">
                  去练习 <ArrowRight size={16} />
                </a>
                {m.links.coach && (
                  <a className="link" href={href(m, m.links.coach)}>
                    问教练 <ArrowRight size={16} />
                  </a>
                )}
              </div>
            </div>
          </section>
        ))}
      </div>
    </>
  )
}
function Settings({ data, refresh }: { data: Center; refresh: () => Promise<void> }) {
  const [msg, note] = useState('')
  return (
    <>
      <div className="between">
        <h1>研径设置</h1>
        <Exit />
      </div>
      <div className="modules">
        {data.modules.map((m) => (
          <section className={'panel stack ' + m.theme} key={m.id}>
            <div className="between">
              <h2>
                {m.name}{' '}
                <small>
                  {m.label}　{m.track}
                </small>
              </h2>
              <a className="link" href={href(m, m.links.home)}>
                进入研习室 <ArrowUpRight size={16} />
              </a>
            </div>
            <p className="inline">
              <Target size={17} />
              {m.goal ? '目标 ' + m.goal : '每日 ' + m.minutes + ' 分钟'}
              {m.exam ? ' · ' + m.exam + ' 考试' : ''}
            </p>
            {m.adjustable && (
              <form
                className="inline adjust"
                onSubmit={async (e) => {
                  e.preventDefault()
                  const minutes = Number(new FormData(e.currentTarget).get('minutes'))
                  try {
                    await request('minutes', { slug: m.slug, minutes, revision: m.revision })
                    await refresh()
                    note(m.name + '学习计划已更新')
                  } catch (e: any) {
                    note(e.message)
                    await refresh()
                  }
                }}
              >
                <label>
                  每日分钟数{' '}
                  <input
                    name="minutes"
                    aria-label={m.name + '每日分钟数'}
                    key={m.minutes}
                    required
                    type="number"
                    min={5}
                    max={m.maxMinutes}
                    defaultValue={m.minutes}
                  />
                </label>
                <button className="primary">保存</button>
              </form>
            )}
            {m.links.settings && (
              <a className="link" href={href(m, m.links.settings)}>
                <FolderOpen size={17} />
                目标与档案设置 <ArrowRight size={15} />
              </a>
            )}
          </section>
        ))}
      </div>
      {msg && (
        <p className="notice" role="status">
          {msg}
        </p>
      )}
      <section className="panel stack">
        <h2>个人学习空间</h2>
        <p>打卡、计时、笔记、课件和自测均保存在本机。更换设备前，请先关闭研径并备份 data 目录。</p>
        <p>
          今天的目标共 {metrics(data.modules, data.today).minutes}{' '}
          分钟。修改每日时长后，当天任务会重新安排，已提交记录保留。
        </p>
      </section>
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
