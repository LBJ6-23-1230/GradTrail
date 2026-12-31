import { accountStorage } from '../../../shared/browser.ts'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  Check,
  Expand,
  Maximize2,
  Minimize2,
  Moon,
  CloudRain,
  Trees,
  Sunset,
  ChevronRight,
  Volume2,
  VolumeX,
  Pause,
  Play,
  Square,
  Sunrise,
  Waves,
} from 'lucide-react'
import { activeTime, clock, type Timer } from '../types.ts'
import { nameOf, useRoom } from './context.tsx'
import { renderWater } from './lake.ts'
import { renderWeather } from './weather.ts'
import { createAmbience } from './ambience.ts'
import './scenery.css'

const views = [
  {
    id: 'alpine',
    name: '雪山晨光',
    src: './alpine.png',
    line: 0.635,
    anchor: 0.75,
    Icon: Sunrise,
    sound: 'wind',
    audio: '山风',
    caption: '晨光掠过雪峰，湖水泛起涟漪',
  },
  {
    id: 'moon',
    name: '月下静湖',
    src: './moon.png',
    line: 0.692,
    anchor: 0.16,
    Icon: Moon,
    sound: 'water',
    audio: '湖水',
    caption: '月影落在湖面，远处亮起灯火',
  },
  {
    id: 'rain',
    name: '雨天自习室',
    src: './rain.png',
    anchor: 0.12,
    Icon: CloudRain,
    sound: 'rain',
    audio: '窗边雨声',
    caption: '窗外落雨，桌上留着一盏暖灯',
  },
  {
    id: 'forest',
    name: '晨光森林',
    src: './forest.png',
    anchor: 0.69,
    Icon: Trees,
    sound: 'leaves',
    audio: '林间风声',
    caption: '阳光穿过枝叶，照亮林间小径',
  },
  {
    id: 'sea',
    name: '日落海边',
    src: './sea.png',
    line: 0.5,
    anchor: 0.21,
    Icon: Sunset,
    sound: 'surf',
    audio: '海浪',
    caption: '夕阳沉入海面，潮水轻拍沙滩',
  },
] as const
type View = (typeof views)[number]
const sceneKey = 'pace.scenery.scene'
function initialScene() {
  try {
    const id = accountStorage.getItem(sceneKey)
    return (
      views.find((item) => item.id === id) ??
      views[Number(accountStorage.getItem('pace.scenery.night') === 'true')]
    )
  } catch {
    return views[0]
  }
}
function useChoice(key: string, initial: boolean) {
  const [yes, set] = useState(() => {
    try {
      return JSON.parse(accountStorage.getItem('pace.scenery.' + key) ?? String(initial)) === true
    } catch {
      return initial
    }
  })
  function save(value: boolean) {
    set(value)
    try {
      accountStorage.setItem('pace.scenery.' + key, String(value))
    } catch {
      /* private session */
    }
  }
  return [yes, save] as const
}
function useLandscape() {
  const [view, select] = useState<View>(initialScene)
  function change(next: View) {
    select(next)
    try {
      accountStorage.setItem(sceneKey, next.id)
    } catch {
      /* per-session selection */
    }
  }
  return { view, change }
}
function Backdrop({
  view,
  animated,
  fallback,
}: {
  view: (typeof views)[number]
  animated: boolean
  fallback: () => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const image = useRef<HTMLImageElement>(null)
  const [ready, show] = useState(false)
  const fail = useRef(fallback)
  fail.current = fallback
  useEffect(() => {
    let dispose: (() => void) | undefined
    let alive = true
    show(false)
    const lost = () => {
      if (alive) {
        show(false)
        fail.current()
      }
    }
    const img = image.current
    if (animated && img)
      img
        .decode()
        .then(() => {
          if (!alive || !canvas.current) return
          dispose =
            'line' in view
              ? renderWater(canvas.current, img, view.line, view.anchor, view.id === 'sea', lost)
              : renderWeather(canvas.current, img, view.id, view.anchor)
          show(true)
        })
        .catch((error) => {
          if (alive) console.warn('Scene fallback', error)
          lost()
        })
    return () => {
      alive = false
      dispose?.()
    }
  }, [animated, view])
  return (
    <div className="lake" data-view={view.id} aria-hidden="true">
      <img
        ref={image}
        src={view.src}
        style={{ objectPosition: view.anchor * 100 + '% ' + ('line' in view ? view.line * 100 : 50) + '%' }}
        alt=""
      />
      {animated && <canvas ref={canvas} style={{ opacity: ready ? 1 : 0 }} />}
    </div>
  )
}

function Sound({ view, playing }: { view: View; playing: boolean }) {
  const audio = useRef<ReturnType<typeof createAmbience> | null>(null)
  const [on, toggle] = useState(false)
  const [error, setError] = useState(false)
  const [level, volume] = useState(30)
  useEffect(
    () => () => {
      audio.current?.close()
      audio.current = null
    },
    [],
  )
  useEffect(() => {
    audio.current?.set(view.sound, on && playing ? level / 100 : 0)
  }, [view, playing, on, level])
  async function enable() {
    if (on) {
      toggle(false)
      audio.current?.close()
      audio.current = null
      return
    }
    try {
      audio.current ??= createAmbience()
      await audio.current.start()
      toggle(true)
      setError(false)
    } catch {
      audio.current?.close()
      audio.current = null
      setError(true)
    }
  }
  return (
    <div className="scene-audio">
      <button
        type="button"
        title={on ? '关闭' + view.audio : '开启' + view.audio}
        aria-label={on ? '关闭环境声' : '开启环境声'}
        aria-pressed={on}
        onClick={enable}
      >
        {on ? <Volume2 size={18} /> : <VolumeX size={18} />}
      </button>
      {on && (
        <label className="scene-level">
          {playing ? view.audio : '已静音'}
          <input
            type="range"
            aria-label="环境声音量"
            min="1"
            max="100"
            value={level}
            onChange={(e) => volume(+e.target.value)}
          />
        </label>
      )}
      {error && (
        <span role="status" className="scene-level">
          当前无法播放环境声
        </span>
      )}
    </div>
  )
}
type Landscape = ReturnType<typeof useLandscape>
function Immersion({
  timer,
  landscape,
  exit,
}: {
  timer: Timer | null
  landscape: Landscape
  exit: () => void
}) {
  const { data, now, run, busy, message } = useRoom()
  const dialog = useRef<HTMLDialogElement>(null)
  const [motion, animate] = useChoice('motion', !matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [failed, fail] = useState('')
  const [fullscreen, screen] = useState(!!document.fullscreenElement)
  const [hint, showHint] = useState('')
  const [preview, select] = useState(landscape.view)
  const view = timer ? landscape.view : preview
  const change = timer ? landscape.change : select
  const unavailable = failed === view.id
  const elapsed = timer ? activeTime(timer, now) : 0
  const time = clock(timer?.limit ? Math.max(0, timer.limit - elapsed) : elapsed)
  const progress = timer?.limit ? Math.min(1, elapsed / timer.limit) : 0
  useEffect(() => {
    const el = dialog.current!
    const entered = !!document.fullscreenElement
    const sync = () => screen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', sync)
    el.showModal()
    return () => {
      el.close()
      document.removeEventListener('fullscreenchange', sync)
      if (!entered && document.fullscreenElement) document.exitFullscreen().catch(() => {})
    }
  }, [])
  return (
    <dialog
      className="immersion"
      aria-label={timer ? '沉浸专注' : '场景预览'}
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault()
        exit()
      }}
    >
      <Backdrop key={view.id} view={view} animated={motion && !unavailable} fallback={() => fail(view.id)} />
      <div className="scene-top">
        <button type="button" onClick={exit} title={timer ? '退出风景，保留当前计时' : '放弃预览'}>
          <ArrowLeft size={17} />
          {timer ? '退出风景' : '返回计时'}
        </button>
        <div>
          <Sound view={view} playing={!timer || !!timer.start} />
          <button
            type="button"
            disabled={unavailable}
            aria-pressed={!unavailable && motion}
            onClick={() => animate(!motion)}
            title={unavailable ? '该场景已切换为静态画面' : '切换场景动效'}
          >
            <Waves size={18} />
            {unavailable || !motion ? '静态' : '动态'}
          </button>
          {document.fullscreenEnabled && (
            <button
              aria-label={fullscreen ? '退出全屏' : '全屏'}
              onClick={async () => {
                try {
                  if (document.fullscreenElement) await document.exitFullscreen()
                  else await document.documentElement.requestFullscreen()
                  showHint('')
                } catch {
                  showHint('浏览器未允许全屏，可继续在窗口中专注。')
                }
              }}
            >
              {fullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
            </button>
          )}
        </div>
      </div>
      {timer && (
        <div className="scene-time">
          <div className="scene-project">
            <span className={timer.start ? '' : 'rest'} />
            {nameOf(data.projects, timer.project)}
            <i />
            {timer.start ? (timer.limit ? '倒计时' : '正计时') : '已暂停'}
          </div>
          <div className="scene-clock" role="timer" aria-label={time}>
            {time.split(':').map((piece, index) => (
              <span key={index}>{piece}</span>
            ))}
          </div>
          {timer.limit > 0 && (
            <div className="scene-line">
              <div style={{ transform: 'scaleX(' + progress + ')' }} />
            </div>
          )}
        </div>
      )}
      <div className="scene-bottom">
        {timer ? (
          <div className="scene-controls">
            <button disabled={busy} onClick={() => run(timer.start ? 'pause' : 'resume', { id: timer.id })}>
              {timer.start ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
              {timer.start ? '暂停' : '继续计时'}
            </button>
            <button disabled={busy} onClick={() => run('stop', { id: timer.id }, '专注已结算')}>
              <Square size={14} fill="currentColor" />
              结束计时
            </button>
          </div>
        ) : (
          <div className="scene-about">
            <h2>
              <view.Icon size={25} />
              {view.name}
            </h2>
            <p>{view.caption}</p>
            <button
              onClick={() => {
                landscape.change(view)
                exit()
              }}
            >
              <Check size={16} />
              选用场景
            </button>
          </div>
        )}
        <div className="scene-tabs" role="group" aria-label="选择风景">
          {views.map((item) => (
            <button
              key={item.id}
              aria-label={item.name}
              title={item.name}
              aria-pressed={item === view}
              onClick={() => change(item)}
            >
              <img src={item.src} alt="" style={{ objectPosition: item.anchor * 100 + '% center' }} />
              <span>{item.name}</span>
            </button>
          ))}
        </div>
      </div>
      {(hint || message) && (
        <div className="scene-hint" role="status">
          {hint || message}
        </div>
      )}
    </dialog>
  )
}

export function useScenery(timer: Timer | null) {
  const landscape = useLandscape()
  const [auto, choose] = useChoice('auto', true)
  const [active, open] = useState('')
  const { view } = landscape
  const [preview, show] = useState(false)
  function started(id: string) {
    if (auto) open(id)
  }
  const picker = (
    <div className="scenery-choice">
      <img src={view.src} alt="" />
      <button
        className="scenery-label"
        aria-label={timer ? '查看当前风景' : '选择专注场景'}
        onClick={() => (timer ? open(timer.id) : show(true))}
      >
        <view.Icon size={22} />
        <div>
          <b>{view.name}</b>
          <small>
            {timer ? '沉浸风景' : '预览与切换'}
            <ChevronRight size={13} />
          </small>
        </div>
      </button>
      {timer ? (
        <button type="button" onClick={() => open(timer.id)}>
          <Expand size={15} />
          进入风景
        </button>
      ) : (
        <button
          type="button"
          role="switch"
          aria-checked={auto}
          aria-label="开始专注时进入风景"
          onClick={() => choose(!auto)}
        >
          开始时进入 <i>{auto && <Check size={12} />}</i>
        </button>
      )}
    </div>
  )
  const modal =
    !timer && preview ? (
      <Immersion timer={null} landscape={landscape} exit={() => show(false)} />
    ) : timer && active === timer.id ? (
      <Immersion landscape={landscape} timer={timer} exit={() => open('')} />
    ) : null
  return { started, picker, modal }
}
