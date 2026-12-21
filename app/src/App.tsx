import { useEffect, useMemo, useState } from 'react'
import { adapt, defaultDraft, PLATFORM_ORDER, charCount } from './adapter'
import type { Draft, PlatformKey, PlatformResult } from './types'
import PublishPanel from './PublishPanel'
import PlatformMirror from './PlatformMirror'
import type { PickedAsset } from './media-upload'
import { assetName, engineOnline, thumbnailDataUrl, uploadAsset } from './media-upload'
import type { FieldContext } from './field-schema'
import './App.css'

const STORAGE_KEY = 'multipost-draft-v1'
const OVERRIDE_KEY = 'multipost-field-overrides-v2'
const COVER_KEY = 'multipost-covers-v1'
const MASTER_COVER_KEY = 'multipost-master-cover-v1'
const MASTER_THUMB_KEY = 'multipost-master-thumb-v1'
const MEDIA_KEY = 'multipost-master-video-v1'

// 平台主题色（CSS 变量，配合浅色/深色都好看）
const PLATFORM_META: Record<PlatformKey, { icon: string; color: string; soft: string }> = {
  xiaohongshu: { icon: '红', color: '#ff2e4d', soft: '#fff0f2' },
  douyin: { icon: '抖', color: '#161823', soft: '#f0f0f2' },
  bilibili: { icon: 'B', color: '#00a1d6', soft: '#eaf7fd' },
  channels: { icon: '微', color: '#07c160', soft: '#eafaf0' },
}

function loadDraft(): Draft {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return { ...defaultDraft(), ...JSON.parse(raw) }
  } catch { /* 本地数据坏了就用默认 */ }
  return defaultDraft()
}

/** 每个平台单独存"在预览里改过的字段"，互不影响 */
type PlatformOverrides = Record<PlatformKey, Record<string, string>>

function loadOverrides(): PlatformOverrides {
  const empty = (): PlatformOverrides => ({ xiaohongshu: {}, douyin: {}, bilibili: {}, channels: {} })
  try {
    const raw = localStorage.getItem(OVERRIDE_KEY)
    if (raw) return { ...empty(), ...JSON.parse(raw) as PlatformOverrides }
    // 兼容旧版只存 B站 的格式
    const old = localStorage.getItem('multipost-bili-overrides-v1')
    if (old) return { ...empty(), bilibili: JSON.parse(old) as Record<string, string> }
  } catch { /* 坏了就当没改过 */ }
  return empty()
}

function loadCovers(): Record<string, string> {
  try {
    const raw = localStorage.getItem(COVER_KEY)
    if (raw) return JSON.parse(raw) as Record<string, string>
  } catch { /* 忽略 */ }
  return {}
}

function loadMasterCover(): string {
  try { return localStorage.getItem(MASTER_COVER_KEY) || '' } catch { return '' }
}

