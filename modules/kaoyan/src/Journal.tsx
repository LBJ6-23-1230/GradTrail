import { useDictation } from '../../../shared/Dictation.tsx'
import { useState, useEffect, useRef, type ClipboardEvent, type ReactNode } from 'react'
import {
  Anchor,
  ArrowDownToLine,
  ImagePlus,
  Paperclip,
  PenLine,
  Plus,
  Trash2,
  X,
  FolderOpen,
  BookMarked,
  Copy,
} from 'lucide-react'
import type { Attachment, RecordItem } from '../types.ts'
import { dateLabel, Empty, nameOf, useRoom } from './context.tsx'
import { Manage } from './Study.tsx'
import { download, encode } from './files.ts'
export const fileUrl = (file: Attachment) => './files/' + file.id
export function Files({ files }: { files: Attachment[] }) {
  return (
    <div className="files">
      {files.map((f) => (
        <a key={f.id} download={f.name} href={fileUrl(f)}>
          <ArrowDownToLine size={15} />
          {f.name} · {Math.ceil(f.size / 1024)} KB
        </a>
      ))}
    </div>
  )
}
export function Reading({ item }: { item: RecordItem }) {
  const chunks: ReactNode[] = []
  const seen = new Set<string>()
  let index = 0
  for (const match of item.text.matchAll(/!\[图片\]\(asset:([\w-]+)\)/g)) {
    const file = item.files.find((f) => f.id === match[1] && f.image)
    if (!file) continue
    seen.add(file.id)
    chunks.push(
      item.text.slice(index, match.index),
      <a key={match.index} href={fileUrl(file)} target="_blank" rel="noreferrer">
        <img src={fileUrl(file)} alt={file.name} />
      </a>,
    )
    index = match.index + match[0].length
  }
  chunks.push(item.text.slice(index))
  return (
    <>
      <div className="prose">
        {chunks}
        {item.files
          .filter((f) => f.image && !seen.has(f.id))
          .map((f) => (
            <img key={f.id} src={fileUrl(f)} alt={f.name} />
          ))}
      </div>
      <Files files={item.files} />
    </>
  )
}
export type Draft = {
  id?: string
  title?: string
  text?: string
  source?: string
  group?: string
  files?: Attachment[]
  day?: string
}
export function Editor({
  kind,
  draft,
  close,
}: {
  kind: 'notes' | 'bottles'
  draft: Draft
  close: (saved?: RecordItem) => void
}) {
  const { data: s, selected, run, notify, busy } = useRoom()
  const notes = kind === 'notes'
  const [title, setTitle] = useState(draft.title || ''),
    [text, set] = useState(draft.text || ''),
    [date, when] = useState(draft.day || (notes ? s.today : selected))
  const [group, choose] = useState(draft.group || 'inbox'),
    [keep, retain] = useState(draft.files || []),
    [files, add] = useState<{ file: File; id: string }[]>([]),
    [loading, wait] = useState(false)
  const box = useRef<HTMLTextAreaElement>(null)
  const [lastClip, setClip] = useState(draft.text)
  useEffect(() => {
    if (draft.text !== lastClip && draft.text) {
      set((t) => t + '\n\n' + draft.text?.slice((lastClip?.length || 0) + 1))
      setClip(draft.text)
    }
  }, [draft.text])
  const voice = useDictation(text, set, 150000, busy || loading)
  function attach(list: File[]) {
    const items = list.map((file) => ({ file, id: crypto.randomUUID() }))
    if (
      [...files, ...items].reduce((n, i) => n + i.file.size, 0) > 30 * 1024 ** 2 ||
      items.some((i) => i.file.size > 25 * 1024 ** 2)
    )
      return notify('每个文件最大 25 MB，每次合计最大 30 MB。')
    if (items.length + files.length > 20) return notify('一次最多添加 20 个文件。')
    const placeholders = items
      .filter((i) => /^image\/(jpeg|png|gif|webp)$/.test(i.file.type))
      .map((i) => '\n![图片](asset:' + i.id + ')\n')
      .join('')
    if (placeholders) {
      const at = box.current?.selectionStart ?? text.length
      set((t) => t.slice(0, at) + placeholders + t.slice(at))
    }
    add((old) => [...old, ...items])
  }
  function paste(e: ClipboardEvent) {
    if (e.clipboardData.files.length) {
      e.preventDefault()
      attach(Array.from(e.clipboardData.files))
    }
  }
  function remove(id: string) {
    retain(keep.filter((f) => f.id !== id))
    add(files.filter((f) => f.id !== id))
    set(text.replaceAll('![图片](asset:' + id + ')', ''))
  }
  const dirty =
    voice.open ||
    !!(draft.source && !draft.id) ||
    date !== (draft.day || (notes ? s.today : selected)) ||
    text !== (draft.text || '') ||
    title !== (draft.title || '') ||
    files.length > 0 ||
    keep.length !== (draft.files || []).length ||
    group !== (draft.group || 'inbox')
  useEffect(() => {
    function guard(e: BeforeUnloadEvent) {
      if (dirty) {
        e.preventDefault()
        e.returnValue = true
      }
    }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [dirty])
  async function save() {
    wait(true)
    try {
      const uploads = await Promise.all(files.map((f) => encode(f.file, f.id)))
      const result = await run(
        'journal',
        {
          kind,
          title,
          text,
          day: date,
          id: draft.id || '',
          group: notes ? group : '',
          source: draft.source || '',
          keep: keep.map((f) => f.id),
          uploads,
        },
        notes ? '笔记已保存' : '已存入 ' + date + ' 的漂流瓶',
      )
      if (result) close(result[kind][0])
    } catch (e: any) {
      notify(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <div
      className="stack editor"
      data-unsaved={dirty || (draft.source && !draft.id) ? 'yes' : 'no'}
      onPaste={paste}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        attach(Array.from(e.dataTransfer.files))
      }}
    >
      <div className="between">
        <h2>{notes ? '编辑笔记' : '写入漂流瓶'}</h2>
        <button
          className="icon"
          aria-label="取消编辑"
          onClick={() => {
            if ((!dirty && !draft.source) || confirm('放弃未保存的编辑？')) close()
          }}
        >
          <X />
        </button>
      </div>
      <input
        placeholder={notes ? '笔记标题' : '成果标题（选填）'}
        value={title}
        maxLength={140}
        onChange={(e) => setTitle(e.target.value)}
      />
      {notes ? (
        <select aria-label="笔记分组" value={group} onChange={(e) => choose(e.target.value)}>
          {s.groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      ) : (
        <input
          type="date"
          aria-label="存入日期"
          value={date}
          max={s.today}
          onChange={(e) => when(e.target.value)}
        />
      )}
      {draft.source && <small>{draft.source}</small>}
      {voice.panel}
      <textarea
        ref={box}
        rows={notes ? 12 : 7}
        placeholder={
          notes
            ? '输入笔记，支持粘贴文字和截图…'
            : '今天学会了什么？可直接输入、语音听写、粘贴截图或拖入文件…'
        }
        value={text}
        onChange={(e) => set(e.target.value)}
        maxLength={150000}
      />
      <div className="row">
        {voice.trigger}
        {[true, false].map((image) => (
          <label className="soft" key={String(image)}>
            {image ? <ImagePlus size={16} /> : <Paperclip size={16} />}
            {image ? '插入图片' : '添加附件'}
            <input
              hidden
              aria-label={image ? '插入图片' : '添加附件'}
              type="file"
              accept={image ? 'image/png,image/jpeg,image/webp,image/gif' : undefined}
              multiple
              onChange={(e) => {
                attach(Array.from(e.target.files || []))
                e.target.value = ''
              }}
            />
          </label>
        ))}
      </div>
      <div className="row">
        {keep.map((f) => (
          <div className="mini" key={f.id}>
            {f.image ? <img src={fileUrl(f)} alt={f.name} /> : f.name}
            <button className="icon" aria-label="移除附件" onClick={() => remove(f.id)}>
              <X />
            </button>
          </div>
        ))}
        {files.map(({ id, file }) => (
          <div className="mini" key={id}>
            {file.type.startsWith('image/') ? <Preview file={file} /> : file.name}
            <button aria-label="移除附件" className="icon" onClick={() => remove(id)}>
              <X />
            </button>
          </div>
        ))}
      </div>
      <button
        className="primary"
        disabled={voice.open || loading || busy || !date || (!text.trim() && !files.length && !keep.length)}
        onClick={save}
      >
        {notes ? '保存笔记' : '存入漂流瓶'}
      </button>
    </div>
  )
}
function Preview({ file }: { file: File }) {
  const [src, url] = useState('')
  useEffect(() => {
    const value = URL.createObjectURL(file)
    url(value)
    return () => URL.revokeObjectURL(value)
  }, [file])
  return src ? <img src={src} alt={file.name} /> : null
}
export function Bottles() {
  const { data: s, selected: d, select, run } = useRoom()
  const [draft, edit] = useState<Draft | null>(null)
  const list = s.bottles.filter((b) => b.day === d)
  const days = [...new Set([s.today, ...s.bottles.map((b) => b.day), d])].sort().reverse()
  return (
    <div className="journal">
      <aside className="stack">
        <section className="panel bottle-cover">
          <img src="./bottle.svg" alt="装着信笺的漂流瓶" />
          <h2>{dateLabel(d)}的漂流瓶</h2>
          <p>已装入 {list.length} 条学习成果</p>
          <input
            type="date"
            disabled={!!draft}
            value={d}
            max={s.today}
            onChange={(e) => {
              if (e.target.value && e.target.value <= s.today) select(e.target.value)
            }}
          />
          <button className="primary" disabled={!!draft} onClick={() => edit({ day: d })}>
            <Plus size={16} />
            记录成果
          </button>
        </section>
        <div className="panel stack">
          <h3>时光档案</h3>
          {days.map((day) => (
            <button
              className={day === d ? 'list-item active' : 'list-item'}
              disabled={!!draft}
              key={day}
              onClick={() => select(day)}
            >
              {day}
              <span>{s.bottles.filter((b) => b.day === day).length} 条</span>
            </button>
          ))}
        </div>
      </aside>
      <div className="stack">
        {draft && (
          <section className="panel">
            <Editor
              kind="bottles"
              draft={draft}
              close={(item) => {
                if (item) select(item.day)
                edit(null)
              }}
            />
          </section>
        )}
        {!draft && !list.length && (
          <div className="panel empty">
            <Anchor size={38} />
            <h2>今天的收获，留给以后的自己</h2>
            <p>上传复习资料，写一段总结，或用语音记录灵感。</p>
            <button className="soft" onClick={() => edit({ day: d })}>
              写下第一条
            </button>
          </div>
        )}
        {list.map((item) => (
          <article className="panel stack" key={item.id}>
            <div className="between">
              <div>
                <h2>{item.title}</h2>
                <small>{new Date(item.updated).toLocaleString()}</small>
              </div>
              <div className="inline">
                <button className="icon" disabled={!!draft} aria-label="编辑成果" onClick={() => edit(item)}>
                  <PenLine />
                </button>
                <button
                  className="icon"
                  disabled={!!draft}
                  aria-label="删除成果"
                  onClick={() =>
                    confirm('删除这条成果及其附件？') && run('delete', { kind: 'bottles', id: item.id })
                  }
                >
                  <Trash2 />
                </button>
              </div>
            </div>
            <Reading item={item} />
          </article>
        ))}
      </div>
    </div>
  )
}
export function Notes({
  side = false,
  clip,
  consumed,
}: {
  side?: boolean
  clip?: Draft
  consumed?: () => void
}) {
  const { data: s, run } = useRoom()
  const [draft, edit] = useState<Draft | null>(null),
    [id, pick] = useState(''),
    [group, setGroup] = useState(''),
    [query, search] = useState(''),
    [manage, open] = useState(false)
  useEffect(() => {
    if (clip) {
      edit((old) => (old ? { ...old, text: (old.text || '') + '\n' + clip.text } : clip))
      consumed?.()
    }
  }, [clip])
  const rows = s.notes.filter(
    (n) =>
      (!group || n.group === group) &&
      (n.title + n.text + n.source).toLowerCase().includes(query.trim().toLowerCase()),
  )
  const current = rows.find((n) => n.id === id) || rows[0]
  return (
    <div className={side ? 'side-notes stack' : 'journal notes'}>
      {(!side || !draft) && (
        <aside className="panel stack">
          <div className="between">
            <h2 className="inline">
              <BookMarked size={18} />
              笔记本
            </h2>
            <button className="icon" aria-label="管理分组" onClick={() => open(true)} disabled={!!draft}>
              <FolderOpen />
            </button>
          </div>
          <button className="primary" disabled={!!draft} onClick={() => edit({ group: group || 'inbox' })}>
            <Plus size={16} />
            新建笔记
          </button>
          <select
            aria-label="筛选分组"
            disabled={!!draft}
            value={group}
            onChange={(e) => setGroup(e.target.value)}
          >
            <option value="">全部分组</option>
            {s.groups.map((g) => (
              <option value={g.id} key={g.id}>
                {g.name}
              </option>
            ))}
          </select>
          <input
            placeholder="搜索笔记…"
            value={query}
            disabled={!!draft}
            onChange={(e) => search(e.target.value)}
          />
          <div className="scroll-list">
            {rows.map((n) => (
              <button
                className={'note-row ' + (n.id === current?.id ? 'active' : '')}
                disabled={!!draft}
                key={n.id}
                onClick={() => pick(n.id)}
              >
                <b>{n.title}</b>
                <small>
                  {nameOf(s.groups, n.group)} · {n.day}
                </small>
              </button>
            ))}
          </div>
          {manage && (
            <Manage
              kind="group"
              close={() => {
                setGroup('')
                open(false)
              }}
            />
          )}
        </aside>
      )}
      <section className="panel stack">
        {draft ? (
          <Editor
            kind="notes"
            draft={draft}
            close={(saved) => {
              if (saved) {
                search('')
                setGroup('')
                pick(saved.id)
              }
              edit(null)
            }}
          />
        ) : current ? (
          <>
            <div className="between wrap">
              <h2>{current.title}</h2>
              <div className="inline">
                <button className="link" onClick={() => edit(current)}>
                  <PenLine size={14} />
                  编辑
                </button>
                <button
                  aria-label="导出 Markdown"
                  className="icon"
                  onClick={() =>
                    download(
                      current.title + '.md',
                      '# ' + current.title + '\n\n' + current.text + '\n\n' + current.source,
                    )
                  }
                >
                  <Copy />
                </button>
                <button
                  className="icon"
                  aria-label="删除笔记"
                  onClick={() =>
                    confirm('删除此笔记及附件？') && run('delete', { kind: 'notes', id: current.id })
                  }
                >
                  <Trash2 />
                </button>
              </div>
            </div>
            <small>
              {current.source || nameOf(s.groups, current.group)} ·{' '}
              {new Date(current.updated).toLocaleString()}
            </small>
            <Reading item={current} />
          </>
        ) : (
          <Empty>新建笔记，或在知识库中把重点摘录到这里。</Empty>
        )}
      </section>
    </div>
  )
}
