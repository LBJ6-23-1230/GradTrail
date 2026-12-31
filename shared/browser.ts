import type { Account } from './contract.ts'

type Session = {
  user: Account | null
  owner?: boolean
  initial?: boolean
  legacy?: boolean
}
async function session(): Promise<Session> {
  const response = await fetch('/api/v1/session', { headers: { 'X-Pace': '1' } })
  if (!response.ok) throw Error('登录服务连接失败')
  return response.json()
}
export const identity = await session().catch(() => null)
const account = identity?.user
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('trail-login') : null
function home() {
  document.body?.replaceChildren()
  if (location.pathname === '/') {
    history.replaceState(null, '', '/#/home')
    location.reload()
  } else location.replace('/#/home')
}
export function switchAccount() {
  channel?.postMessage('changed')
  home()
}
if (channel) channel.onmessage = home
async function check() {
  if (document.hidden) return
  const fresh = await session().catch(() => null)
  if (fresh && fresh.user?.id !== account?.id) home()
}
window.addEventListener('pageshow', (e) => {
  if (e.persisted) void check()
})
document.addEventListener('visibilitychange', check)
if (account) setInterval(check, 60000)
if (!account && location.pathname !== '/') home()

export async function accountFetch(url: string, options: RequestInit = {}) {
  const headers = new Headers(options.headers)
  if (account) headers.set('X-Account', account.id)
  const response = await fetch(url, { ...options, headers })
  if (response.status === 401 && account) home()
  return response
}
const prefix = 'trail.' + account?.id + '.'
export const accountStorage = {
  getItem(key: string) {
    if (!account) return null
    const saved = localStorage.getItem(prefix + key)
    if (saved !== null || !identity?.owner) return saved
    const old = localStorage.getItem(key)
    if (old !== null) {
      localStorage.setItem(prefix + key, old)
      localStorage.removeItem(key)
    }
    return old
  },
  setItem(key: string, value: string) {
    if (account) localStorage.setItem(prefix + key, value)
  },
  removeItem(key: string) {
    if (!account) return
    localStorage.removeItem(prefix + key)
    if (identity?.owner) localStorage.removeItem(key)
  },
  clearDrafts(starts: string) {
    for (const key of Object.keys(localStorage))
      if (key.startsWith(prefix + starts) || (identity?.owner && key.startsWith(starts)))
        localStorage.removeItem(key)
  },
}
