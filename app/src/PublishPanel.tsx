import { useEffect, useState } from 'react'
import type { Draft, PlatformKey } from './types'
import './PublishPanel.css'

const ENGINE = 'http://127.0.0.1:8787'
const MOCK = 'http://127.0.0.1:8788'

type Platform = 'xiaohongshu' | 'douyin' | 'bilibili' | 'wechat'

const PLATFORMS: Array<{ key: Platform; name: string; icon: string; color: string }> = [
  { key: 'xiaohongshu', name: '小红书', icon: '红', color: '#ff2e4d' },
  { key: 'douyin', name: '抖音', icon: '抖', color: '#2b2b30' },
  { key: 'bilibili', name: 'B站', icon: 'B', color: '#00a1d6' },
  { key: 'wechat', name: '视频号', icon: '微', color: '#07c160' },
]

interface AuthStatus {
  platform: Platform
  authorized: boolean
}

interface Result {
  platform: Platform
  ok: boolean
  url?: string
  error?: string
  elapsedMs: number
  demo?: boolean
}

interface Props {
  draft: Draft
  /** 各平台适配后的成品内容（键为界面平台键，视频号是 channels） */
  adapted: Record<PlatformKey, { title: string; body: string; topics: string[] }>
}

export default function PublishPanel({ draft, adapted }: Props) {
  const [demo, setDemo] = useState(true)
  const [selected, setSelected] = useState<Set<Platform>>(new Set(['douyin', 'xiaohongshu']))
  const [auth, setAuth] = useState<AuthStatus[]>([])
  const [media, setMedia] = useState<string[]>([])
  const [engineOn, setEngineOn] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [results, setResults] = useState<Result[]>([])
  const [note, setNote] = useState('')

  // 探测引擎是否启动，并拉取授权状态
  const refresh = async () => {
    try {
      const r = await fetch(`${ENGINE}/api/status`, { signal: AbortSignal.timeout(1500) })
      const data = await r.json()
      setAuth(data.status || [])
      setEngineOn(true)
      setNote('')
    } catch {
      setEngineOn(false)
      setAuth(PLATFORMS.map(p => ({ platform: p.key, authorized: false })))
    }
  }
  useEffect(() => { refresh() }, [])

  const toggle = (p: Platform) => {
    setSelected(prev => {
      const next = new Set(prev)
      next.has(p) ? next.delete(p) : next.add(p)
      return next
    })
  }

  const pickMedia = async () => {
    // 桌面版用 Tauri 的对话框；浏览器里退化为 input（见下方隐藏 input）
    ;(document.getElementById('media-input') as HTMLInputElement)?.click()
  }

  const onMediaChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).map(f => (f as File & { path?: string }).path || f.name)
    setMedia(files)
  }

  const authorized = (p: Platform) => auth.find(a => a.platform === p)?.authorized || false

  // 纯本地演示：引擎未启动时，在浏览器/WebView 内模拟逐个平台发布，桌面版双击即可用
  const localPublish = async () => {
    setPublishing(true)
    setResults([])
    setNote('')
    const out: Result[] = []
    for (const p of [...selected]) {
      const ms = 500 + Math.floor(Math.random() * 500)
      await new Promise(r => setTimeout(r, ms))
      out.push({ platform: p, ok: true, demo: true, elapsedMs: ms })
      setResults([...out])
    }
    setPublishing(false)
    setNote(`完成：成功 ${out.length} 个（本地演示，未真发到平台，无需启动引擎）`)
  }

  const doPublish = async () => {
    if (selected.size === 0) { setNote('请先勾选至少一个平台'); return }
    if (!engineOn) {
      // 演示模式下引擎没启动也能玩：纯前端模拟
      if (demo) { await localPublish(); return }
      setNote('发布引擎未启动。请在终端运行 npm run start（publisher 目录），或打开演示模式。'); return
    }
    if (!demo) {
      const unauth = [...selected].filter(p => !authorized(p))
      if (unauth.length) {
        setNote(`这些平台还没授权：${unauth.map(p => PLATFORMS.find(x => x.key === p)?.name).join('、')}。请先授权，或打开演示模式。`)
        return
      }
    }

    setPublishing(true)
    setResults([])
    setNote('')

    // 每个平台用它自己适配后的文案 + 选中的素材
    const targets = [...selected].map(p => {
      // 引擎平台键 → 界面适配键
      const adaptedKey: PlatformKey = p === 'wechat' ? 'channels' : p as PlatformKey
      const a = adapted[adaptedKey]
      return {
        platform: p,
        content: {
          title: a?.title || draft.title,
          body: a?.body || draft.body,
          tags: a?.topics || draft.topics,
          media,
          kind: draft.contentType,
        },
      }
    })
    // 全局兜底内容（引擎要求必填）
    const content = {
      title: draft.title, body: draft.body, tags: draft.topics,
      media, kind: draft.contentType,
    }

    try {
      const r = await fetch(`${ENGINE}/api/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content,
          targets,
          options: demo ? { mockBaseUrl: MOCK, headless: true, jitterMs: [400, 800], retries: 0 } : {},
        }),
      })
      const report = await r.json()
      if (report.error) { setNote(`发布出错：${report.error}`); return }
      setResults(report.results || [])
      setNote(`完成：成功 ${report.succeeded} 个，失败 ${report.failed} 个${demo ? '（演示模式，未真发到平台）' : ''}`)
    } catch (e) {
      setNote(`连接引擎失败：${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setPublishing(false)
    }
  }

  const startLogin = async (p: Platform) => {
    try {
      const r = await fetch(`${ENGINE}/api/login/start`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ platform: p }),
      })
      const data = await r.json()
      setNote(data.message || '已打开登录页')
      // 用户扫码后由外部确认；这里用轮询模拟"保存授权"触发
      setTimeout(async () => {
        await fetch(`${ENGINE}/api/login/save`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ platform: p }),
        })
        refresh()
      }, 12000)
    } catch {
      setNote('引擎未启动，无法授权')
    }
  }

  return (
    <section className="publish-panel">
      <div className="panel-head">
        <div>
          <h2>一键发布</h2>
          <p className="sub">勾选平台，填一次内容，同时发布</p>
        </div>
        <label className="demo-switch" title="演示模式用本地模拟后台，不碰真实账号">
          <input type="checkbox" checked={demo} onChange={e => setDemo(e.target.checked)} />
          <span className="track" />
          <span>演示模式</span>
        </label>
      </div>

      <div className="engine-state">
        <span className={`engine-dot ${engineOn ? 'on' : ''}`} />
        {engineOn ? '发布引擎已连接 · 可演示 / 真实发布'
          : demo ? '纯本地演示模式 · 无需引擎即可体验'
          : '引擎未启动 · 关掉演示模式需先在终端运行 npm run start'}
      </div>

      <div className="publish-section-title">发布到（可多选）</div>
      <div className="platform-grid">
        {PLATFORMS.map(p => {
          const isSel = selected.has(p.key)
          const authOk = authorized(p.key)
          return (
            <button
              key={p.key}
              className={`platform-card ${isSel ? 'selected' : ''}`}
              style={{ '--pc': p.color } as React.CSSProperties}
              onClick={() => toggle(p.key)}
            >
              <span className="pc-icon">{p.icon}</span>
              <span className="pc-name">{p.name}</span>
              <span className="pc-status">
                {demo ? '演示' : authOk ? '已授权' : '未授权'}
              </span>
              {isSel && <span className="pc-check">✓</span>}
            </button>
          )
        })}
      </div>

      {!demo && (
        <div className="auth-row">
          {PLATFORMS.filter(p => !authorized(p.key)).map(p => (
            <button key={p.key} className="auth-btn" onClick={() => startLogin(p.key)}>
              授权 {p.name}
            </button>
          ))}
        </div>
      )}

      <div className="publish-section-title">素材（{draft.contentType === 'video' ? '视频' : '图片'}，可选）</div>
      <button className="media-pick" onClick={pickMedia}>
        <span className="media-plus">+</span>
        {media.length ? `已选 ${media.length} 个文件` : '选择本地图片/视频'}
      </button>
      <input id="media-input" type="file" multiple hidden
        accept={draft.contentType === 'video' ? 'video/*' : 'image/*'}
        onChange={onMediaChange} />

      {media.length > 0 && (
        <div className="media-list">
          {media.map((m, i) => <span className="media-chip" key={i}>{m.split('/').pop()}</span>)}
        </div>
      )}

      <button className="publish-go" onClick={doPublish} disabled={publishing}>
        {publishing ? (
          <><span className="spinner" /> 正在发布到 {selected.size} 个平台…</>
        ) : (
          <>一键发布到 {selected.size} 个平台 →</>
        )}
      </button>

      {note && <div className="publish-note">{note}</div>}

      {results.length > 0 && (
        <div className="result-list">
          {results.map((r, i) => (
            <div className={`result-row ${r.ok ? 'ok' : 'fail'}`} key={i}>
              <span className="rr-icon">{r.ok ? '✓' : '✕'}</span>
              <span className="rr-name">{PLATFORMS.find(p => p.key === r.platform)?.name}</span>
              <span className="rr-msg">
                {r.ok ? (r.demo ? '模拟发布成功' : '发布成功') : (r.error || '失败')}
              </span>
              <span className="rr-time">{(r.elapsedMs / 1000).toFixed(1)}s</span>
            </div>
          ))}
        </div>
      )}

      <div className="publish-privacy">
        <span className="lock">🔒</span>
        登录态加密存本机，账号不上传 · 演示模式不碰真实账号
      </div>
    </section>
  )
}
