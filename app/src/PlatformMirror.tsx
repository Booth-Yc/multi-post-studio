/**
 * 平台发布预览（自适应映射视图）
 * ---------------------------------------------------------------
 * 不是"把平台网站抄进来"：没有首页、内容管理、数据中心这些网站导航，
 * 只保留「发布视频」这一页的表单；每个字段的值都由左边母版按本平台规则映射过来。
 * 右边每格都能真操作：封面/视频点一下就选本机文件、标题正文直接改、
 * 标签可增删、下拉可选项，改完的值和发布时填进后台的值来自同一张映射表。
 */
import { useEffect, useRef, useState } from 'react'
import type { PlatformKey, PlatformResult } from './types'
import {
  PLATFORM_SCHEMAS, coverSourceOf, fieldCounter, fieldFilled, resolveFieldPath, resolveFieldValue,
} from './field-schema'
import type { FieldContext, FieldDef, SectionKey } from './field-schema'
import { assetName, engineOnline, uploadAsset } from './media-upload'
import type { PickedAsset } from './media-upload'
import './PlatformMirror.css'

interface Props {
  platform: PlatformKey
  ctx: FieldContext
  result: PlatformResult
  /** 母版封面的小缩略图，让四家预览里都能直接看到图 */
  masterThumb?: string
  onOverride: (id: string, value: string) => void
  onClear: () => void
  /** 在预览里选了封面/视频文件，交给上层同步到「一键发布」的素材 */
  onAssetSelected: (kind: 'cover' | 'video', asset: PickedAsset) => void
}

function sourceText(f: FieldDef, ctx: FieldContext): string {
  switch (f.source) {
    case 'adapted.title': return '母版 · 标题'
    case 'adapted.body': return '母版 · 正文'
    case 'adapted.topics': return '母版 · 话题标签'
    // 视频/封面默认来自左边母版；在右边单独换过才显示"这家单独选"
    case 'media': return ctx.media[0] ? '母版 · 视频（四平台共用）' : '先在左边上传视频'
    case 'cover': return coverSourceOf(ctx) === 'master' ? '母版 · 封面' : coverSourceOf(ctx) === 'platform' ? '这家单独选的封面' : '先在左边选封面'
    case 'draft.location': return '母版 · 地理位置'
    case 'draft.aiAssisted': return '母版 · AI 辅助创作开关'
    default: return '需你亲自确认'
  }
}

function badgeOf(f: FieldDef, overridden: boolean) {
  if (overridden) return { text: '已改', cls: 'edited' }
  if (f.upload) return { text: '选文件', cls: 'media' }
  if (f.manual) return { text: '待确认', cls: 'manual' }
  return { text: '自动映射', cls: 'auto' }
}

