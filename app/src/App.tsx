import { useEffect, useMemo, useState } from 'react'
import { adapt, defaultDraft, PLATFORM_ORDER, charCount } from './adapter'
import type { Draft, PlatformKey, PlatformResult } from './types'
import PublishPanel from './PublishPanel'
import PlatformMirror from './PlatformMirror'
import {Covers,crop,saveImage} from './Covers'
import {check,ratios,type VideoInfo} from './checks'
import {buildMappingPayload} from './field-schema'
import { assetName, engineOnline, uploadAsset } from './media-upload'
import type { FieldContext } from './field-schema'
import './App.css'
import './studio.css'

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
  return {...defaultDraft(),contentType:'video',title:'',body:'',topics:[],videoSeconds:0,location:'',aiAssisted:false}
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

  const [busy,lock]=useState(false)
  const [source,setSource]=useState<File>()
  const [photos,setPhotos]=useState<Record<string,string>>(()=>JSON.parse(localStorage.getItem('coverThumbs3')||'{}'))
  const [info,setInfo]=useState<VideoInfo|undefined>(()=>JSON.parse(localStorage.getItem('clipInfo3')||'null'))
  const [url,setUrl]=useState('')
  const [tag,setTag]=useState('')
  useEffect(()=>()=>{if(url)URL.revokeObjectURL(url)},[url])
  useEffect(()=>{localStorage.setItem('coverThumbs3',JSON.stringify(photos));localStorage.setItem('clipInfo3',JSON.stringify(info||null))},[photos,info])
  const checks=Object.fromEntries(PLATFORM_ORDER.map(k=>[k,check(k,{...ctx,platform:k,adapted:result.platforms[k],overrides:fieldOverrides[k]},info)])) as Record<PlatformKey,ReturnType<typeof check>>
  function locate(k:PlatformKey,id:string){
    setActiveTab(k);setMirror(true)
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      const el=document.getElementById('field-'+id)
      el?.scrollIntoView({block:'center',behavior:'smooth'})
      el?.animate([{background:'#fff0bd'},{background:'transparent'}],{duration:1800})
    }))
  }
  function commitTags(v:string){
    update('topics',[...new Set([...draft.topics,...v.split(/[,，\n#]+/).map(t=>t.trim()).filter(Boolean)])]);setTag('')
  }
  async function video(f?:File){
   if(!f||busy)return
   if(!f.type.startsWith('video/')&&!/\.(mp4|mov|mkv|webm)$/i.test(f.name)){setMasterVideoNote('请选择视频文件');return}
   lock(true);setMasterVideoNote('正在读取视频并保存到本机…')
   const u=URL.createObjectURL(f)
   try{
    const v=document.createElement('video');v.preload='metadata'
    await new Promise<void>((ok,no)=>{v.onloadedmetadata=()=>ok();v.onerror=()=>no(Error('浏览器无法读取此视频，请检查编码'));v.src=u})
    if(!Number.isFinite(v.duration)||!v.videoWidth)throw Error('视频时长或分辨率无效')
    const on=await engineOnline(),a=await uploadAsset(f,on)
    setMediaPaths([a.path]);setUrl(u);setInfo({path:a.path,width:v.videoWidth,height:v.videoHeight,seconds:v.duration,size:f.size})
    setDraft(d=>({...d,contentType:'video',videoSeconds:Math.ceil(v.duration)}))
    setMasterVideoNote(on?'':'仅供预览，连接引擎后请重新选择视频')
   }catch(e){URL.revokeObjectURL(u);setMasterVideoNote(String(e))}finally{lock(false)}
  }
  async function cover(f?:File,k?:string){
    if(busy)return
    if(k&&!f){setPhotos(p=>({...p,[k]:''}));setCovers(c=>({...c,[k]:''}));return}
    if(!f)return
    lock(true);setMasterCoverNote('正在处理封面…')
    try{
     const on=await engineOnline()
     if(k){const a=await saveImage(f,on);setCovers(c=>({...c,[k]:a.path}));setPhotos(p=>({...p,[k]:a.thumb}))}
     else{
      const files:Record<string,string>={},pics:Record<string,string>={}
      for(const r of ['3:4','4:3','16:9']){
       const a=await saveImage(await crop(f,r),on);files['auto'+r]=a.path;pics['auto'+r]=a.thumb
      }
      setSource(f);setMasterCover(files['auto3:4']);setMasterThumb(pics['auto3:4'])
      setPhotos(p=>({...p,...pics}));setCovers(c=>({...c,...files}))
     }
     setMasterCoverNote(on?'':'仅预览，正式发布前请连接引擎并重新选择')
    }catch(e){setMasterCoverNote(String(e))}finally{lock(false)}
  }
  function capture(){
    const v=document.querySelector<HTMLVideoElement>('#player')
    if(!v||v.readyState<2)return
    v.pause()
    const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;c.getContext('2d')!.drawImage(v,0,0)
    c.toBlob(b=>{if(b)void cover(new File([b],'frame.jpg',{type:'image/jpeg'}))},'image/jpeg',.96)
  }
  const payload=buildMappingPayload(ctx,activeTab)
  const finalTitle=payload.title?.value??payload.shortTitle?.value??''
  const finalBody=payload.description?.value??payload.caption?.value??''
  const finalTags=payload.tags?.value.split('，').filter(Boolean)||[]

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(label)
      setTimeout(() => setCopied(''), 1500)
    } catch { /* 浏览器不给权限就忽略 */ }
  }

  const copyAll = () => {
    const text=[finalTitle,finalBody,finalTags.join(' ')].filter(Boolean).join('\n\n')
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
              <p className="sub">共用一份素材和文案，各平台可单独调整</p>
            </div>
            <button className="ghost-btn" disabled={busy} onClick={()=>{if(confirm('清空当前草稿、素材和平台修改？')){setDraft({...defaultDraft(),contentType:'video',title:'',body:'',topics:[],videoSeconds:0,location:'',aiAssisted:false});setMasterCover('');setMasterThumb('');setMediaPaths([]);setSource(undefined);setUrl('');setInfo(undefined);setPhotos({});setCovers({});setTag('');setFieldOverrides({douyin:{},channels:{},bilibili:{},xiaohongshu:{}});setMasterVideoNote('');setMasterCoverNote('')}}}>新建草稿</button>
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
          {draft.contentType==='image'&&<button className='ghost-btn' onClick={()=>{setMediaPaths([]);update('contentType','video')}}>切换到视频投稿</button>}
          {draft.contentType==='video'&&<div className="field">
            <span className="field-label">① 视频文件 <em>{mediaPaths[0] ? assetName(mediaPaths[0]) : '未上传'}</em></span>
            {url&&<video id="player" src={url} controls playsInline/>}
            {info&&info.path===mediaPaths[0]&&<p className="meta">{info.width} × {info.height}　{Math.floor(info.seconds/60)}:{String(Math.floor(info.seconds%60)).padStart(2,'0')}　{(info.size/1048576).toFixed(1)} MB</p>}
            <button disabled={busy} className="master-video-pick" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();void video(e.dataTransfer.files[0])}} onClick={()=>document.getElementById('master-video-input')?.click()}>
              <span className="mvp-icon">{mediaPaths[0] ? '▶' : '🎬'}</span>
              <span className="mvp-text">
                <b>{mediaPaths[0] ? '更换视频' : '拖入视频或点击选择'}</b>
                <small>{mediaPaths[0] ? assetName(mediaPaths[0]) : '选一个本机视频，自动映射到四个平台'}</small>
              </span>
            </button><input id="master-video-input" type="file" accept="video/*" hidden onChange={e=>{void video(e.target.files?.[0]);e.target.value=''}}/>
            <div className="mcp-hint">视频保存在本机，确认投稿时再传到平台。</div>
            {mediaPaths[0]&& <button className="mcp-remove" disabled={busy} onClick={()=>{setUrl('');setInfo(undefined);setMediaPaths([]);update('videoSeconds',0);setMasterVideoNote('')}}>移除视频</button>}
            {masterVideoNote && <div className="mcp-note">{masterVideoNote}</div>}
          </div>}

          {/* ② 母版封面：选一次，四个平台默认共用 */}
          <div className="field">
            <span className="field-label">② 封面 <em>{masterCover ? assetName(masterCover) : '未选'}</em></span>
            {masterThumb&&<img width="72" src={masterThumb} alt="母版封面"/>}
            {url&&<button className="ghost-btn" disabled={busy} onClick={capture}>截取当前画面</button>}
            <button disabled={busy} className="master-cover-pick" onClick={() => document.getElementById('master-cover-input')?.click()}>
              <span className="mcp-plus">＋</span>
              <span>{masterCover ? '更换封面' : '选择一张封面图片'}</span>
            </button>
            <input id="master-cover-input" type="file" accept="image/*" hidden onChange={e=>{void cover(e.target.files?.[0]);e.target.value=''}}/>
            <div className="mcp-hint">选好会自动映射到右边四个平台；各家比例不同，也能在预览里单独换一张。</div>
            {masterCover && (
              <button className="mcp-remove" disabled={busy} onClick={()=>{setMasterCover('');setMasterThumb('');setSource(undefined);setMasterCoverNote('');setPhotos(p=>Object.fromEntries(Object.entries(p).filter(([k])=>!k.startsWith('auto'))));setCovers(p=>Object.fromEntries(Object.entries(p).filter(([k])=>!k.startsWith('auto'))))}}>移除母版封面</button>
            )}
            {masterCoverNote && <div className="mcp-note">{masterCoverNote}</div>}
          </div>

          {/* ③ 主标题 */}
          <label className="field">
            <span className="field-label">③ 主标题 <em>{charCount(draft.title)} 字 · 小红书 20 / 抖音 30 / B站 80</em></span>
            <input
              value={draft.title}
              onChange={e => update('title', e.target.value)}
              placeholder="20 字以内，核心词放前面"
              maxLength={160}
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
          <div className="field">
          <span className="field-label">⑤ 话题标签 <em>{draft.topics.length} 个</em></span>
          <div className="variants">{draft.topics.map((t,i)=><button key={i} onClick={()=>update('topics',draft.topics.filter((_,j)=>i!==j))}>#{t.replace(/^#/,'')} ×</button>)}</div>
          <input value={tag} placeholder="输入话题，回车添加或粘贴多条" onChange={e=>{const v=e.target.value;if(/[,，\n]/.test(v)&&!(e.nativeEvent as InputEvent).isComposing)commitTags(v);else setTag(v)}} onBlur={()=>{if(tag)commitTags(tag)}} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();commitTags(tag)}}}/>
          {draft.body.match(/#[^\s#，。！,]+/g)&&<button className="ghost-btn" onClick={()=>commitTags(draft.body.match(/#[^\s#，。！,]+/g)!.join(','))}>提取正文话题</button>}
          </div>

          {/* 次要设置：内容类型、时长、AI 标注、位置（用不到可不管） */}
          <details className="advanced-settings">
            <summary>更多设置（内容类型 / 时长 / AI 标注 / 位置）</summary>
            <div className="field-row">
              <div className="field">
                <span className="field-label">内容类型</span>
                <div className="segmented">
                  <button
                    className={draft.contentType === 'image' ? 'active' : ''}
                    onClick={() => {if(draft.contentType!=='image'){setMediaPaths([]);setInfo(undefined);setUrl('');update('contentType','image')}}}
                  >图文</button>
                  <button
                    className={draft.contentType === 'video' ? 'active' : ''}
                    onClick={() => {if(draft.contentType!=='video'){setMediaPaths([]);update('contentType','video')}}}
                  >视频</button>
                </div>
              </div>
              {draft.contentType === 'video' && (
                <div className="field">
                  <span className="field-label">时长（秒）<em>{Math.round(draft.videoSeconds / 60)} 分钟</em></span>
                  <input
                    type="number"
                    readOnly={!!info} value={draft.videoSeconds}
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
              <p className="sub">{showMirror?'核对平台差异，单独修改不影响其他平台':'模拟展示，实际效果以平台为准'}</p>
            </div>
            <div className="seg">{['发布设置','成品预览'].map((t,i)=><button key={t} aria-pressed={mirror===(i===0)} onClick={()=>setMirror(i===0)}>{t}</button>)}</div>
          </div>

          {/* 平台切换标签 */}
          <div className="tabs">
            {PLATFORM_ORDER.map(key => {
              const meta = PLATFORM_META[key]
              return (
                <button
                  key={key}
                  className={`tab ${activeTab === key ? 'active' : ''}`}
                  onClick={() => {setActiveTab(key);document.querySelector(".preview-panel")?.scrollTo(0,0)}}
                  style={{ '--tab-color': meta.color } as React.CSSProperties}
                >
                  <span className="tab-icon">{meta.icon}</span>
                  {result.platforms[key].name}<small>{checks[key].length?checks[key].length+' 待补':result.platforms[key].warnings.length?'需核对':'✓'}</small>

                </button>
              )
            })}
          </div>
          <div className="fixes">{checks[activeTab].map(q=><button key={q.msg} onClick={()=>locate(activeTab,q.id)}>{q.msg} ↗</button>)}</div>
          {/* 当前平台：映射预览（默认）/ 简洁适配结果 */}
          {!showMirror && (
          <div className="result-card" style={{ '--accent': PLATFORM_META[activeTab].color, '--accent-soft': PLATFORM_META[activeTab].soft } as React.CSSProperties}>
            <div className="phone">{(photos[activeTab]||photos['auto'+ratios[activeTab][0]]||masterThumb)&&<img src={photos[activeTab]||photos['auto'+ratios[activeTab][0]]||masterThumb}/>}<h3>{finalTitle}</h3><p>{finalBody}</p><b>{finalTags.join(' ')}</b></div>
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
                标题 <em>{charCount(finalTitle)} 字</em>
                <button className="mini-copy" onClick={() => handleCopy(finalTitle, `${active.key}-title`)}>复制</button>
              </div>
              <div className="result-text title-text">{finalTitle || '（空）'}</div>
            </div>

            <div className="result-block">
              <div className="block-label">
                正文 <em>{charCount(finalBody)} 字</em>
                <button className="mini-copy" onClick={() => handleCopy(finalBody, `${active.key}-body`)}>复制</button>
              </div>
              <div className="result-text body-text">{finalBody || '（空）'}</div>
            </div>

            <div className="result-block">
              <div className="block-label">
                {active.topicLabel} <em>{finalTags.length?finalTags.length+' 个':'已在正文中显示'}</em>
                <button className="mini-copy" onClick={() => handleCopy(finalTags.join(' '), `${active.key}-topics`)}>复制</button>
              </div>
              <div className="topics-row">
                {finalTags.length > 0
                  ? finalTags.map((t, i) => <span className="topic-chip" key={i}>{t}</span>)
                  : <span className="muted">发布前请在平台核对话题关联</span>}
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
              key={activeTab} coverEditor={<Covers platform={activeTab} photos={photos} original={source} change={(k,f)=>void cover(f,k)} busy={busy}/>}
              onOverride={(id, value) => setFieldOverrides(prev => ({
                ...prev, [activeTab]: { ...prev[activeTab], [id]: value },
              }))}
              onClear={() => setFieldOverrides(prev => ({ ...prev, [activeTab]: {} }))}
            />
          )}
        </section>
      </div>

      {/* 一键发布面板：勾选平台，填一次内容，同时发布 */}
      <PublishPanel
        checks={checks} locate={locate} busy={busy} draft={draft}
        adapted={result.platforms}
        fieldOverrides={fieldOverrides}
        covers={covers}
        masterCover={masterCover}
        mediaPaths={mediaPaths}
        onMediaPathsChange={setMediaPaths}
      />


    </div>
  )
}

export default App
