import { unzipSync, strFromU8 } from 'fflate'
import Papa from 'papaparse'
import type { Log } from '../types.ts'
export type Upload = { id: string; name: string; data: string }
export function encode(file: File, id = crypto.randomUUID() as string): Promise<Upload> {
  return new Promise((resolve, reject) => {
    if (file.size > 25 * 1024 ** 2 || !file.size) return reject(Error('文件不能为空或超过 25 MB。'))
    const reader = new FileReader()
    reader.onload = () => resolve({ id, name: file.name, data: String(reader.result).split(',')[1] })
    reader.onerror = () => reject(Error('读取文件失败。'))
    reader.readAsDataURL(file)
  })
}
function office(bytes: Uint8Array, match: RegExp) {
  let size = 0
  const files = unzipSync(bytes, {
    filter: (f) => {
      if (!match.test(f.name)) return false
      size += f.originalSize
      if (size > 45 * 1024 ** 2) throw Error('解压后的文本过大，请拆分文件。')
      return true
    },
  })
  return Object.keys(files)
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    .map((path) => {
      const doc = new DOMParser().parseFromString(strFromU8(files[path]), 'application/xml')
      if (doc.querySelector('parsererror')) throw Error('文件结构无效。')
      return { path, doc }
    })
}
const nodes = (node: Document | Element, name: string) => Array.from(node.getElementsByTagNameNS('*', name))
function decode(bytes: Uint8Array) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('gb18030').decode(bytes)
  }
}
function sheet(bytes: Uint8Array) {
  const files = office(bytes, /^xl\/(?:worksheets\/sheet1|sharedStrings)\.xml$/)
  const strings = files.find((f) => f.path.includes('sharedStrings'))
  const dict = strings ? nodes(strings.doc, 'si').map((s) => s.textContent || '') : []
  const tab = files.find((f) => f.path.includes('sheet1'))
  if (!tab) throw Error('请把数据放到第一张工作表。')
  return nodes(tab.doc, 'row').map((row) => {
    const cells: string[] = []
    for (const c of nodes(row, 'c')) {
      const ref = c.getAttribute('r')?.match(/^[A-Z]+/)?.[0] || 'A'
      const idx = [...ref].reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0) - 1
      if (idx > 150) continue
      const raw = nodes(c, 'v')[0]?.textContent || nodes(c, 't')[0]?.textContent || ''
      cells[idx] = c.getAttribute('t') === 's' ? dict[+raw] : raw
    }
    return cells
  })
}
export async function extract(file: File) {
  if (file.size > 25 * 1024 ** 2) throw Error('单份文件最大 25 MB。')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const ext = file.name.toLowerCase().split('.').pop()
  let text = ''
  if (ext === 'pdf') {
    const pdf = await import('pdfjs-dist')
    pdf.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
    const base = new URL('./', location.href)
    const job = pdf.getDocument({
      data: bytes,
      cMapUrl: new URL('cmaps/', base).href,
      cMapPacked: true,
      standardFontDataUrl: new URL('fonts/', base).href,
      useWasm: false,
    })
    try {
      const doc = await job.promise
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i)
        const raw = (await page.getTextContent()).items
          .map((x) => ('str' in x ? x.str + (x.hasEOL ? '\n' : '') : ''))
          .join('')
          .trim()
        if (raw) text += '第 ' + i + ' 页\n' + raw + '\n'
        page.cleanup()
        if (text.length > 1200000) break
      }
    } finally {
      await job.destroy()
    }
  } else if (ext === 'pptx' || ext === 'docx') {
    const files = office(bytes, ext === 'pptx' ? /^ppt\/slides\/slide\d+\.xml$/ : /^word\/document\.xml$/)
    for (const { path, doc } of files) {
      const lines = nodes(doc, 'p')
        .map((p) =>
          nodes(p, 't')
            .map((t) => t.textContent)
            .join(''),
        )
        .filter(Boolean)
      if (lines.length)
        text += (ext === 'pptx' ? '幻灯片 ' + path.match(/\d+/)?.[0] + '\n' : '') + lines.join('\n') + '\n'
    }
  } else if (ext === 'xlsx')
    text = sheet(bytes)
      .map((c) => c.join(' '))
      .join('\n')
  else if (['txt', 'md', 'csv'].includes(ext || '')) text = decode(bytes)
  else throw Error('请转换成 PDF、PPTX、DOCX、XLSX、TXT、MD 或 CSV。')
  if (!text.trim()) throw Error('未检测到可读文字。扫描件请先识别文字，或粘贴正文。')
  if (text.length > 1200000) throw Error('文字超过 120 万字，请拆分文件。')
  return text.trim()
}
export type ImportRow = Omit<Log, 'id'>
export function parseRows(rows: string[][], today: string) {
  const [cols, ...body] = rows.filter((r) => r.some((v) => v?.trim()))
  if (!cols) throw Error('文件内容为空。')
  const find = (re: RegExp) => cols.findIndex((c) => re.test(c || ''))
  const date = find(/日期|开始时间|day|date|start/i),
    project = find(/项目|任务|科目|分类|标签|待办|名称|project|task|title/i),
    duration = find(/时长|分钟|duration|minutes|seconds/i)
  if (date < 0 || project < 0 || duration < 0) throw Error('需要日期、项目、时长三列。可下载模板后整理数据。')
  const time = find(/开始时间|start/i)
  const occurrences = new Map<string, number>()
  const result: ImportRow[] = []
  const issues: string[] = []
  for (const [n, row] of body.entries()) {
    const d = (row[date] || '').trim()
    const matched = d.match(/^(\d{4})[-\/年.](\d\d?)[-\/月.](\d\d?)/)
    const day = matched
      ? matched[1] + '-' + matched[2].padStart(2, '0') + '-' + matched[3].padStart(2, '0')
      : +d > 20000 && +d < 90000
        ? new Date((Math.floor(+d) - 25569) * 86400000).toISOString().slice(0, 10)
        : ''
    const raw = (row[duration] || '').trim()
    const parts = raw.split(/[:：]/).map(Number)
    let sec = NaN
    if (/^\d+(\.\d+)?$/.test(raw))
      sec = +raw * (/秒|seconds/i.test(cols[duration]) ? 1 : /小时/.test(cols[duration]) ? 3600 : 60)
    else if (/^\d+[:：]\d{1,2}([:：]\d{1,2})?$/.test(raw) && parts.slice(1).every((n) => n < 60))
      sec = parts.reduce((n, x) => 60 * n + x, 0)
    else if (/^(?:\d+(?:小时|时|h))?(?:\d+(?:分钟|分|m))?(?:\d+(?:秒|s))?$/i.test(raw.replaceAll(' ', ''))) {
      const r = raw.replaceAll(' ', '')
      sec =
        Number(r.match(/(\d+)(?:小时|时|h)/i)?.[1] || 0) * 3600 +
        Number(r.match(/(\d+)(?:分|m)/i)?.[1] || 0) * 60 +
        Number(r.match(/(\d+)(?:秒|s)/i)?.[1] || 0)
    }
    const name = row[project]?.trim()
    if (
      !name ||
      name.length > 100 ||
      !day ||
      day > today ||
      isNaN(Date.parse(day)) ||
      new Date(day).toISOString().slice(0, 10) !== day ||
      !(sec >= 1 && sec <= 86400)
    ) {
      issues.push('第 ' + (n + 2) + ' 行')
      continue
    }
    const start = (time < 0 ? d : row[time] || d).trim()
    const matchedTime = start.match(/(?:^|[T\s])([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?/)
    const clock = matchedTime
      ? [matchedTime[1].padStart(2, '0'), matchedTime[2], matchedTime[3] || '00'].join(':')
      : +start > 0 && +start % 1 && (+start < 1 || +start > 20000)
        ? new Date(Math.round((+start % 1) * 86400000)).toISOString().slice(11, 19)
        : ''
    const ms = Math.round(sec * 1000)
    const signature = JSON.stringify([day, name, ms])
    const ordinal = 1 + (occurrences.get(signature) || 0)
    if (!clock) occurrences.set(signature, ordinal)
    const stamp = clock || '#' + ordinal
    let remaining = ms
    if (clock) {
      const begin = new Date(day + 'T' + clock).getTime()
      const next = new Date(day + 'T00:00:00')
      next.setDate(next.getDate() + 1)
      const first = next.getTime() - begin
      if (first < ms && first > 0) {
        const second = new Date(Date.parse(day) + 86400000).toISOString().slice(0, 10)
        if (second > today || ms - first < 1000) {
          issues.push('第 ' + (n + 2) + ' 行')
          continue
        }
        result.push({ day, project: name, ms: first, source: '导入', stamp })
        result.push({ day: second, project: name, ms: ms - first, source: '导入', stamp: day + ' ' + stamp })
        remaining = 0
      }
    }
    if (remaining) result.push({ day, project: name, ms, source: '导入', stamp })
  }
  return { result, issues }
}
export async function importSheet(file: File, today: string) {
  if (file.size > 8 * 1024 ** 2) throw Error('表格请控制在 8 MB 以内。')
  const bytes = new Uint8Array(await file.arrayBuffer())
  return parseRows(
    /\.xlsx$/i.test(file.name)
      ? sheet(bytes)
      : Papa.parse<string[]>(decode(bytes), { skipEmptyLines: true }).data,
    today,
  )
}
export function download(name: string, content: string, type = 'text/plain') {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([name.endsWith('.csv') ? '\uFEFF' : '', content], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
