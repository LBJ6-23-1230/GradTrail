import { DatabaseSync, backup } from 'node:sqlite'
import { resolve, join } from 'node:path'
import { existsSync, mkdirSync, copyFileSync, constants, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
if (existsSync('.env')) process.loadEnvFile('.env')
const source = resolve(process.argv[2] || '../Pace-Center/data')
const target = resolve(process.env.YANYU_DATA || 'data')
let found = 0
for (const [slug, file] of [['kaoyan', 'kaoyan.sqlite']]) {
  const input = join(source, slug, file),
    output = join(target, slug, file)
  if (!existsSync(input)) continue
  found++
  if (existsSync(output)) {
    console.log(slug, '已有档案，跳过，不覆盖。')
    continue
  }
  const db = new DatabaseSync(input, { readOnly: true })
  const staging = mkdtempSync(join(tmpdir(), 'study-transfer-'))
  try {
    if (
      db.prepare('PRAGMA quick_check').get()?.quick_check !== 'ok' ||
      !db.prepare('SELECT id FROM learner WHERE id=1').get()
    )
      throw Error('旧数据库异常')
    const tmp = join(staging, file)
    await backup(db, tmp)
    mkdirSync(join(target, slug), { recursive: true })
    copyFileSync(tmp, output, constants.COPYFILE_EXCL)
    console.log(slug, '已导入。原始文件保留。')
  } finally {
    db.close()
    rmSync(staging, { recursive: true, force: true })
  }
}
if (!found) {
  console.error('未找到对应的旧版档案，请传入原学习中心的 data 路径。')
  process.exitCode = 1
}
