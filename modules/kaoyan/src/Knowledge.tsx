import { useState, useRef, useEffect } from 'react'
import {
  Plus,
  LibraryBig,
  NotebookPen,
  Trash2,
  Settings2,
  Upload,
  Send,
  Copy,
  BookOpen,
  Check,
  BookMarked,
  Sparkles,
  FileQuestion,
  FileText,
  PenLine,
  X,
} from 'lucide-react'
import { api, Empty, Modal, useRoom } from './context.tsx'
import { Files, Notes, type Draft } from './Journal.tsx'
import { Manage } from './Study.tsx'
import type { Material, Turn } from '../types.ts'
import { encode, extract } from './files.ts'
function Configure({ close }: { close: () => void }) {
  const { data: s, run, busy } = useRoom()
  return (
    <Modal title="配置模型服务" close={close}>
      <p>
        兼容 Chat Completions。可填自己的 DeepSeek
        服务或本机部署地址。密钥仅在当前服务进程中使用，重启后失效。长期配置见项目 .env.example。
      </p>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          if (await run('configure', Object.fromEntries(f), '模型已配置，使用前请勾选调用授权。')) close()
        }}
      >
        <label>
          API 地址
          <input name="url" required type="url" autoComplete="off" placeholder="https://你的服务地址/v1" />
        </label>
        <label>
          模型名称
          <input required name="name" placeholder="填写服务商提供的模型 ID" />
        </label>
        <label>
          API 密钥
          <input name="key" type="password" autoComplete="off" placeholder="本机部署可留空" />
        </label>
        <div className="row">
          <button className="primary" disabled={busy}>
            保存到本次运行
          </button>
          {s.temporary && (
            <button
              type="button"
              className="soft"
              onClick={async () => {
                await run('forget')
                close()
              }}
            >
              移除临时配置
            </button>
          )}
        </div>
      </form>
    </Modal>
  )
}
function Quiz({ turn, lib }: { turn: Turn; lib: string }) {
  const { run, busy } = useRoom()
  const [picks, answer] = useState<number[]>([])
  const qs = turn.quiz!,
    saved = turn.picks
  return (
    <div className="stack">
      {qs.map((q, i) => (
        <div key={i} className="quiz">
          <b>
            {i + 1}. {q.question}
          </b>
          {q.options.map((option, j) => (
            <label
              key={j}
              className={saved && q.correct === j ? 'right' : saved && saved[i] === j ? 'wrong' : ''}
            >
              <input
                type="radio"
                disabled={!!saved}
                checked={(saved || picks)[i] === j}
                name={turn.id + i}
                onChange={() =>
                  answer((old) => {
                    const next = old.slice()
                    next[i] = j
                    return next
                  })
                }
              />
              {String.fromCharCode(65 + j)}. {option}
            </label>
          ))}
          {saved && (
            <p>
              {saved[i] === q.correct ? '回答正确' : '正确答案 ' + String.fromCharCode(65 + q.correct)} ·{' '}
              {q.why}
            </p>
          )}
        </div>
      ))}
      {saved ? (
        <b>
          答对 {qs.filter((q, i) => q.correct === saved[i]).length} / {qs.length} 题
        </b>
      ) : (
        <button
          className="primary"
          disabled={busy || qs.some((_, i) => picks[i] === undefined)}
          onClick={() => run('grade', { lib, id: turn.id, picks }, '批改已保存')}
        >
          提交自测
        </button>
      )}
    </div>
  )
}
import { useDictation } from '../../../shared/Dictation.tsx'
export function Knowledge() {
  const { data: s, run, busy, notify } = useRoom()
  const target = location.hash.split('/')[2]
  const [selected, pick] = useState(
      s.libs.find((l) => l.turns.some((t) => t.id === target))?.id || s.libs[0]?.id || '',
    ),
    [scope, scopeTo] = useState(''),
    [manage, show] = useState(false),
    [config, setup] = useState(false),
    [write, compose] = useState(false),
    [permission, authorize] = useState(''),
    [open, toggle] = useState(false),
    [clip, sendClip] = useState<Draft>(),
    [question, ask] = useState(''),
    [loading, wait] = useState(false),
    [query, search] = useState('')
  const voice = useDictation(question, ask, 3000, busy)
  const cloud = !!s.model && permission === s.providerId
  const enable = (authorized: boolean) => authorize(authorized ? s.providerId : '')
  const [view, read] = useState<{ file: Material; text: string }>()
  const lib = s.libs.find((l) => l.id === selected) || s.libs[0]
  const restored = useRef(false)
  const bottom = useRef<HTMLDivElement>(null)
  const response = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!restored.current && target) {
      const item = document.getElementById('turn-' + target)
      restored.current = true
      if (item) {
        item.scrollIntoView({ block: 'start' })
        return
      }
    }
    if (bottom.current && response.current) response.current.scrollTop = response.current.scrollHeight
  }, [lib?.turns.length, lib?.id])
  useEffect(() => {
    scopeTo('')
    search('')
    ask('')
  }, [lib?.id])
  async function submit(mode: Turn['mode']) {
    if (voice.open || busy) return
    if (!lib || !lib.docs.length) return notify('先添加一份课件。')
    if (!question.trim() && mode === 'ask') return notify('请输入问题。')
    const success = await run('ask', {
      lib: lib.id,
      mode,
      doc: scope,
      question,
      cloud,
      providerId: s.providerId,
    })
    if (success) {
      ask('')
      search('')
    }
  }
  async function upload(file: File) {
    wait(true)
    try {
      const text = await extract(file)
      await run(
        'doc',
        { lib: lib.id, name: file.name.slice(0, 100), text, upload: await encode(file) },
        '课件已加入知识库',
      )
    } catch (e: any) {
      notify('无法提取课件 · ' + e.message)
    } finally {
      wait(false)
    }
  }
  const turns =
    lib?.turns.filter((t) => (t.question + t.answer).toLowerCase().includes(query.toLowerCase())) || []
  return (
    <div className={'knowledge ' + (open ? 'split' : '')}>
      <aside className="panel stack sources">
        <div className="between">
          <h2 className="inline">
            <LibraryBig size={18} />
            知识库
          </h2>
          <button className="icon" aria-label="管理知识库" onClick={() => show(true)}>
            <Settings2 />
          </button>
        </div>
        {lib ? (
          <select
            aria-label="当前知识库"
            disabled={voice.open || busy}
            value={lib.id}
            onChange={(e) => pick(e.target.value)}
          >
            {s.libs.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        ) : (
          <button className="primary" onClick={() => show(true)}>
            <Plus size={16} />
            新建知识库
          </button>
        )}
        {lib && (
          <>
            <label className="upload">
              <Upload size={20} />
              {loading ? '正在提取课件…' : '上传课件'}
              <input
                type="file"
                hidden
                disabled={loading || busy}
                aria-label="上传课件"
                accept=".pdf,.pptx,.docx,.xlsx,.txt,.md,.csv"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) upload(file)
                }}
              />
            </label>
            <small>PDF、PPTX、DOCX、XLSX、TXT、MD、CSV · 单份 25 MB</small>
            <button className="soft" onClick={() => compose(true)}>
              <PenLine size={14} />
              粘贴正文
            </button>
            <h3>资料来源 · {lib.docs.length}</h3>
            <div className="scroll-list">
              {lib.docs.map((d) => (
                <div key={d.id} className="between line">
                  <button
                    className="doc"
                    onClick={async () => {
                      try {
                        read({ file: d, text: (await api('text/' + d.id)).text })
                      } catch {
                        notify('读取失败')
                      }
                    }}
                  >
                    <FileText size={15} />
                    {d.name}
                  </button>
                  <button
                    aria-label="删除课件"
                    className="icon"
                    disabled={busy}
                    onClick={() => {
                      if (confirm('删除课件及原文件？已有对话的引用片段仍保留。')) {
                        if (scope === d.id) scopeTo('')
                        run('delete', { kind: 'doc', lib: lib.id, id: d.id })
                      }
                    }}
                  >
                    <Trash2 />
                  </button>
                </div>
              ))}
            </div>
          </>
        )}
        <button
          className="soft"
          onClick={() => {
            enable(false)
            setup(true)
          }}
        >
          <Settings2 size={15} />
          模型设置
        </button>
        {s.model && (
          <label className="inline">
            <input type="checkbox" checked={cloud} onChange={(e) => enable(e.target.checked)} />
            调用 {s.model}
          </label>
        )}
        <small>
          {cloud
            ? '仅在主动请求时发送问题、相关片段；提问时附上本库最近三轮问答。请确认课件可以发给该服务。'
            : '本地模式 · 检索原文、摘录和填空。长文总结会抽取代表片段。'}
        </small>
      </aside>
      <section className="panel chat">
        <div className="between wrap">
          <h2>{lib?.name || '课件研读'}</h2>
          <button className="soft" onClick={() => toggle(!open)}>
            <BookMarked size={16} />
            {open ? '收起笔记' : '侧栏笔记'}
          </button>
        </div>
        {lib && (
          <div className="row">
            <select aria-label="资料范围" value={scope} onChange={(e) => scopeTo(e.target.value)}>
              <option value="">全部课件</option>
              {lib.docs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <input
              className="find"
              placeholder={'搜索历史 · ' + lib.turns.length + ' 条'}
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </div>
        )}
        <div className="thread" ref={response}>
          {!turns.length && (
            <Empty>
              <BookOpen size={36} />
              <strong>{query ? '没有匹配记录' : '让课件变成复习题'}</strong>
              {!query &&
                '选择或新建一个知识库，上传资料后可以提问、总结和测试。回答附有原文片段，重点可以直接存入笔记。'}
            </Empty>
          )}
          {turns.map((t) => (
            <article key={t.id} id={'turn-' + t.id} className="turn stack">
              <div className="between">
                <b>{t.question}</b>
                <button
                  className="icon"
                  aria-label="删除历史"
                  onClick={() =>
                    confirm('删除此条问答及测试结果？') &&
                    run('delete', { kind: 'turn', lib: lib.id, id: t.id })
                  }
                >
                  <Trash2 />
                </button>
              </div>
              <small>
                {new Date(t.time).toLocaleString()} · {t.model} ·{' '}
                {t.mode === 'ask' ? '问答' : t.mode === 'quiz' ? '自测' : '总结'}
              </small>
              <div className="prose">{t.answer}</div>
              {t.quiz && <Quiz turn={t} lib={lib.id} />}
              <details>
                <summary>引用来源 · {t.refs.length} 个片段</summary>
                {t.refs.map((r, i) => (
                  <div className="reference" key={i}>
                    <b>
                      [{i + 1}] {r.name} · 片段 {r.part}
                    </b>
                    <p>{r.text}</p>
                  </div>
                ))}
              </details>
              <div className="row">
                <button
                  className="link"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(t.answer)
                      notify('已复制')
                    } catch {
                      notify('请选中文字后复制。')
                    }
                  }}
                >
                  <Copy size={14} />
                  复制
                </button>
                <button
                  className="link"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={(e) => {
                    const selection = getSelection()
                    const quote =
                      selection?.anchorNode &&
                      e.currentTarget.closest('article')?.contains(selection.anchorNode)
                        ? selection.toString()
                        : ''
                    const content =
                      quote ||
                      [
                        t.answer,
                        ...(t.quiz || []).map(
                          (q, i) =>
                            q.question +
                            (t.picks
                              ? '\n' + q.options[q.correct] + ' · ' + q.why
                              : '\n' + q.options.join(' / ')),
                        ),
                      ].join('\n\n')
                    toggle(true)
                    sendClip({
                      title: t.question.slice(0, 110),
                      text: content + '\n\n来源 · ' + [...new Set(t.refs.map((r) => r.name))].join('、'),
                      source: lib.name.slice(0, 200),
                    })
                  }}
                >
                  <NotebookPen size={14} />
                  摘录到笔记
                </button>
              </div>
            </article>
          ))}
          {busy && <p>正在处理…</p>}
          <div ref={bottom} />
        </div>
        {voice.panel}
        <div className="composer">
          <textarea
            placeholder="向课件提问，或填写想总结、出题的范围…"
            rows={2}
            readOnly={busy}
            value={question}
            maxLength={3000}
            onChange={(e) => ask(e.target.value)}
            onKeyDown={(e) => {
              if (e.ctrlKey && !e.nativeEvent.isComposing && e.key === 'Enter' && !busy) submit('ask')
            }}
          />
          <div className="row">
            {voice.trigger}
            <button className="soft" disabled={!lib || busy || voice.open} onClick={() => submit('summary')}>
              <Sparkles size={15} />
              总结
            </button>
            <button className="soft" disabled={!lib || busy || voice.open} onClick={() => submit('quiz')}>
              <FileQuestion size={15} />
              出题自测
            </button>
            <button className="primary" disabled={!lib || busy || voice.open} onClick={() => submit('ask')}>
              <Send size={15} />
              提问
            </button>
          </div>
        </div>
      </section>
      <aside className="note-pane" hidden={!open}>
        <div className="between">
          <b>侧栏笔记</b>
          <button aria-label="关闭侧栏" className="icon" onClick={() => toggle(false)}>
            <X />
          </button>
        </div>
        <Notes side clip={clip} consumed={() => sendClip(undefined)} />
      </aside>
      {manage && <Manage kind="library" created={pick} close={() => show(false)} />}
      {config && <Configure close={() => setup(false)} />}
      {view && (
        <Modal title={view.file.name} close={() => read(undefined)}>
          <small>{view.file.characters} 字符</small>
          {view.file.file && <Files files={[view.file.file]} />}
          <div className="prose">{view.text}</div>
        </Modal>
      )}
      {write && (
        <Modal title="粘贴课件正文" close={() => compose(false)}>
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault()
              if (
                await run(
                  'doc',
                  { lib: lib.id, ...Object.fromEntries(new FormData(e.currentTarget)) },
                  '课件已保存',
                )
              )
                compose(false)
            }}
          >
            <input required name="name" maxLength={100} placeholder="资料名称" />
            <textarea name="text" rows={10} required maxLength={1200000} placeholder="粘贴可检索的资料正文" />
            <button disabled={busy} className="primary">
              <Check size={16} />
              保存资料
            </button>
          </form>
        </Modal>
      )}
    </div>
  )
}
