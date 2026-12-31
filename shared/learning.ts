import type { Registration, Module, Task } from './contract.ts'
export function href(module: Registration, route: string) {
  return '/' + module.slug + '/#/' + route
}
export function shift(day: string, n: number) {
  return new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10)
}
export function queue(modules: Module[], date: string) {
  const rows = modules.map(
    (module) => module.calendar.find((c) => c.date === date)?.tasks.map((t) => ({ ...t, module })) ?? [],
  )
  const tasks: Task[] = []
  for (let i = 0; i < Math.max(0, ...rows.map((r) => r.length)); i++)
    for (const row of rows) if (row[i]) tasks.push(row[i])
  const rank = (t: Task) => (t.done ? 2 : t.skill === 'review' ? 0 : 1)
  return tasks.sort((a, b) => rank(a) - rank(b))
}
export function metrics(modules: Module[], today: string) {
  const records = new Map<string, number>()
  for (const m of modules)
    for (const { day, seconds } of m.history) records.set(day, (records.get(day) ?? 0) + seconds)
  let streak = 0
  for (let d = records.has(today) ? today : shift(today, -1); records.has(d); d = shift(d, -1)) streak++
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = shift(today, i - 6)
    return { date, seconds: records.get(date) ?? 0 }
  })
  return {
    week,
    streak,
    studied: records.size,
    weekSeconds: week.reduce((n, d) => n + d.seconds, 0),
    totalSeconds: [...records.values()].reduce((n, v) => n + v, 0),
    todaySeconds: modules.reduce((n, m) => n + m.today.seconds, 0),
    minutes: modules.reduce((n, m) => n + m.minutes, 0),
  }
}