/** 母版视频：选一次，四个平台共用；只存本机绝对路径 */
function loadMasterVideo(): string[] {
  try {
    const raw = localStorage.getItem(MEDIA_KEY)
    if (!raw) return []
    const v = JSON.parse(raw)
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch { return [] }
}

function App() {
  const [draft, setDraft] = useState<Draft>(loadDraft)
  const [activeTab, setActiveTab] = useState<PlatformKey>('xiaohongshu')
  const [copied, setCopied] = useState<string>('')
  const [saved, setSaved] = useState(false)
  // 各平台预览里直接改过的字段值（覆盖母版映射），只存本机
  const [fieldOverrides, setFieldOverrides] = useState<PlatformOverrides>(loadOverrides)
  // 各平台单独选的封面路径 + 共用的视频/图片素材路径，是预览和发布的共同真源
  const [covers, setCovers] = useState<Record<string, string>>(loadCovers)
  const [masterCover, setMasterCover] = useState<string>(loadMasterCover)
  const [masterThumb, setMasterThumb] = useState(() => {
    try { return localStorage.getItem(MASTER_THUMB_KEY) || '' } catch { return '' }
  })
  const [masterCoverNote, setMasterCoverNote] = useState('')
  const [mediaPaths, setMediaPaths] = useState<string[]>(loadMasterVideo)
  const [masterVideoNote, setMasterVideoNote] = useState('')
  const [mirror, setMirror] = useState(true)

  useEffect(() => {
    localStorage.setItem(OVERRIDE_KEY, JSON.stringify(fieldOverrides))
  }, [fieldOverrides])
  useEffect(() => {
    localStorage.setItem(COVER_KEY, JSON.stringify(covers))
  }, [covers])
  useEffect(() => {
    localStorage.setItem(MASTER_COVER_KEY, masterCover)
    if (!masterCover) localStorage.removeItem(MASTER_THUMB_KEY)
  }, [masterCover])
  useEffect(() => {
    if (masterThumb) localStorage.setItem(MASTER_THUMB_KEY, masterThumb)
  }, [masterThumb])
  // 母版视频存本机，刷新后还在
  useEffect(() => {
    localStorage.setItem(MEDIA_KEY, JSON.stringify(mediaPaths))
  }, [mediaPaths])

  // 每次改动自动存本机（不上传任何服务器）
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(draft))
    setSaved(true)
    const t = setTimeout(() => setSaved(false), 1200)
    return () => clearTimeout(t)
  }, [draft])

  const result = useMemo(() => adapt(draft), [draft])
  const active: PlatformResult = result.platforms[activeTab]
  // 同一份上下文喂给"平台预览"和"发布时填后台"，四个平台共用一套逻辑
  const ctx: FieldContext = {
    platform: activeTab,
    draft,
    adapted: result.platforms[activeTab],
    media: mediaPaths,
    covers,
    masterCover,
    overrides: fieldOverrides[activeTab] || {},
  }
  const showMirror = mirror

  const update = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setDraft(d => ({ ...d, [key]: value }))
  }

  /** 预览里选了封面/视频：更新本机路径，发布面板会用同一份 */
  const onAssetSelected = (kind: 'cover' | 'video', asset: PickedAsset) => {
    if (kind === 'cover') {
      setCovers(prev => ({ ...prev, [activeTab]: asset.path }))
    } else {
      setMediaPaths(asset.path ? [asset.path] : [])
    }
  }

  /** 左边母版选视频：一次选好，四个平台共用（预览和发布都读这一份） */
  const pickMasterVideo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    if (!f) return
    try {
      const on = await engineOnline()
      const asset = await uploadAsset(f, on)
      setMediaPaths([asset.path])
      setDraft(d => ({ ...d, contentType: 'video' }))
      setMasterVideoNote(on
        ? `已上传母版视频：${assetName(asset.path)}，四个平台共用；要换视频就在左边重新上传。`
        : `已在本地预览：${assetName(asset.path)}。正式发布需先启动引擎再重选一次。`)
    } catch (err) {
      setMasterVideoNote(`视频处理失败：${err instanceof Error ? err.message : String(err)}`)
    }
    e.target.value = ''
  }

  /** 左边母版选封面：一次选好，四个平台默认都用它 */
  const pickMasterCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    if (!f) return
    try {
      const on = await engineOnline()
      const asset = await uploadAsset(f, on)
      setMasterCover(asset.path)
      setMasterThumb(await thumbnailDataUrl(f).catch(() => ''))
      setMasterCoverNote(on
        ? `已选母版封面：${assetName(asset.path)}，四个平台默认都用它；哪家比例不合，可在右边单独换。`
        : `已在本地预览：${assetName(asset.path)}。正式发布需先启动引擎再重选一次。`)
    } catch (err) {
      setMasterCoverNote(`封面处理失败：${err instanceof Error ? err.message : String(err)}`)
    }
    e.target.value = ''
  }

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(label)
      setTimeout(() => setCopied(''), 1500)
    } catch { /* 浏览器不给权限就忽略 */ }
  }

  const copyAll = () => {
    const text = `${active.title}\n\n${active.body}\n\n${active.topics.join(' ')}`
    handleCopy(text, active.key)
  }

  return (
    <div className="app">
      {/* 顶部标题栏 */}
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">发</div>
          <div>
            <h1>一稿四方</h1>
            <p>一次编辑，适配四个平台</p>
          </div>
        </div>
        <div className={`save-state ${saved ? 'show' : ''}`}>
          <span className="dot" /> 已存到本机
        </div>
      </header>

      <div className="main">
        {/* 左侧：母版编辑区 */}
        <section className="editor-panel">
          <div className="panel-head">
            <div>
              <h2>母版内容</h2>
              <p className="sub">按最严标准写，自动适配到各平台</p>
            </div>
            <button className="ghost-btn" onClick={() => setDraft(defaultDraft())}>重置</button>
          </div>

          {/* 母版体检提示 */}
          {result.masterIssues.length > 0 && (
            <div className="master-issues">
              {result.masterIssues.map((issue, i) => (
                <div className="issue" key={i}><span className="issue-icon">!</span>{issue}</div>
              ))}
            </div>
          )}

          {/* ① 母版视频：第一步先传视频，一次选好四个平台共用 */}
          <div className="field">
            <span className="field-label">① 视频文件 <em>{mediaPaths[0] ? assetName(mediaPaths[0]) : '未上传'}</em></span>
            <button className={`master-video-pick ${mediaPaths[0] ? 'has' : ''}`} onClick={() => document.getElementById('master-video-input')?.click()}>
              <span className="mvp-icon">{mediaPaths[0] ? '▶' : '🎬'}</span>
              <span className="mvp-text">
                <b>{mediaPaths[0] ? '更换视频' : '上传视频（第一步）'}</b>
                <small>{mediaPaths[0] ? assetName(mediaPaths[0]) : '选一个本机视频，自动映射到四个平台'}</small>
              </span>
            </button>
            <input id="master-video-input" type="file" accept="video/*" hidden onChange={pickMasterVideo} />
            <div className="mcp-hint">先传视频：上传一次，四个平台共用；要换视频就在左边重新上传。右边预览只做核对和补填。</div>
            {mediaPaths[0] && (
              <button className="mcp-remove" onClick={() => { setMediaPaths([]); setMasterVideoNote('已移除母版视频') }}>移除视频</button>
            )}
            {masterVideoNote && <div className="mcp-note">{masterVideoNote}</div>}
          </div>

          {/* ② 母版封面：选一次，四个平台默认共用 */}
          <div className="field">
            <span className="field-label">② 封面 <em>{masterCover ? assetName(masterCover) : '未选'}</em></span>
            <button className="master-cover-pick" onClick={() => document.getElementById('master-cover-input')?.click()}>
              <span className="mcp-plus">＋</span>
              <span>{masterCover ? '更换封面' : '选择一张封面图片'}</span>
            </button>
            <input id="master-cover-input" type="file" accept="image/*" hidden onChange={pickMasterCover} />
            <div className="mcp-hint">选好会自动映射到右边四个平台；各家比例不同，也能在预览里单独换一张。</div>
            {masterCover && (
              <button className="mcp-remove" onClick={() => { setMasterCover(''); setMasterThumb(''); setMasterCoverNote('已移除母版封面') }}>移除母版封面</button>
            )}
            {masterCoverNote && <div className="mcp-note">{masterCoverNote}</div>}
          </div>

          {/* ③ 主标题 */}
          <label className="field">
            <span className="field-label">③ 主标题 <em>{charCount(draft.title)}/20</em></span>
            <input
              value={draft.title}
              onChange={e => update('title', e.target.value)}
              placeholder="20 字以内，核心词放前面"
              maxLength={40}
            />
          </label>

          {/* ④ 正文内容 */}
          <label className="field">
            <span className="field-label">④ 内容正文 <em>{charCount(draft.body)} 字</em></span>
            <textarea
              value={draft.body}
              onChange={e => update('body', e.target.value)}
              placeholder="痛点 → 干货 → 互动，三段式最好用"
              rows={9}
            />
          </label>

          {/* ⑤ 话题标签 */}
          <label className="field">
            <span className="field-label">⑤ 话题标签 <em>{draft.topics.length} 个，用逗号或换行分开</em></span>
            <textarea
              className="topics-input"
              value={draft.topics.join('，')}
              onChange={e => update('topics', e.target.value.split(/[,，\n]/).map(t => t.trim()).filter(Boolean))}
              placeholder="收纳整理，桌面改造，生活技巧"
              rows={2}
            />
          </label>

          {/* 次要设置：内容类型、时长、AI 标注、位置（用不到可不管） */}
          <details className="advanced-settings">
            <summary>更多设置（内容类型 / 时长 / AI 标注 / 位置）</summary>
            <div className="field-row">
              <div className="field">
                <span className="field-label">内容类型</span>
                <div className="segmented">
                  <button
                    className={draft.contentType === 'image' ? 'active' : ''}
                    onClick={() => update('contentType', 'image')}
                  >图文</button>
                  <button
                    className={draft.contentType === 'video' ? 'active' : ''}
                    onClick={() => update('contentType', 'video')}
                  >视频</button>
                </div>
              </div>
              {draft.contentType === 'video' && (
                <div className="field">
                  <span className="field-label">时长（秒）<em>{Math.round(draft.videoSeconds / 60)} 分钟</em></span>
                  <input
                    type="number"
                    value={draft.videoSeconds}
                    onChange={e => update('videoSeconds', Math.max(0, Number(e.target.value)))}
                    min={0}
                  />
                </div>
              )}
            </div>

            <div className="toggles">
              <label className="toggle">
                <input
                  type="checkbox"
                  checked={draft.aiAssisted}
                  onChange={e => update('aiAssisted', e.target.checked)}
                />
                <span className="track" />
                <span>用了 AI 辅助创作</span>
              </label>
              <label className="field inline-field">
                <span>地理位置</span>
                <input
                  value={draft.location}
                  onChange={e => update('location', e.target.value)}
                  placeholder="选填，小红书用"
                />
              </label>
            </div>
          </details>

          <div className="privacy-note">
            <span className="lock">🔒</span>
            草稿只存在这台电脑的浏览器里，不会上传到任何服务器
          </div>
        </section>

        {/* 右侧：四平台适配结果 */}
        <section className="preview-panel">
          <div className="panel-head">
            <div>
              <h2>平台预览</h2>
              <p className="sub">{showMirror ? '母版自动映射到各家发布页，看到什么就填什么' : '自动适配结果，可直接复制去发布'}</p>
            </div>
            <label className="mirror-switch" title="按各平台发布页的字段展示，并可直接改值、选封面">
              <input type="checkbox" checked={mirror} onChange={e => setMirror(e.target.checked)} />
              <span className="track" />
              <span>映射预览</span>
            </label>
          </div>

          {/* 平台切换标签 */}
          <div className="tabs">
            {PLATFORM_ORDER.map(key => {
              const meta = PLATFORM_META[key]
              return (
                <button
                  key={key}
                  className={`tab ${activeTab === key ? 'active' : ''}`}
                  onClick={() => setActiveTab(key)}
                  style={{ '--tab-color': meta.color } as React.CSSProperties}
                >
                  <span className="tab-icon">{meta.icon}</span>
                  {result.platforms[key].name}
                  {result.platforms[key].warnings.length > 0 && <span className="warn-dot" />}
                </button>
              )
            })}
          </div>

          {/* 当前平台：映射预览（默认）/ 简洁适配结果 */}
          {!showMirror && (
          <div className="result-card" style={{ '--accent': PLATFORM_META[activeTab].color, '--accent-soft': PLATFORM_META[activeTab].soft } as React.CSSProperties}>
            <div className="result-head">
              <div>
                <h3>{active.name}版</h3>
                <p>封面：{active.coverRatio}</p>
              </div>
              <button className="copy-btn" onClick={copyAll}>
                {copied === activeTab ? '已复制 ✓' : '复制全部'}
              </button>
            </div>

            {/* 警告 */}
            {active.warnings.length > 0 && (
              <div className="warnings">
                {active.warnings.map((w, i) => <div className="warning" key={i}>{w}</div>)}
              </div>
            )}

            <div className="result-block">
              <div className="block-label">
                标题 <em>{active.titleCount} 字</em>
                <button className="mini-copy" onClick={() => handleCopy(active.title, `${active.key}-title`)}>复制</button>
              </div>
              <div className="result-text title-text">{active.title || '（空）'}</div>
            </div>

            <div className="result-block">
              <div className="block-label">
                正文 <em>{active.bodyCount} 字</em>
                <button className="mini-copy" onClick={() => handleCopy(active.body, `${active.key}-body`)}>复制</button>
              </div>
              <div className="result-text body-text">{active.body || '（空）'}</div>
            </div>

            <div className="result-block">
              <div className="block-label">
                {active.topicLabel} <em>{active.topicCount} 个</em>
                <button className="mini-copy" onClick={() => handleCopy(active.topics.join(' '), `${active.key}-topics`)}>复制</button>
              </div>
              <div className="topics-row">
                {active.topics.length > 0
                  ? active.topics.map((t, i) => <span className="topic-chip" key={i}>{t}</span>)
                  : <span className="muted">（空）</span>}
              </div>
            </div>

            {/* 发布前检查清单 */}
            <div className="checklist">
              <div className="checklist-title">发布前检查</div>
              {active.checks.map((c, i) => (
                <label className="check-item" key={i}>
                  <input type="checkbox" />
                  <span>{c}</span>
                </label>
              ))}
            </div>
          </div>
          )}

          {showMirror && (
            <PlatformMirror
              platform={activeTab}
              ctx={ctx}
              result={active}
              masterThumb={masterThumb}
              onOverride={(id, value) => setFieldOverrides(prev => ({
                ...prev, [activeTab]: { ...prev[activeTab], [id]: value },
              }))}
              onClear={() => setFieldOverrides(prev => ({ ...prev, [activeTab]: {} }))}
              onAssetSelected={onAssetSelected}
            />
          )}
        </section>
      </div>

      {/* 一键发布面板：勾选平台，填一次内容，同时发布 */}
      <PublishPanel
        draft={draft}
        adapted={result.platforms}
        fieldOverrides={fieldOverrides}
        covers={covers}
        masterCover={masterCover}
        mediaPaths={mediaPaths}
        onMediaPathsChange={setMediaPaths}
      />

      <footer className="footer">
        数据只存本机 · 登录态加密不上传 · 规则依据 2026-12 平台官方资料
      </footer>
    </div>
  )
}

export default App
