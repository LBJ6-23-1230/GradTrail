import { useEffect, useRef, useState } from 'react'
import { Check, Mic, Square, X, AudioLines } from 'lucide-react'
import './dictation.css'

type Recognition = {
  lang: string
  continuous: boolean
  interimResults: boolean
  start: () => void
  stop: () => void
  abort: () => void
  onresult: (event: { results: SpeechRecognitionResultList }) => void
  onerror: (event: { error: string }) => void
  onend: () => void
}
type Constructor = new () => Recognition
type Stage = 'closed' | 'ready' | 'recording' | 'stopping' | 'review'
const errors: Record<string, string> = {
  'audio-capture': '找不到麦克风，请检查设备。',
  'not-allowed': '未获得麦克风权限，请在浏览器中允许访问。',
  'service-not-allowed': '浏览器未开启听写服务。',
  'no-speech': '没有听到声音，请再试一次。',
  network: '语音服务暂时无法连接。',
}

// Recognition never sees a submit callback. Only an explicit acceptance modifies the editor.
export function useDictation(text: string, change: (next: string) => void, limit = 3000, disabled = false) {
  const win = window as Window & { SpeechRecognition?: Constructor; webkitSpeechRecognition?: Constructor }
  const Engine = win.SpeechRecognition || win.webkitSpeechRecognition
  const [stage, setStage] = useState<Stage>('closed')
  const [lang, choose] = useState('zh-CN')
  const [draft, edit] = useState('')
  const [warning, warn] = useState('')
  const current = useRef<Recognition | null>(null)
  const preview = useRef<HTMLTextAreaElement>(null)
  const timeout = useRef(0)
  const container = useRef<HTMLElement>(null)
  const open = stage !== 'closed'
  const active = stage === 'recording' || stage === 'stopping'
  function abort() {
    clearTimeout(timeout.current)
    const session = current.current
    current.current = null
    session?.abort()
  }
  function close() {
    abort()
    setStage('closed')
    edit('')
    warn('')
  }
  function review() {
    clearTimeout(timeout.current)
    current.current = null
    setStage('review')
  }
  function finish() {
    const session = current.current
    if (!session) return
    setStage('stopping')
    timeout.current = window.setTimeout(() => {
      if (session === current.current) {
        abort()
        review()
      }
    }, 2200)
    try {
      session.stop()
    } catch {
      abort()
      review()
    }
  }
  useEffect(
    () => () => {
      abort()
    },
    [],
  )
  useEffect(() => {
    if (!active) return
    const stop = () => {
      if (document.hidden) finish()
    }
    const pane = preview.current?.closest('.note-pane')
    const observer = new MutationObserver(() => {
      if (pane?.hasAttribute('hidden')) finish()
    })
    if (pane) observer.observe(pane, { attributes: true, attributeFilter: ['hidden'] })
    document.addEventListener('visibilitychange', stop)
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', stop)
    }
  }, [active])
  useEffect(() => {
    if (active && preview.current) preview.current.scrollTop = preview.current.scrollHeight
  }, [draft, active])
  useEffect(() => {
    if (stage === 'ready' || stage === 'recording') container.current?.scrollIntoView({ block: 'nearest' })
  }, [stage])
  function start() {
    if (!Engine || active) return
    warn('')
    const prefix = draft.trim()
    try {
      const session = new Engine()
      current.current = session
      session.lang = lang
      session.continuous = true
      session.interimResults = true
      session.onresult = (e) => {
        if (session !== current.current) return
        // The list includes earlier final results and the mutable interim suffix.
        const words = Array.from(e.results, (r) => r[0]?.transcript.trim() || '').filter(Boolean)
        const next = [prefix, ...words].filter(Boolean).join(lang === 'en-US' ? ' ' : '')
        if (next) edit(next)
      }
      session.onerror = (e) => {
        if (session !== current.current) return
        warn(errors[e.error] || '语音识别已中断。')
        review()
      }
      session.onend = () => {
        if (session === current.current) review()
      }
      setStage('recording')
      session.start()
    } catch {
      abort()
      warn('无法启动听写，请检查浏览器权限。')
      review()
    }
  }
  const value = draft.trim()
  const next = text + (/[\w]$/.test(text) && /^\w/.test(value) ? ' ' : '') + value
  const tooLong = next.length > limit
  const trigger = (
    <button
      type="button"
      className="dictate-btn"
      aria-label="语音输入"
      title="语音输入"
      aria-expanded={open}
      disabled={disabled || open}
      onClick={() => setStage('ready')}
    >
      <Mic size={17} />
      <span>语音</span>
    </button>
  )
  const panel = open && (
    <section
      ref={container}
      className="voice-check"
      data-unsaved={active || draft ? 'yes' : 'no'}
      aria-label="语音校对"
    >
      <div className="vc-line">
        <b aria-live="polite">
          <AudioLines size={17} />
          {active
            ? stage === 'stopping'
              ? '正在收尾…'
              : '正在听写…'
            : stage === 'review'
              ? '校对听写内容'
              : '语音输入'}
        </b>
        <select aria-label="听写语言" value={lang} disabled={active} onChange={(e) => choose(e.target.value)}>
          <option value="zh-CN">中文</option>
          <option value="en-US">English</option>
        </select>
        <button aria-label="取消听写" type="button" onClick={close}>
          <X size={17} />
        </button>
      </div>
      {(stage !== 'ready' || !Engine) && (
        <textarea
          ref={preview}
          rows={2}
          aria-label="语音草稿"
          readOnly={active}
          value={draft}
          onChange={(e) => edit(e.target.value)}
          placeholder={active ? '请说话，识别结果会显示在这里…' : '可在此修改或使用系统听写'}
        />
      )}
      <small role="status">
        {!Engine || warning
          ? (warning || '当前浏览器不支持听写。') + ' 可在草稿框使用系统听写（Windows 按 Win + H）。'
          : tooLong
            ? '超出 ' + (next.length - limit) + ' 个字符，请精简草稿。'
            : stage === 'ready'
              ? '浏览器可能使用在线语音识别。听写后可编辑，不会自动发送。'
              : active
                ? '停止后可编辑，当前内容尚未发送。'
                : '确认后追加到输入框，不会自动发送。'}
      </small>
      <div className="vc-line">
        {active ? (
          <button className="vc-stop" type="button" onClick={finish} disabled={stage === 'stopping'}>
            <Square size={12} fill="currentColor" />
            停止听写
          </button>
        ) : (
          <>
            {Engine && (
              <button className="vc-start" type="button" onClick={start}>
                <Mic size={14} />
                {draft ? '继续听写' : '开始听写'}
              </button>
            )}
            {draft && (
              <button type="button" onClick={() => edit('')}>
                清空
              </button>
            )}
            {(stage !== 'ready' || !Engine) && (
              <button
                className="vc-accept"
                disabled={disabled || !value || tooLong}
                type="button"
                onClick={() => {
                  change(next)
                  close()
                }}
              >
                <Check size={14} />
                确认填入
              </button>
            )}
          </>
        )}
      </div>
    </section>
  )
  return { panel, trigger, open }
}
