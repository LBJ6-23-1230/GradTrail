import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import {
  ArrowRight,
  LockKeyhole,
  LogOut,
  UserRound,
  Settings2,
  ChartNoAxesCombined,
  Eye,
  EyeOff,
  Check,
  CalendarDays,
  Flame,
  Clock3,
  ArrowUpRight,
} from 'lucide-react'
import { identity, switchAccount, accountFetch } from '../shared/browser.ts'
import type { Account, Center } from '../shared/contract.ts'
import { metrics } from '../shared/learning.ts'

async function submit(action: string, body: object) {
  const response = await accountFetch('/api/v1/' + action, {
    method: 'POST',
    headers: { 'X-Pace': '1', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw Error((await response.json()).error || '请稍后再试')
}
function Password({ label, name, existing = false }: { label: string; name: string; existing?: boolean }) {
  const [show, toggle] = useState(false)
  return (
    <label>
      {label}
      <span className="password-input">
        <LockKeyhole className="field-icon" size={17} aria-hidden="true" />
        <input
          name={name}
          type={show ? 'text' : 'password'}
          required
          minLength={8}
          maxLength={128}
          autoComplete={existing ? 'current-password' : 'new-password'}
          placeholder={existing ? '输入密码' : '至少 8 位'}
        />
        <button type="button" aria-label={(show ? '隐藏' : '显示') + label} onClick={() => toggle(!show)}>
          {show ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </span>
    </label>
  )
}
function formValues(event: FormEvent<HTMLFormElement>) {
  event.preventDefault()
  const values = Object.fromEntries(new FormData(event.currentTarget))
  if ('confirm' in values && values.confirm !== values.password) throw Error('两次输入的密码不一致')
  delete values.confirm
  return values
}
function Clock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])
  return (
    <time className="scene-clock" dateTime={now.toISOString()}>
      <span>{now.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}</span>
      {now.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })}
    </time>
  )
}
export function Login({ brand, description }: { brand: ReactNode; description: string }) {
  const [register, mode] = useState(!!identity?.initial)
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  async function authenticate(event: FormEvent<HTMLFormElement>) {
    try {
      const fields = formValues(event)
      wait(true)
      fail('')
      await submit(register ? 'register' : 'login', fields)
      switchAccount()
    } catch (e) {
      fail((e as Error).message)
      wait(false)
    }
  }
  return (
    <main className="auth-layout">
      <div className="auth-cover">
        <div className="auth-brand">
          {brand}
          <span>{description}</span>
        </div>
        <Clock />
      </div>
      <section className="auth-card">
        {!identity ? (
          <div className="account-form">
            <p>暂时无法连接登录服务。</p>
            <button className="primary" onClick={() => location.reload()}>
              重新连接
            </button>
          </div>
        ) : (
          <form className="account-form" key={String(register)} onSubmit={authenticate}>
            <div className="auth-intro">
              <h1>{register ? '创建账号' : '欢迎回来'}</h1>
              <p>
                {register
                  ? identity.legacy
                    ? '首个账号将自动接收本机已有的学习记录。'
                    : '注册后即可开始学习，进度保存在本机。'
                  : '登录后继续上次的学习。'}
              </p>
            </div>
            <label>
              用户名
              <span className="name-input">
                <UserRound className="field-icon" size={18} aria-hidden="true" />
                <input
                  autoComplete="username"
                  autoCapitalize="none"
                  name="username"
                  required
                  minLength={3}
                  maxLength={32}
                  placeholder={register ? '3–32 位，支持中文、字母和数字' : '输入用户名'}
                />
              </span>
            </label>
            <Password name="password" label="密码" existing={!register} />
            {error && <p role="alert">{error}</p>}
            <button disabled={busy} className="primary">
              {busy ? '请稍候…' : register ? '注册并登录' : '登录'}
              <ArrowRight size={17} />
            </button>
            <div className="auth-switch">
              {register ? '已有账号？' : '还没有账号？'}
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  mode(!register)
                  fail('')
                }}
              >
                {register ? '去登录' : '注册新账号'}
              </button>
            </div>
          </form>
        )}
      </section>
    </main>
  )
}
export function Avatar({ user }: { user: Account }) {
  return (
    <span className={'account-face tone-' + user.avatar} aria-hidden="true">
      {Array.from(user.nickname)[0].toUpperCase()}
    </span>
  )
}
export function Exit() {
  const [error, fail] = useState('')
  return (
    <>
      <button
        className="link"
        onClick={async () => {
          try {
            await submit('logout', {})
            switchAccount()
          } catch {
            fail('退出失败，请重试')
          }
        }}
      >
        <LogOut size={16} />
        退出登录
      </button>
      {error && <span role="alert">{error}</span>}
    </>
  )
}
function Edit({ user, refresh }: { user: Account; refresh: () => Promise<void> }) {
  const [avatar, choose] = useState(user.avatar)
  const [message, note] = useState('')
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  return (
    <form
      className="panel account-form"
      onChange={() => {
        note('')
        fail('')
      }}
      onSubmit={async (e) => {
        wait(true)
        note('')
        fail('')
        try {
          await submit('profile', { ...formValues(e), avatar })
          await refresh()
          note('个人资料已保存')
        } catch (e) {
          fail((e as Error).message)
        } finally {
          wait(false)
        }
      }}
    >
      <h2 className="inline">
        <UserRound size={20} />
        个人资料
      </h2>
      <label>
        昵称
        <input name="nickname" defaultValue={user.nickname} required maxLength={24} pattern=".*\S.*" />
      </label>
      <div>
        头像颜色
        <div className="account-palette">
          {['靛蓝', '青绿', '紫藤', '琥珀', '珊瑚', '湖蓝'].map((color, i) => (
            <button
              className={'account-face tone-' + i}
              type="button"
              key={color}
              aria-label={color}
              aria-pressed={avatar === i}
              onClick={() => {
                choose(i)
                note('')
              }}
            >
              {i === avatar && <Check size={17} />}
            </button>
          ))}
        </div>
      </div>
      <label>
        学习目标
        <input name="goal" maxLength={100} defaultValue={user.goal} placeholder="写下你想达成的目标" />
      </label>
      <div className="inline">
        <button className="primary" disabled={busy}>
          保存资料
        </button>
        {message && <span role="status">{message}</span>}
        {error && <span role="alert">{error}</span>}
      </div>
    </form>
  )
}
function Security() {
  const [message, note] = useState('')
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  return (
    <form
      className="panel account-form"
      onChange={() => {
        note('')
        fail('')
      }}
      onSubmit={async (e) => {
        const form = e.currentTarget
        wait(true)
        note('')
        fail('')
        try {
          await submit('password', formValues(e))
          form.reset()
          note('密码已更新，其他会话已退出')
        } catch (e) {
          fail((e as Error).message)
        } finally {
          wait(false)
        }
      }}
    >
      <h2 className="inline">
        <LockKeyhole size={20} />
        账号安全
      </h2>
      <Password name="old" label="当前密码" existing />
      <Password name="password" label="新密码" />
      <Password name="confirm" label="确认新密码" />
      <div className="inline">
        <button className="primary" disabled={busy}>
          修改密码
        </button>
        {message && <span role="status">{message}</span>}
        {error && <span role="alert">{error}</span>}
      </div>
    </form>
  )
}
export function Profile({ data, refresh }: { data: Center; refresh: () => Promise<void> }) {
  const { account: user, modules, today } = data
  const stats = metrics(modules, today)
  return (
    <>
      <div className="between profile-heading">
        <h1>个人中心</h1>
        <Exit />
      </div>
      <section className="panel account-overview">
        <div className="account-details">
          <Avatar user={user} />
          <div>
            <h2>{user.nickname}</h2>
            <p>
              @{user.username} · {new Date(user.created).toLocaleDateString('zh-CN')} 加入
            </p>
            {user.goal && <p className="account-goal">{user.goal}</p>}
          </div>
        </div>
        <div className="account-stats">
          {[
            { icon: CalendarDays, value: stats.studied, label: '累计学习', unit: '天' },
            { icon: Flame, value: stats.streak, label: '连续学习', unit: '天' },
            { icon: Clock3, value: Math.floor(stats.weekSeconds / 60), label: '近七天', unit: '分钟' },
          ].map(({ icon: Icon, value, label, unit }) => (
            <div key={label}>
              <span>
                <Icon size={15} />
                {label}
              </span>
              <strong>{value}</strong>
              <small>{unit}</small>
            </div>
          ))}
        </div>
      </section>
      <div className="account-grid">
        <Edit user={user} refresh={refresh} key={user.id} />
        <Security />
      </div>
      <div className="inline account-shortcuts">
        <a className="link" href="#/settings">
          <Settings2 size={17} />
          学习设置
          <ArrowUpRight size={15} />
        </a>
        <a className="link" href="#/report">
          <ChartNoAxesCombined size={17} />
          学情报告
          <ArrowUpRight size={15} />
        </a>
      </div>
    </>
  )
}
