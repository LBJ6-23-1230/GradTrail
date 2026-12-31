import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  BookMarked,
  BookOpen,
  CalendarDays,
  ChartColumn,
  LayoutDashboard,
  Menu,
  NotebookPen,
  Settings2,
  Timer,
  Target,
  X,
  Anchor,
} from 'lucide-react'
import { activeTime, clock, dateKey, type Boot } from '../types.ts'
import { api, Context } from './context.tsx'
import { Dashboard, Calendar, Focus, Settings, Stats } from './Study.tsx'
import { Bottles, Notes } from './Journal.tsx'
import { Knowledge } from './Knowledge.tsx'
import './style.css'
const pages = [
  ['home', '学习首页', LayoutDashboard, Dashboard],
  ['calendar', '打卡日历', CalendarDays, Calendar],
  ['focus', '专注计时', Timer, Focus],
  ['stats', '时长统计', ChartColumn, Stats],
  ['bottles', '漂流瓶', Anchor, Bottles],
  ['knowledge', '知识库', BookOpen, Knowledge],
  ['notes', '我的笔记', NotebookPen, Notes],
  ['settings', '学习设置', Settings2, Settings],
] as const
const path = () => location.hash.slice(2) || 'home'
function App() {
  const [page, show] = useState(path),
    [data, set] = useState<Boot>(),
    [now, tick] = useState(Date.now),
    [selected, select] = useState(dateKey),
    [message, msg] = useState(''),
    [busy, wait] = useState(false),
    [menu, toggle] = useState(false)
  const notice = useRef(0),
    pending = useRef(false),
    last = useRef(0)
  function notify(text: string) {
    msg(text)
    clearTimeout(notice.current)
    notice.current = window.setTimeout(() => msg(''), 4800)
  }
  async function refresh() {
    if (pending.current) return
    const id = ++last.current
    try {
      const next: Boot = await api('state')
      if (id === last.current) {
        set(next)
        tick(next.now)
      }
    } catch (e: any) {
      notify(e.message)
    }
  }
  async function run(action: string, value: object = {}, success?: string) {
    if (!data || pending.current) return
    pending.current = true
    wait(true)
    last.current++
    try {
      const next: Boot = await api('action', { action, value, revision: data.revision })
      set(next)
      tick(next.now)
      if (success) notify(success)
      return next
    } catch (e: any) {
      if (e.status === 409) {
        pending.current = false
        await refresh()
      }
      notify(e.message)
    } finally {
      pending.current = false
      wait(false)
    }
  }
  useEffect(() => {
    function onPage() {
      if (document.querySelector('[data-unsaved="yes"]') && !confirm('离开会放弃未保存的编辑，继续吗？')) {
        history.replaceState(null, '', '#/' + page)
        return
      }
      show(path())
      toggle(false)
      window.scrollTo(0, 0)
      refresh()
    }
    addEventListener('hashchange', onPage)
    return () => removeEventListener('hashchange', onPage)
  }, [page])
  useEffect(() => {
    refresh()
    const id = window.setInterval(() => tick(Date.now()), 1000)
    function check() {
      if (!document.hidden) refresh()
    }
    document.addEventListener('visibilitychange', check)
    window.addEventListener('pageshow', check)
    const sync = window.setInterval(check, 20000)
    return () => {
      clearInterval(id)
      clearInterval(sync)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('pageshow', check)
    }
  }, [])
  useEffect(() => {
    if (!data || busy) return
    if (dateKey(new Date(now)) !== data.today) {
      select(dateKey())
      refresh()
    } else if (data.timer?.limit && activeTime(data.timer, now) >= data.timer.limit) {
      notify('专注时间到，已完成本轮计时。')
      refresh()
    }
  }, [now])
  if (!data)
    return (
      <div className="empty">
        {message || '正在打开研习室…'}
        <a href="/">返回学习总览</a>
      </div>
    )
  const [key, title, , Page] = pages.find(([id]) => id === page.split('/')[0]) || pages[0]
  const link = ([id, label, Icon]: (typeof pages)[number]) => (
    <a
      key={id}
      href={'#/' + id}
      onClick={() => toggle(false)}
      className={'navlink ' + (id === key ? 'active' : '')}
    >
      <Icon size={19} />
      {label}
    </a>
  )
  const t = data.timer
  const days = data.exam ? Math.round((Date.parse(data.exam) - Date.parse(data.today)) / 86400000) : null
  return (
    <Context.Provider value={{ message, data, now, run, busy, notify, selected, select }}>
      {menu && <button className="scrim" aria-label="关闭菜单" onClick={() => toggle(false)} />}
      <aside className={'sidebar ' + (menu ? 'open' : '')}>
        <div className="between">
          <a className="brand" href="#/home">
            <img src="./mark.svg" alt="" />
            研径 <span>GradTrail</span>
          </a>
          <button className="icon mobile" aria-label="收起菜单" onClick={() => toggle(false)}>
            <X />
          </button>
        </div>
        <a className="overview-nav" href="/#/report">
          <ChartColumn size={18} />
          备考报告
        </a>
        <nav>
          {pages.slice(0, 4).map(link)}
          <small>积累与复盘</small>
          {pages.slice(4, 7).map(link)}
        </nav>
        <div className="side-foot">
          <a className="goal" href="#/settings">
            <span className="inline">
              <Target size={16} />
              备考目标
            </span>
            <strong>
              {days !== null && days >= 0 ? '还剩 ' + days + ' 天' : '每日 ' + data.goal + ' 分钟'}
            </strong>
            <small>{data.exam || '设置初试日期 →'}</small>
          </a>
          {link(pages[7])}
        </div>
      </aside>
      <div className="workspace">
        <header className="between">
          <div className="inline">
            <button aria-label="打开菜单" className="mobile icon" onClick={() => toggle(true)}>
              <Menu />
            </button>
            <h2>{title}</h2>
          </div>
          <div className="row">
            {t && (
              <a className="pill active inline" href="#/focus">
                <Timer size={14} />
                {!t.start ? '暂停 ' : ''}
                {clock(t.limit ? Math.max(0, t.limit - activeTime(t, now)) : activeTime(t, now))}
              </a>
            )}
            <a className="link" href="/">
              <ArrowLeft size={15} />
              学习总览
            </a>
            <span className="inline desktop">
              <CalendarDays size={16} />
              {data.today}
            </span>
            <a className="icon desktop" href="#/notes" aria-label="打开笔记">
              <BookMarked />
            </a>
          </div>
        </header>
        <main key={page} className={key === 'knowledge' ? 'wide' : ''}>
          <Page />
        </main>
      </div>
      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
    </Context.Provider>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
