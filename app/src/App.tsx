import { useEffect, useMemo, useState } from 'react'
import { adapt, defaultDraft, PLATFORM_ORDER, charCount } from './adapter'
import type { Draft, PlatformKey, PlatformResult } from './types'
import PublishPanel from './PublishPanel'
import BilibiliMirror from './BilibiliMirror'
import type { FieldContext } from './field-schema'
import './App.css'

const STORAGE_KEY = 'multipost-draft-v1'
const OVERRIDE_KEY = 'multipost-bili-overrides-v1'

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

function loadOverrides(): Record<string, string> {
  try {
    const raw = localStorage.getItem(OVERRIDE_KEY)
    if (raw) return JSON.parse(raw) as Record<string, string>
  } catch { /* 坏了就当没改过 */ }
  return {}
}

function App() {
  const [draft, setDraft] = useState<Draft>(loadDraft)
  const [activeTab, setActiveTab] = useState<PlatformKey>('xiaohongshu')
  const [copied, setCopied] = useState<string>('')
  const [saved, setSaved] = useState(false)
  // B站 镜像预览里直接改过的字段值（覆盖母版映射），只存本机
  const [biliOverrides, setBiliOverrides] = useState<Record<string, string>>(loadOverrides)
  const [mirror, setMirror] = useState(true)
  // 发布面板选中的素材，回传给镜像预览显示"上传完成"的文件名
  const [mediaPaths, setMediaPaths] = useState<string[]>([])

  useEffect(() => {
    localStorage.setItem(OVERRIDE_KEY, JSON.stringify(biliOverrides))
  }, [biliOverrides])

  // 每次改动自动存本机（不上传任何服务器）
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(draft))
    setSaved(true)
    const t = setTimeout(() => setSaved(false), 1200)
    return () => clearTimeout(t)
  }, [draft])

  const result = useMemo(() => adapt(draft), [draft])
  const active: PlatformResult = result.platforms[activeTab]
  // 同一份上下文喂给"镜像预览"和"发布时填后台"
  const biliCtx: FieldContext = {
    draft, adapted: result.platforms.bilibili, media: mediaPaths, overrides: biliOverrides,
  }
  const showMirror = activeTab === 'bilibili' && mirror

  const update = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setDraft(d => ({ ...d, [key]: value }))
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

          <label className="field">
            <span className="field-label">标题 <em>{charCount(draft.title)}/20</em></span>
            <input
              value={draft.title}
              onChange={e => update('title', e.target.value)}
              placeholder="20 字以内，核心词放前面"
              maxLength={40}
            />
          </label>

          <label className="field">
            <span className="field-label">正文 <em>{charCount(draft.body)} 字</em></span>
            <textarea
              value={draft.body}
              onChange={e => update('body', e.target.value)}
              placeholder="痛点 → 干货 → 互动，三段式最好用"
              rows={9}
            />
          </label>

          <label className="field">
            <span className="field-label">话题标签 <em>{draft.topics.length} 个，用逗号或换行分开</em></span>
            <textarea
              className="topics-input"
              value={draft.topics.join('，')}
              onChange={e => update('topics', e.target.value.split(/[,，\n]/).map(t => t.trim()).filter(Boolean))}
              placeholder="收纳整理，桌面改造，生活技巧"
              rows={2}
            />
          </label>

          {/* 内容类型与参数 */}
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
              <p className="sub">{showMirror ? '镜像真实后台：填好什么，就往后台填什么' : '自动适配结果，可直接复制去发布'}</p>
            </div>
            {activeTab === 'bilibili' && (
              <label className="mirror-switch" title="按 B站创作中心发布页的真实板块和字段展示">
                <input type="checkbox" checked={mirror} onChange={e => setMirror(e.target.checked)} />
                <span className="track" />
                <span>镜像后台</span>
              </label>
            )}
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

          {/* 当前平台卡片：B站 可切成"镜像后台"视图，其余平台保持简洁视图 */}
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
            <BilibiliMirror
              ctx={biliCtx}
              warnings={active.warnings}
              onOverride={(id, value) => setBiliOverrides(prev => ({ ...prev, [id]: value }))}
              onClear={() => setBiliOverrides({})}
            />
          )}
        </section>
      </div>

      {/* 一键发布面板：勾选平台，填一次内容，同时发布 */}
      <PublishPanel
        draft={draft}
        adapted={result.platforms}
        fieldOverrides={biliOverrides}
        onMediaPathsChange={setMediaPaths}
      />

      <footer className="footer">
        数据只存本机 · 登录态加密不上传 · 规则依据 2026-12 平台官方资料
      </footer>
    </div>
  )
}

export default App
