import { build } from 'vite'
import { readFileSync } from 'node:fs'
import { registry } from '../shared/contract.ts'
const modules = registry.parse(JSON.parse(readFileSync('modules.json', 'utf8')))
for (const m of modules) if (m.enabled && m.build) await build({ root: 'modules/' + m.slug })
await build({ root: '.' })