export default function PlatformMirror({ platform, ctx, result, masterThumb, onOverride, onClear, onAssetSelected }: Props) {
  const schema = PLATFORM_SCHEMAS[platform]
  const [showMap, setShowMap] = useState(false)
  const [engineOn, setEngineOn] = useState(false)
  const [busy, setBusy] = useState('')
  const [note, setNote] = useState('')
  const [previews, setPreviews] = useState<Record<string, string>>({})
  const [tagDraft, setTagDraft] = useState('')
  const coverInput = useRef<HTMLInputElement>(null)
  const videoInput = useRef<HTMLInputElement>(null)

  useEffect(() => { engineOnline().then(setEngineOn) }, [])

  const isPlainNote = (f: FieldDef) => f.kind === 'note' && !f.options?.length
  const fieldsOf = (key: SectionKey) => schema.fields.filter(f => f.section === key)
  const plainNotes = schema.fields.filter(isPlainNote)
  const required = schema.fields.filter(f => f.required)
  const ready = required.filter(f => fieldFilled(f, ctx)).length
  const edited = Object.keys(ctx.overrides).length

  /** 选文件 → 存到本机引擎目录拿绝对路径 → 同步给发布面板 */
  const pickFile = async (kind: 'cover' | 'video', file?: File) => {
    if (!file) return
    setBusy(kind)
    setNote('')
    try {
      const asset = await uploadAsset(file, engineOn, platform)
      if (asset.previewUrl) setPreviews(p => ({ ...p, [asset.path]: asset.previewUrl! }))
      onAssetSelected(kind, asset)
      setNote(engineOn
        ? `已放到本机：${assetName(asset.path)}，发布时会用它填进${schema.name}后台`
        : `已在本机预览：${assetName(asset.path)}。正式发布需先启动引擎再重选一次（演示模式不受影响）。`)
    } catch (e) {
      setNote(`文件处理失败：${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setBusy('')
    }
  }

  const splitTags = (v: string) => v.split(/[,，\n]/).map(s => s.trim()).filter(Boolean)
  const setTags = (tags: string[]) => onOverride('tags', tags.join('，'))

  const renderControl = (f: FieldDef, value: string, overridden: boolean) => {
    const counter = fieldCounter(f, ctx)
    switch (f.kind) {
      case 'text':
        return (
          <div className="pm-input-wrap">
            <input className="pm-input" value={value} maxLength={f.max}
              placeholder={f.manual ? '请选择或填写' : `来自母版，也可直接改`}
              onChange={e => onOverride(f.id, e.target.value)} />
            {counter && <span className="pm-counter">{counter}</span>}
          </div>
        )
      case 'textarea':
        return (
          <div className="pm-input-wrap">
            <textarea className="pm-textarea" value={value} rows={4} maxLength={f.max}
              placeholder="来自母版，也可直接改"
              onChange={e => onOverride(f.id, e.target.value)} />
            {counter && <span className="pm-counter">{counter}</span>}
          </div>
        )
      case 'tags': {
        const tags = splitTags(value)
        const full = !!f.max && tags.length >= f.max
        return (
          <div className="pm-tags">
            <div className="pm-chips">
              {tags.map((t, i) => (
                <span className="pm-chip" key={`${t}-${i}`}>
                  {t}
                  <button className="pm-chip-x" title="删掉这个标签"
                    onClick={() => setTags(tags.filter((_, j) => j !== i))}>×</button>
                </span>
              ))}
              {tags.length === 0 && <span className="pm-muted">还没有标签，可在下面回车添加</span>}
            </div>
            <input className="pm-input pm-tag-input" value={tagDraft} disabled={full}
              placeholder={full ? `最多 ${f.max} 个，已达上限` : '输入后按回车添加一个话题/标签'}
              onChange={e => setTagDraft(e.target.value)}
              onKeyDown={e => {
                if (e.key !== 'Enter') return
                e.preventDefault()
                const t = tagDraft.trim().replace(/^#/, '')
                if (!t) return
                if (f.max && tags.length >= f.max) return
                setTags([...tags, t])
                setTagDraft('')
              }} />
            {counter && <span className="pm-inline-count">{counter}</span>}
          </div>
        )
      }
      case 'select':
        return (
          <select className="pm-select" value={value} onChange={e => onOverride(f.id, e.target.value)}>
            <option value="">未选择（发布时留给你在浏览器里补）</option>
            {f.options?.map(o => <option value={o} key={o}>{o}</option>)}
          </select>
        )
      case 'switch':
        return (
          <label className="pm-switch-row">
            <span className={`pm-switch ${value ? 'on' : ''}`}
              onClick={() => onOverride(f.id, value ? '' : '开')} />
            <span className="pm-muted">{value ? '已开启' : '未开启'}</span>
          </label>
        )
      case 'cover': {
        const path = resolveFieldPath(f, ctx)
        const src = previews[path] || (coverSourceOf(ctx) === 'master' ? masterThumb : undefined)
        return (
          <div className="pm-asset-row">
            <button className={`pm-cover-box ${path ? 'has' : ''}`}
              disabled={busy === 'cover'} onClick={() => coverInput.current?.click()}>
              {src ? <img src={src} alt="封面预览" />
                : path ? <span className="pm-cover-name">{assetName(path)}</span>
                  : <span>＋<br />选封面</span>}
            </button>
            <div className="pm-asset-side">
              <div className="pm-asset-main">{path ? assetName(path) : '还没选封面'}</div>
              <div className="pm-asset-sub">
                推荐 {schema.coverRatio} · {coverSourceOf(ctx) === 'master' ? '来自左边母版封面' : coverSourceOf(ctx) === 'platform' ? '这家单独选的封面' : '点方框选封面'}
              </div>
              {path && <button className="pm-mini-btn" onClick={() => onAssetSelected('cover', { path: '', name: '' })}>移除</button>}
            </div>
          </div>
        )
      }
      case 'file': {
        const path = resolveFieldPath(f, ctx)
        return (
          <div className="pm-asset-row">
            <button className={`pm-video-box ${path ? 'has' : ''}`}
              disabled={busy === 'video'} onClick={() => videoInput.current?.click()}>
              {busy === 'video' ? '正在放到本机…' : path ? '▶' : '＋ 选视频'}
            </button>
            <div className="pm-asset-side">
              <div className="pm-asset-main">{path ? assetName(path) : '还没选视频'}</div>
              <div className="pm-asset-sub">{schema.mediaRule} · {path ? '来自左边母版，在这里换会替换四个平台' : '会先用左边母版视频，没有才在这里选'}</div>
              {path && <button className="pm-mini-btn" onClick={() => onAssetSelected('video', { path: '', name: '' })}>移除</button>}
            </div>
          </div>
        )
      }
      case 'note':
        // 参与话题这类"点选一个"的说明字段，也能真点
        if (f.options?.length) {
          return (
            <div className="pm-topic-picks">
              {f.options.map(o => (
                <button key={o} className={`pm-topic-pick ${overridden && value === o ? 'on' : ''}`}
                  onClick={() => onOverride(f.id, value === o ? '' : o)}>
                  # {o}
                </button>
              ))}
              {value && <span className="pm-muted">已选 1 个：{value}（再点一次取消）</span>}
            </div>
          )
        }
        return <div className="pm-note-line">{f.label}{f.hint ? ` · ${f.hint}` : ''}</div>
      case 'action':
        return <button className={`pm-btn ${f.id === 'submit' ? 'primary' : ''}`} disabled title="预览里不会真提交，用下方「一键发布」">{f.label}</button>
      default:
        return null
    }
  }

  const renderField = (f: FieldDef) => {
    const value = resolveFieldValue(f, ctx)
    const overridden = ctx.overrides[f.id] !== undefined
    const badge = badgeOf(f, overridden)
    const pending = f.required && !fieldFilled(f, ctx)
    return (
      <div className={`pm-field ${pending ? 'is-pending' : ''}`} key={f.id}>
        <div className="pm-label">
          {f.required && <span className="pm-star">*</span>}
          <span className="pm-label-name">{f.label}</span>
          <span className={`pm-badge ${badge.cls}`}>{badge.text}</span>
          {pending && <span className="pm-pending">待补</span>}
          <span className="pm-source">{sourceText(f, ctx)}</span>
        </div>
        <div className="pm-control">{renderControl(f, value, overridden)}</div>
        {f.hint && <div className="pm-hint" title={f.hint}>{f.hint}</div>}
      </div>
    )
  }

  return (
    <div className="pm-wrap" style={{ '--pm': schema.color, '--pm-soft': schema.soft } as React.CSSProperties}>
      <div className="pm-head">
        <div>
          <div className="pm-title">{schema.name} · 发布视频 <span className="pm-pill">母版自动映射</span></div>
          <div className="pm-sub">视频、封面、标题、正文、话题都已从左边自动映射过来。这里只做两件事：核对有没有出入，把多余的字段（如分区、声明）补填一下。每格都能改、能单独选文件。</div>
        </div>
        <button className="pm-link" onClick={() => setShowMap(v => !v)}>{showMap ? '收起映射表' : '查看映射表'}</button>
      </div>

      {/* 这一轮实际发生的适配，让"自适应"看得见 */}
      <div className="pm-adapt">
        <div className="pm-adapt-title">这次自动做了什么</div>
        <div className="pm-adapt-grid">
          <span>标题 <b>{result.titleCount} 字</b> / 上限 {platform === 'bilibili' ? 80 : platform === 'xiaohongshu' ? 20 : '按描述'}</span>
          <span>正文 <b>{result.bodyCount} 字</b></span>
          <span>{result.topicLabel} <b>{result.topicCount} 个</b></span>
          <span>封面 <b>{result.coverRatio}</b></span>
        </div>
        {result.warnings.length > 0 && <div className="pm-warnings">{result.warnings.join(' · ')}</div>}
      </div>

      <div className="pm-status">
        <span className={`pm-status-dot ${ready === required.length ? 'ok' : ''}`} />
        必填 {ready}/{required.length} 项已就绪
        <span className="pm-sep">·</span>
        共 {schema.fields.length} 项
        <span className="pm-sep">·</span>
        {schema.calibrated ? '字段来自真实后台实测' : '字段上限来自官方规则，后台定位待校准'}
        {edited > 0 && <><span className="pm-sep">·</span>已改 {edited} 项 <button className="pm-clear" onClick={onClear}>恢复母版映射</button></>}
      </div>

      {note && <div className="pm-note">{note}</div>}

      {showMap && (
        <div className="pm-map">
          <div className="pm-map-title">字段映射表（唯一数据源：左边母版 → 右边预览 → 真实后台）</div>
          <div className="pm-map-head"><span>字段</span><span>来源</span><span>规则</span><span>后台定位规则（选择器）</span></div>
          {schema.fields.map(f => (
            <div className="pm-map-row" key={f.id}>
              <span>{f.required ? '* ' : ''}{f.label}</span>
              <span>{sourceText(f, ctx)}</span>
              <span>{f.max ? `${f.max}${f.unit || ''}` : f.upload ? '选文件' : '—'}</span>
              <span className="pm-code">{f.selectors?.join(' / ') || '人工确认，不自动填'}</span>
            </div>
          ))}
        </div>
      )}

      {/* 只保留发布视频那一页的表单，没有网站导航 */}
      <div className="pm-form">
        {schema.sections.map(s => {
          const fields = fieldsOf(s.key)
          if (!fields.length) return null
          return (
            <section className="pm-section" key={s.key}>
              <div className="pm-section-head">
                <h3>{s.title}</h3>
                {s.description && <span title={s.description}>{s.description}</span>}
              </div>
              {s.key === 'upload' && (
                <div className="pm-upload-note">点下面的方框就能选本机文件；选好后会立刻出现在下方「一键发布 → 素材」里，发布时直接填进后台。</div>
              )}
              <div className={s.key === 'submit' ? 'pm-submit-row' : ''}>
                {fields.filter(f => !isPlainNote(f)).map(renderField)}
              </div>
            </section>
          )
        })}
        {plainNotes.length > 0 && (
          <details className="pm-extra-notes">
            <summary>发布页还有这 {plainNotes.length} 项可选项（不影响自动映射）</summary>
            {plainNotes.map(f => <div className="pm-extra-row" key={f.id}><b>{f.label}</b>{f.hint ? ` · ${f.hint}` : ''}</div>)}
          </details>
        )}
        <div className="pm-footnote">这是发布预览，按钮不会真的提交；确认无误后用下方「一键发布」。</div>
      </div>

      {/* 隐藏的文件框：封面与视频各一个，全组件复用 */}
      <input ref={coverInput} type="file" accept="image/*" hidden
        onChange={e => { void pickFile('cover', e.target.files?.[0]); e.target.value = '' }} />
      <input ref={videoInput} type="file" accept="video/*,image/*" hidden
        onChange={e => { void pickFile('video', e.target.files?.[0]); e.target.value = '' }} />
    </div>
  )
}
