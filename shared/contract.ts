import type { Server } from 'node:http'
import { z } from 'zod'
const count = z.int().nonnegative()
const title = z.string().min(1).max(200)
export const route = z.string().regex(/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/)
export const registration = z.object({
  slug: z
    .string()
    .regex(/^[a-z][a-z0-9-]{0,39}$/)
    .refine((s) => !['api', 'assets', 'health', 'docs', 'favicon'].includes(s)),
  id: z.string().regex(/^[a-z][a-z0-9.-]+$/),
  name: title,
  label: title,
  theme: z.enum(['jade', 'blue', 'amber', 'violet']),
  art: z.enum(['london', 'newyork', 'campus', 'hills']).default('hills'),
  enabled: z.boolean(),
  maxMinutes: z.int().min(5).max(1440).default(240),
  build: z.boolean().default(true),
})
export const registry = z
  .array(registration)
  .min(1)
  .refine(
    (list) =>
      ['id', 'slug'].every((k) => new Set(list.map((m) => m[k as 'id' | 'slug'])).size === list.length) &&
      list.some((m) => m.enabled),
    '模块标识和路径必须唯一，请至少启用一个模块。',
  )
const task = z.object({ title, route, skill: title, detail: z.string(), minutes: count, done: z.boolean() })
export const snapshot = z.object({
  revision: count,
  minutes: count,
  goal: z.string(),
  track: z.string().default(''),
  exam: z.union([z.iso.date(), z.literal('')]).default(''),
  latest: z.string().default(''),
  today: z.object({ seconds: count, completed: count, total: count }),
  links: z.record(z.string(), route).refine((l) => !!l.home),
  due: z.object({ words: count, errors: count }).default({ words: 0, errors: 0 }),
  calendar: z.array(z.object({ date: z.iso.date(), tasks: z.array(task) })).min(1),
  history: z.array(z.object({ day: z.iso.date(), seconds: count })),
  skills: z
    .array(
      z.object({ id: title, name: title, attempts: count, accuracy: z.number().min(0).max(100).nullable() }),
    )
    .default([]),
  lessons: z.array(task.omit({ detail: true }).extend({ category: title, subtitle: z.string() })).default([]),
  advice: z.object({ title, text: z.string(), route }),
})
export type Context = { base: string; root: string; directory: string }
export type Plugin = {
  id: string
  server: Server
  snapshot: (day: string) => z.input<typeof snapshot>
  setMinutes?: (minutes: number, revision: number, day: string) => void
}
export type Registration = z.output<typeof registration>
export type Module = Registration & z.output<typeof snapshot> & { adjustable: boolean }
export type Account = {
  id: string
  username: string
  nickname: string
  goal: string
  avatar: number
  created: number
}
export type Center = {
  account: Account
  version: 1
  today: string
  protected: boolean
  modules: Module[]
  failed: string[]
}
export type Task = z.infer<typeof task> & { module: Module }
