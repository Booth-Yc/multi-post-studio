import { useEffect, useState } from 'react'
import type { Draft, PlatformKey } from './types'
import { buildMappingPayload, PLATFORM_SCHEMAS } from './field-schema'
import type { MappingPayload } from './field-schema'
import { uploadAsset, assetName } from './media-upload'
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
  /** 加密文件里还有未过期的登录凭证（比"文件存在"更可信） */
  usable?: boolean
  expired?: boolean
  validCount?: number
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
  checks: Record<PlatformKey,{id:string,msg:string}[]>
  locate:(key:PlatformKey,id:string)=>void
  busy:boolean
  adapted: Record<PlatformKey, { title: string; body: string; topics: string[] }>
  /** 各平台预览里改过的字段值；发布时和预览用同一份 */
  fieldOverrides: Record<PlatformKey, Record<string, string>>
  /** 各平台在预览里选好的封面路径 */
  covers: Record<string, string>
  /** 母版封面：平台没单独选时用它 */
  masterCover: string
  /** 视频/图片素材路径（预览与发布面板共用唯一真源） */
  mediaPaths: string[]
  onMediaPathsChange: (paths: string[]) => void
}

export default function PublishPanel({ checks,locate,busy,draft, adapted, fieldOverrides, covers, masterCover, mediaPaths, onMediaPathsChange }: Props) {
  const [demo, setDemo] = useState(true)
  const [selected, setSelected] = useState<Set<Platform>>(new Set(['douyin', 'xiaohongshu']))
  const [auth, setAuth] = useState<AuthStatus[]>([])
  const media = mediaPaths
  const setMedia = onMediaPathsChange
  const [engineOn, setEngineOn] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [results, setResults] = useState<Result[]>([])
  const [note, setNote] = useState('')
  const [loginPending, setLoginPending] = useState<Platform | null>(null)
  const [safe,setSafe]=useState(false)
  const [expanded,expand]=useState(false)
  const [calibrating, setCalibrating] = useState<Platform | null>(null)
  const [manualPath, setManualPath] = useState('')
  const [uploading, setUploading] = useState(false)
  const [autoHint, setAutoHint] = useState('')
  /** 引擎实时回报的发布阶段（大视频上传很久，别让人以为只是"跳到了网页"） */
  const [runStage, setRunStage] = useState('')

  // 探测引擎是否启动，并拉取授权状态
  const refresh = async () => {
    try {
      const r = await fetch(`${ENGINE}/api/status`, { signal: AbortSignal.timeout(1500) })
      const data = await r.json()
      setAuth(data.status || [])
      setSafe(data.manualApproval===true);setEngineOn(true)
      setAutoHint(data.autoSaveHint || '')
      const run = data.publishRun
      setRunStage(run && !run.finished ? (run.stage || '') : '')
      if (!data.loginPending) setLoginPending(null)
      return true
    } catch {
      setEngineOn(false)
      setAuth(PLATFORMS.map(p => ({ platform: p.key, authorized: false })))
      return false
    }
  }
  // 每 2.5 秒同步一次授权状态：扫码成功/自动保存后界面会自己变成"已授权"，不用手动刷新
  useEffect(() => {
    refresh()
    const t = setInterval(refresh, 2500)
    return () => clearInterval(t)
  }, [])

  const toggle = (p: Platform) => {
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(p)) next.delete(p)
      else next.add(p)
      return next
    })
  }

  const pickMedia = () => {
    ;(document.getElementById('media-input') as HTMLInputElement)?.click()
  }

  /**
   * 选完文件后把文件本体送到本机引擎，换回真实绝对路径。
   * 桌面窗口里的文件框只给文件名，浏览器自动化上传必须用完整路径。
   */
  const onMediaChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || [])
    if (!files.length) return
    if (!engineOn) {
      const names = files.map(f => f.name)
      setMedia(names)
      onMediaPathsChange?.(names)
      setNote('引擎未启动：只拿到了文件名，真发前请启动引擎并重新选一次素材（演示模式不受影响）。')
      return
    }
    setUploading(true)
    setNote('正在把素材放到本机引擎目录…')
    const paths: string[] = []
    for (const f of files) {
      try {
        const asset = await uploadAsset(f, engineOn)
        paths.push(asset.path)
      } catch (err) {
        setNote(`素材 ${f.name} 处理失败：${err instanceof Error ? err.message : String(err)}`)
      }
    }
    setMedia(paths)
    setUploading(false)
    if (paths.length) setNote(`素材就绪：${paths.map(assetName).join('、')}（只在你本机，不上传任何服务器）`)
    e.target.value = ''
  }

  const addManualPath = () => {
    const p = manualPath.trim().replace(/^['"]|['"]$/g, '')
    if (!p) return
    const next = [...media, p]
    setMedia(next)
    onMediaPathsChange?.(next)
    setManualPath('')
    setNote('已添加素材路径（请确保文件确实存在）')
  }

  /** 只有"文件在 + 里面还有有效凭证"才算已授权，避免测试遗留的空会话误导 */
  const authOk = (p: Platform) => {
    const a = auth.find(x => x.platform === p)
    return a ? (a.usable ?? a.authorized) : false
  }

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

  const keys=[...selected].map((p):PlatformKey=>p==='wechat'?'channels':p)
  const problems=draft.contentType==='video'?keys.flatMap(k=>checks[k].map(q=>({...q,k}))):[]
  const doPublish = async () => {
    if(publishing||busy||uploading)return
    if(problems.length){const q=problems[0];locate(q.k,q.id);setNote(PLATFORM_SCHEMAS[q.k].name+' · '+q.msg);return}
    if(!demo&&!media.length){setNote('请先选择素材');return}
    if(!demo&&!safe){setNote('请启动新版发布引擎，当前版本不支持人工确认');expand(true);return}
    if(!demo&&keys.some(k=>Object.values(buildMappingPayload({draft,platform:k,media,covers,masterCover,adapted:adapted[k],overrides:fieldOverrides[k]},k)).some(v=>v.value.startsWith('local:')&&['file','cover'].includes(v.kind)))){setNote('素材仅供预览，请连接引擎后重新选择');return}
    if (selected.size === 0) { setNote('请先勾选至少一个平台'); return }
    if (!engineOn) {
      if (demo) { await localPublish(); return }
      setNote('发布引擎未启动。请在终端运行 ./start.sh（项目根目录），或打开演示模式。'); return
    }
    if (!demo) {
      const unauth = [...selected].filter(p => !authOk(p))
      if (unauth.length) {expand(true);
        setNote(`这些平台还没授权：${unauth.map(p => PLATFORMS.find(x => x.key === p)?.name).join('、')}。请先授权，或打开演示模式。`)
        return
      }
    }

    if(!demo&&!window.confirm('准备在 '+keys.map(k=>PLATFORM_SCHEMAS[k].name).join('、')+' 打开投稿页。请逐个平台核对并确认。\n'+keys.flatMap(k=>('warnings' in adapted[k]?(adapted[k] as {warnings:string[]}).warnings:[]).map(w=>PLATFORM_SCHEMAS[k].name+' · '+w)).join('\n')))return
    setPublishing(true)
    expand(false)
    setResults([])
    setNote('')

    // 每个平台都用自己那张字段映射表：预览里看到的值，就是发布时填进后台的值
    const idFor = (key: PlatformKey, source: string) =>
      PLATFORM_SCHEMAS[key].fields.find(f => f.source === source)?.id
    const splitTags = (v: string) => v.split(/[,，\n]/).map(t => t.trim()).filter(Boolean)

    const targets = [...selected].map(p => {
      const key: PlatformKey = p === 'wechat' ? 'channels' : p as PlatformKey
      const a = adapted[key]
      const mapping: MappingPayload = buildMappingPayload(
        { platform: key, draft, adapted: a, media, covers, masterCover, overrides: fieldOverrides[key] || {} },
        key,
      )
      const c = {
        title: mapping[idFor(key, 'adapted.title') || 'title']?.value ?? a?.title ?? draft.title,
        body: mapping[idFor(key, 'adapted.body') || 'description']?.value ?? a?.body ?? draft.body,
        tags: mapping[idFor(key, 'adapted.topics') || 'tags']?.value !== undefined
          ? splitTags(mapping[idFor(key, 'adapted.topics') || 'tags'].value)
          : [],
        media,
        kind: draft.contentType,
      }
      return { platform: p, content: c, mapping }
    })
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
          options: demo
            ? { mockBaseUrl: MOCK, headless: true, jitterMs: [400, 800], retries: 0 }
            : {pauseBeforeSubmit:true,retries:0},
        }),
      })
      const report = await r.json()
      if (report.error) { setNote(`发布出错：${report.error}`); return }
      setResults(report.results || [])
      setNote(`完成：成功 ${report.succeeded} 个，失败 ${report.failed} 个${demo ? '（演示模式，未真发到平台）' : '（提交操作完成，请到平台创作中心复核）'}`)
    } catch (e) {
      setNote(`连接引擎失败：${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setPublishing(false)
    }
  }

  /** 打开有头浏览器让用户本人扫码；不自动保存，避免"没扫码却显示已授权" */
  const startLogin = async (p: Platform) => {
    try {
      const r = await fetch(`${ENGINE}/api/login/start`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ platform: p }),
      })
      const data = await r.json()
      if (data.error) { setNote(`打开登录页失败：${data.error}`); return }
      setLoginPending(p)
      setNote(data.message || `已打开 ${PLATFORMS.find(x => x.key === p)?.name} 登录页，请扫码后再点「我已登录，保存授权」。`)
    } catch {
      setNote('引擎未启动，无法授权')
    }
  }

  const saveLogin = async () => {
    if (!loginPending) return
    try {
      const r = await fetch(`${ENGINE}/api/login/save`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ platform: loginPending }),
      })
      const data = await r.json()
      await refresh()
      setNote(data.ok ? (data.message || '授权已加密保存到本机') : `还没保存：${data.error}${data.hint ? '\n' + data.hint : ''}`)
      if (data.ok) setLoginPending(null)
    } catch {
      setNote('保存授权失败，请重试')
    }
  }

  /** 只读投稿页元素，绝不点提交、不传文件 */
  const doCalibrate = async (p: Platform) => {
    setCalibrating(p)
    setNote('正在打开投稿页读取页面元素（只查看，不发布任何内容）…')
    try {
      const r = await fetch(`${ENGINE}/api/calibrate`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ platform: p }),
      })
      const d = await r.json()
      if (d.error) { setNote(`检测失败：${d.error}`); return }
      setNote(
        `检测完成 · ${PLATFORMS.find(x => x.key === p)?.name}：${d.loggedIn ? '登录态有效' : '未登录（可能被跳到登录页，请重新授权）'}\n` +
        `页面：${d.url}\n输入框 ${d.inputs?.length || 0} 个 / 按钮 ${d.buttons?.length || 0} 个 / 关键提示 ${d.hints?.length || 0} 处` +
        (d.screenshot ? `\n截图：${d.screenshot}` : '')
      )
    } catch (e) {
      setNote(`检测失败：${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setCalibrating(null)
    }
  }

  return (
    <section className="publish-panel">
      <div className="dock">
        <button className="ghost-btn" onClick={()=>expand(!expanded)}>{demo?'演示模式':'真实发布'} · {expanded?'收起':'账号与设置'}</button>
        {PLATFORMS.map(p=><button key={p.key} disabled={publishing} className="dest" aria-pressed={selected.has(p.key)} onClick={()=>toggle(p.key)}>{selected.has(p.key)?'✓ ':''}{p.name}{!demo&&!authOk(p.key)?' · 未授权':''}</button>)}
        <button className="publish-go" disabled={busy||uploading||publishing||!selected.size} onClick={doPublish}>{busy?'处理素材中':publishing?'正在发布…':problems.length?'处理 '+problems.length+' 项':(demo?'模拟发布':'准备投稿')+' · '+selected.size+' 个平台'}</button>
      </div>
      {!demo&&!safe&&<p role="alert">请重启发布引擎以启用人工确认。当前已暂停真实投稿。</p>}
      {expanded&&<div className="settings">
      <div className="panel-head">
        <div>
          <h2>一键发布</h2>
          <p className="sub">勾选平台，填一次内容，同时发布</p>
        </div>
        <label className="demo-switch" title="演示模式用本地模拟后台，不碰真实账号">
          <input type="checkbox" disabled={publishing} checked={demo} onChange={e => {
            const next = e.target.checked
            setDemo(next)
            if (!next) {
              setSelected(new Set())
              setNote('已切到真实发布：为安全起见清空了平台勾选。将在每个平台等待你确认。')
            } else setNote('')
          }} />
          <span className="track" />
          <span>演示模式</span>
        </label>
      </div>

      <div className="engine-state">
        <span className={`engine-dot ${engineOn ? 'on' : ''}`} />
        {engineOn ? '发布引擎已连接 · 可演示 / 真实发布'
          : demo ? '纯本地演示模式 · 无需引擎即可体验'
          : '引擎未启动 · 关掉演示模式需先在终端运行 ./start.sh'}
        <button className="refresh-btn" onClick={() => refresh()}>刷新状态</button>
      </div>

      {autoHint && <div className="auto-hint">✓ {autoHint}</div>}

      {!demo && (
        <div className="publish-warning">
          真实发布模式：内容会真的发到平台，发出去撤不回来。第一次请只勾 1 个平台、发 1 条测试内容。
        </div>
      )}



      {!demo && (
        <div className="auth-row">
          {PLATFORMS.filter(p => !authOk(p.key)).map(p => (
            <button key={p.key} className="auth-btn" onClick={() => startLogin(p.key)}>
              授权 {p.name}
            </button>
          ))}
          {loginPending && (
            <>
              <button className="auth-confirm" onClick={saveLogin}>我已登录，保存授权</button>
              <button className="auth-btn" onClick={() => startLogin(loginPending)}>刷新登录页（二维码过期时点）</button>
              <button className="auth-btn" onClick={() => setLoginPending(null)}>取消</button>
            </>
          )}
          {PLATFORMS.filter(p => authOk(p.key)).map(p => (
            <button key={`c-${p.key}`} className="auth-btn" disabled={calibrating !== null}
              onClick={() => doCalibrate(p.key)}>
              {calibrating === p.key ? '检测中…' : `检测页面元素 · ${p.name}`}
            </button>
          ))}
        </div>
      )}

      {draft.contentType!=='video'&&<>
      <button className="media-pick" onClick={pickMedia} disabled={uploading}>
        <span className="media-plus">+</span>
        {uploading ? '正在准备素材…' : media.length ? `已选 ${media.length} 个文件` : '选择本地图片/视频'}
      </button>
      <input id="media-input" type="file" multiple hidden
        accept="image/*"
        onChange={onMediaChange} />

      {media.length > 0 && (
        <div className="media-list">
          {media.map((m, i) => <span className="media-chip" key={i} title={m}>{assetName(m)}</span>)}
        </div>
      )}
      {!demo && (
        <div className="path-row">
          <input className="path-input" placeholder="或粘贴文件绝对路径（Mac/Windows 均可）"
            value={manualPath} onChange={e => setManualPath(e.target.value)} />
          <button className="auth-btn" onClick={addManualPath}>添加</button>
        </div>
      )}
      </>}
      </div>}

      {publishing && !demo && (
        <div className="publish-progress">
          <div className="pp-text"><span className="spinner" /> {runStage || '正在启动本机浏览器…'}</div>
          <div className="pp-hint">
            程序会自动打开一个 Chrome 窗口并操作平台后台，那个窗口就是发布过程，请不要手动关掉它。
            几个 GB 的视频上传可能要几分钟，这里会实时显示进度。
          </div>
        </div>
      )}

      {note && <div className="publish-note">{note}</div>}

      {results.length > 0 && (
        <div className="result-list">
          {results.map((r, i) => (
            <div className={`result-row ${r.ok ? 'ok' : 'fail'}`} key={i}>
              <span className="rr-icon">{r.ok ? '✓' : '✕'}</span>
              <span className="rr-name">{PLATFORMS.find(p => p.key === r.platform)?.name}</span>
              <span className="rr-msg">
                {r.ok ? (r.demo ? '模拟发布成功' : '已提交 · 请到创作中心核对') : (r.error || '失败')}
              </span>
              <span className="rr-time">{(r.elapsedMs / 1000).toFixed(1)}s</span>
            </div>
          ))}
        </div>
      )}

      <div style={{display:"none"}}>
        <span className="lock">🔒</span>
        登录态加密存本机，账号不上传 · 演示模式不碰真实账号
      </div>
    </section>
  )
}
