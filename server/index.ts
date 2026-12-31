import { existsSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { createCenter } from './center.ts'
if (existsSync('.env')) process.loadEnvFile('.env')
const server = await createCenter({ data: process.env.YANYU_DATA })
server.on('error', (e) => {
  console.error('启动失败，请检查端口是否被占用。', e.message)
  process.exitCode = 1
})
server.listen(Number(process.env.YANYU_PORT || 4374), '127.0.0.1', () => {
  const addr = server.address()
  if (typeof addr === 'string' || !addr) return
  const url = 'http://127.0.0.1:' + addr.port + '/'
  console.log('研径 GradTrail · 考研研习室  ' + url + '   按 Ctrl+C 停止')
  if (process.platform === 'win32' && process.argv.includes('--open')) {
    const opener = spawn(
      join(process.env.SystemRoot || 'C:/Windows', 'System32', 'rundll32.exe'),
      ['url.dll,FileProtocolHandler', url],
      { windowsHide: true, detached: true, stdio: 'ignore' },
    )
    opener.on('error', () => console.log('请手动打开 ' + url))
    opener.unref()
  }
})
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close())
