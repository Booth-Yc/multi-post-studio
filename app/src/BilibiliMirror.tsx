/**
 * B站后台镜像预览：右侧「平台预览」里按真实创作中心发布页的样子展示。
 * 字段、顺序、上限、必填状态全部来自 field-schema.ts（同一张映射表），
 * 在这里改的值会随映射一起送给发布引擎，填进真实后台对应的框。
 */
import { useState } from 'react'
import {
  BILIBILI_FIELDS, BILIBILI_SECTIONS, COVER_PANEL,
  fieldCounter, fieldFilled, resolveFieldValue,
} from './field-schema'
import type { FieldContext, FieldDef, SectionKey } from './field-schema'
import './BilibiliMirror.css'

interface Props {
  ctx: FieldContext
  onOverride: (id: string, value: string) => void
  onClear: () => void
  warnings: string[]
}

const SIDE_NAV = ['首页', '内容管理', '数据中心', '粉丝互动', '创作变现', '创作实验室', '花生 AI', '账号经营服务', '创作设置']

function sourceBadge(f: FieldDef, overridden: boolean) {
  if (overridden) return { text: '已改', cls: 'edited' }
  if (f.source === 'media') return { text: '素材', cls: 'media' }
  if (f.manual) return { text: '人工确认', cls: 'manual' }
  return { text: '母版自动', cls: 'auto' }
}

