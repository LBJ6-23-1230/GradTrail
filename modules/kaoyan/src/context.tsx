import { accountFetch } from '../../../shared/browser.ts'
import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import type { Boot } from '../types.ts'
export type Session = {
  message: string
  data: Boot
  now: number
  run: (action: string, value?: object, message?: string) => Promise<Boot | undefined>
  busy: boolean
  notify: (text: string) => void
  selected: string
  select: (d: string) => void
}
export const Context = createContext<Session>(null!)
export const useRoom = () => useContext(Context)
export const go = (page: string) => (location.hash = '/' + page)
export function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const { message } = useRoom()
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <div className="between">
        <h2>{title}</h2>
        <button className="icon" aria-label="关闭弹窗" onClick={close}>
          <X />
        </button>
      </div>
      {children}
      {message && <p role="status">{message}</p>}
    </dialog>
  )
}
export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>
}
export function shortcut(text: string, route: string) {
  return (
    <a className="link" href={'#/' + route}>
      {text} →
    </a>
  )
}
export const dateLabel = (day: string) => Number(day.slice(5, 7)) + '月' + Number(day.slice(8)) + '日'
export function nameOf(all: { id: string; name: string }[], id: string) {
  return all.find((p) => p.id === id)?.name || '未分类'
}
export async function api(path: string, payload?: unknown) {
  const response = await accountFetch('./api/' + path, {
    headers: { 'X-Pace': '1', 'Content-Type': 'application/json' },
    method: payload ? 'POST' : 'GET',
    body: payload ? JSON.stringify(payload) : undefined,
  })
  if (response.status === 401) {
    location.assign('/')
    throw Error('请重新登录')
  }
  const value = await response.json()
  if (!response.ok) throw Object.assign(Error(value.error), { status: response.status })
  return value
}
