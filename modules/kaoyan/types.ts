export type Attachment = { id: string; name: string; size: number; image: boolean }
export type RecordItem = {
  id: string
  title: string
  day: string
  text: string
  files: Attachment[]
  updated: number
  group: string
  source: string
}
export type Project = { id: string; name: string }
export type Log = { id: string; day: string; project: string; ms: number; source: string; stamp: string }
export type Timer = { id: string; project: string; limit: number; start: number; elapsed: number }
export type Material = { id: string; name: string; characters: number; file?: Attachment }
export type Ref = { name: string; part: number; text: string }
export type Quiz = { question: string; options: string[]; correct: number; why: string }
export type Turn = {
  id: string
  question: string
  answer: string
  refs: Ref[]
  mode: 'ask' | 'summary' | 'quiz'
  quiz?: Quiz[]
  picks?: number[]
  time: number
  model: string
}
export type Library = Project & { docs: Material[]; turns: Turn[] }
export type State = {
  revision: number
  goal: number
  exam: string
  projects: Project[]
  timer: Timer | null
  logs: Log[]
  checks: Record<string, { start?: number; end?: number }>
  bottles: RecordItem[]
  groups: Project[]
  notes: RecordItem[]
  libs: Library[]
}
export type Boot = State & {
  now: number
  today: string
  model: string
  providerId: string
  temporary: boolean
}
export function dateKey(d = new Date()) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}
export function activeTime(t: Timer, now: number) {
  return t.elapsed + (t.start ? Math.max(0, now - t.start) : 0)
}
export function segments(timer: Timer, now: number) {
  const out: Log[] = []
  let start = timer.start
  if (!start) return out
  const end = timer.limit ? Math.min(now, start + timer.limit - timer.elapsed) : now
  while (start < end) {
    const d = new Date(start)
    const next = Math.min(end, new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime())
    out.push({
      id: timer.id + '-' + start,
      day: dateKey(d),
      project: timer.project,
      ms: next - start,
      source: timer.limit ? '倒计时' : '正计时',
      stamp: new Date(start).toTimeString().slice(0, 8),
    })
    start = next
  }
  return out
}
export function totals(logs: Log[]) {
  const map = new Map<string, number>()
  for (const l of logs) map.set(l.day, (map.get(l.day) || 0) + l.ms)
  return map
}
export const clock = (ms: number) =>
  [Math.floor(ms / 3600000), Math.floor(ms / 60000) % 60, Math.floor(ms / 1000) % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')
export const span = (ms: number) =>
  ms < 60000
    ? Math.floor(ms / 1000) + ' 秒'
    : (ms >= 3600000 ? Math.floor(ms / 3600000) + ' 小时 ' : '') + (Math.floor(ms / 60000) % 60) + ' 分钟'