export default function BilibiliMirror({ ctx, onOverride, onClear, warnings }: Props) {
  const [showMap, setShowMap] = useState(false)
  const fieldsOf = (key: SectionKey) => BILIBILI_FIELDS.filter(f => f.section === key)
  const required = BILIBILI_FIELDS.filter(f => f.required)
  const ready = required.filter(f => fieldFilled(f, ctx)).length
  const edited = Object.keys(ctx.overrides).length

  const renderControl = (f: FieldDef) => {
    const value = resolveFieldValue(f, ctx)
    const overridden = ctx.overrides[f.id] !== undefined
    const counter = fieldCounter(f, ctx)
    const badge = sourceBadge(f, overridden)
    const pending = f.required && !fieldFilled(f, ctx)

    const head = (
      <div className="bm-label">
        {f.required && <span className="bm-star">*</span>}
        <span>{f.label}</span>
        <span className={`bm-badge ${badge.cls}`}>{badge.text}</span>
        {pending && <span className="bm-pending">待补</span>}
      </div>
    )

    let control
    switch (f.kind) {
      case 'text':
        control = (
          <div className="bm-input-wrap">
            <input className="bm-input" value={value} maxLength={f.max}
              placeholder={`请输入${f.label}`}
              onChange={e => onOverride(f.id, e.target.value)} />
            {counter && <span className="bm-counter">{counter}</span>}
          </div>
        )
        break
      case 'textarea':
        control = (
          <div className="bm-input-wrap">
            <textarea className="bm-textarea" value={value} rows={4} maxLength={f.max}
              placeholder={f.hint?.split('，后台')[0] || '填写更全面的相关信息'}
              onChange={e => onOverride(f.id, e.target.value)} />
            {counter && <span className="bm-counter">{counter}</span>}
          </div>
        )
        break
      case 'tags': {
        const tags = value.split(/[,，\n]/).map(s => s.trim()).filter(Boolean)
        control = (
          <>
            <div className="bm-input-wrap">
              <input className="bm-input" value={value} placeholder="用逗号分隔，按回车创建标签"
                onChange={e => onOverride(f.id, e.target.value)} />
              {counter && <span className="bm-counter">{counter}</span>}
            </div>
            <div className="bm-chips">
              {tags.map((t, i) => <span className="bm-chip" key={i}>{t}<i>×</i></span>)}
              {tags.length === 0 && <span className="bm-muted">还没有标签</span>}
            </div>
          </>
        )
        break
      }
      case 'select':
        control = (
          <div className="bm-input-wrap">
            <input className="bm-input bm-select-like" value={value}
              placeholder={`请选择符合您视频内容的${f.label}`}
              onChange={e => onOverride(f.id, e.target.value)} />
            <span className="bm-caret">⌄</span>
          </div>
        )
        break
      case 'file':
        control = value
          ? <div className="bm-file"><span className="bm-file-icon">▶</span><span className="bm-file-name">{value}</span><span className="bm-done">✓ 上传完成</span><span className="bm-replace">更换视频</span></div>
          : <div className="bm-empty-box">＋ 上传视频</div>
        break
      case 'cover':
        control = (
          <div className="bm-cover-row">
            <div className="bm-cover-box">＋ 添加封面</div>
            <div className="bm-cover-tip">
              <div>以下为系统推荐封面，使用 AI 生成可获取更优质封面</div>
              <div className="bm-cover-thumbs"><span className="bm-ai">AI生成</span><span /><span /><span /></div>
              <div className="bm-ratio">4:3 首页推荐 · 16:9 个人空间 · 可勾「双比例同步改动」</div>
            </div>
          </div>
        )
        break
      case 'switch':
        control = (
          <label className="bm-switch-row">
            <span className={`bm-switch ${value ? 'on' : ''}`} onClick={() => onOverride(f.id, value ? '' : '开')} />
            <span className="bm-muted">{value ? '已开启' : '未开启'}</span>
          </label>
        )
        break
      case 'action':
        control = <button className={`bm-btn ${f.id === 'submit' ? 'primary' : ''}`} disabled>{f.label}</button>
        break
      default: // note
        control = <div className="bm-note-line">{f.label}</div>
    }

    return (
      <div className={`bm-field ${pending ? 'is-pending' : ''}`} key={f.id}>
        {head}
        <div className="bm-control">{control}</div>
        {f.hint && <div className="bm-hint" title={f.hint}>{f.hint}</div>}
      </div>
    )
  }

  return (
    <div className="bili-mirror">
      <div className="bm-headbar">
        <div>
          <span className="bm-head-title">镜像 B站创作中心 · 发布视频</span>
          <span className="bm-head-sub">预览里看到的值，就是发布时要填进后台的值</span>
        </div>
        <button className="bm-link" onClick={() => setShowMap(v => !v)}>
          {showMap ? '收起映射表' : '查看字段映射表'}
        </button>
      </div>

      <div className="bm-status">
        <span className={`bm-status-dot ${ready === required.length ? 'ok' : ''}`} />
        必填 {ready}/{required.length} 项已就绪
        <span className="bm-sep">·</span>
        共 {BILIBILI_FIELDS.length} 个字段 / {BILIBILI_SECTIONS.length} 个板块
        {edited > 0 && <><span className="bm-sep">·</span>已改 {edited} 项 <button className="bm-clear" onClick={onClear}>恢复母版值</button></>}
      </div>

      {warnings.length > 0 && (
        <div className="bm-warnings">{warnings.map((w, i) => <div key={i}>{w}</div>)}</div>
      )}

      {showMap && (
        <div className="bm-map">
          <div className="bm-map-title">字段映射表（唯一数据源：左侧母版 → 预览 → 真实后台）</div>
          <div className="bm-map-head"><span>字段</span><span>来源</span><span>上限</span><span>后台定位规则（选择器）</span></div>
          {BILIBILI_FIELDS.map(f => (
            <div className="bm-map-row" key={f.id}>
              <span>{f.required ? '* ' : ''}{f.label}</span>
              <span>{f.manual ? '人工确认' : f.source === 'media' ? '素材' : f.source.replace('adapted.', '母版.')}</span>
              <span>{f.max ? `${f.max}${f.unit || ''}` : '—'}</span>
              <span className="bm-code">{f.selectors?.join(' / ') || '需人工，不做自动填写'}</span>
            </div>
          ))}
        </div>
      )}

      {/* 模拟后台浏览器画面：固定浅色，贴近真实页面 */}
      <div className="bm-browser">
        <div className="bm-topbar">
          <div className="bm-logo">bilibili <b>创作中心</b></div>
          <span className="bm-home">▣ 主站</span>
          <div className="bm-top-right"><span>✉<i>31</i></span><span>🎧</span><span className="bm-avatar" /></div>
        </div>
        <div className="bm-body">
          <aside className="bm-side">
            <button className="bm-publish-btn">↑ 发布</button>
            {SIDE_NAV.map(n => <div className="bm-nav-item" key={n}>{n}</div>)}
          </aside>
          <div className="bm-content">
            {BILIBILI_SECTIONS.map(s => (
              <section className="bm-section" key={s.key}>
                {s.key !== 'submit' && <h3 className="bm-section-title">{s.title}</h3>}
                {s.description && <div className="bm-section-desc" title={s.description}>{s.description}</div>}

                {s.key === 'upload' && (
                  <div className="bm-upload-card">
                    <div className="bm-upload-tabs"><span className="active">{fieldsOf('upload')[0] && resolveFieldValue(fieldsOf('upload')[0], ctx) || '待上传视频'}</span><span className="bm-add">＋ 添加视频</span></div>
                    <button className="bm-addp">＋ 添加分P</button>
                    {fieldsOf('upload').slice(0, 1).map(renderControl)}
                  </div>
                )}

                {s.key === 'basic' && (
                  <>
                    {fieldsOf('basic').filter(f => ['cover', 'title', 'declaration', 'category', 'tags'].includes(f.id)).map(renderControl)}
                    <div className="bm-activity">
                      <div className="bm-label"><span>参与话题</span><span className="bm-badge manual">人工确认</span></div>
                      <div className="bm-activity-chips">
                        {['生活不小野心不大', '寻找100个宝藏vlogger', '舌尖真探事务所', '料理研究所', '了不起的旅行家', 'Vlog生活B面'].map(t =>
                          <span className="bm-activity-chip" key={t}># {t} <i>活动</i></span>)}
                        <span className="bm-more-topic">搜索更多话题 &gt;</span>
                      </div>
                    </div>
                    {fieldsOf('basic').filter(f => f.id === 'description').map(renderControl)}
                  </>
                )}

                {s.key === 'extra' && (
                  <>
                    {fieldsOf('extra').map(renderControl)}
                    <div className="bm-cover-panel">
                      <div className="bm-cover-panel-title">{COVER_PANEL.title}（弹窗）</div>
                      <div className="bm-cover-panel-body">
                        <span>侧栏：{COVER_PANEL.tabs.join(' / ')}</span>
                        <span>比例：{COVER_PANEL.ratios.join(' · ')}</span>
                        <span>{COVER_PANEL.note}</span>
                      </div>
                    </div>
                  </>
                )}

                {s.key === 'submit' && (
                  <div className="bm-submit-row">
                    {fieldsOf('submit').map(renderControl)}
                    <span className="bm-bubble">信息填写后，就可投稿！不需等待上传完成哦~</span>
                  </div>
                )}
              </section>
            ))}
            <div className="bm-footnote">这是镜像预览，按钮不会真的提交；确认无误后用下方「一键发布」。</div>
          </div>
        </div>
      </div>
    </div>
  )
}
