/**
 * B站创作中心「发布视频」页字段映射表（唯一数据源）
 * ---------------------------------------------------------------
 * 来源：2026-12-21 用户提供的四张真实后台截图（发布页顶部 / 封面制作弹窗 /
 * 基本信息中段 / 页面底部），不是网上抄的规则。
 *
 * 这份表同时被两处使用，避免"预览里看到一套、发布时填另一套"：
 *   1) 右侧「平台预览 · 镜像后台视图」按它渲染字段、计数、必填状态；
 *   2) 一键发布时把「字段值 + 定位规则（选择器）」一起送给本机引擎，
 *      引擎按同一张表把值填进真实后台对应的框。
 *
 * 选择器 = 告诉程序"页面里哪个框是标题/简介/标签"的定位描述。
 * B站页面由 React 渲染且常改版，所以每个字段允许多个候选，依次尝试。
 */

import type { Draft } from './types'

export type FieldKind = 'text' | 'textarea' | 'tags' | 'select' | 'cover' | 'file' | 'switch' | 'note' | 'action'
export type FieldSource = 'adapted.title' | 'adapted.body' | 'adapted.topics' | 'media' | 'manual'
export type SectionKey = 'upload' | 'basic' | 'extra' | 'submit'

export interface FieldDef {
  id: string
  /** 后台页面上的字段名 */
  label: string
  section: SectionKey
  kind: FieldKind
  /** 后台标了红色星号，不填不让发 */
  required?: boolean
  source: FieldSource
  /** 字数/个数上限 */
  max?: number
  /** 上限的单位说明 */
  unit?: string
  /** 页面上的提示文字或需要人工确认的规则 */
  hint?: string
  /** 下拉可选值（能确认的才写，不确定就留给人工） */
  options?: string[]
  /** 真实后台定位规则，按优先级排列 */
  selectors?: string[]
  /** 这一步必须由本人在后台/弹出的浏览器里选，程序不猜 */
  manual?: boolean
}

export interface SectionDef {
  key: SectionKey
  title: string
  description?: string
}

/** 页面板块顺序（与真实后台一致） */
export const BILIBILI_SECTIONS: SectionDef[] = [
  {
    key: 'upload',
    title: '发布视频',
    description: '先传视频，页面显示「上传完成」后才会出现下面填稿件信息的表单；可添加分P、更换视频。',
  },
  {
    key: 'basic',
    title: '基本设置',
    description: '带红色星号的是必填项。封面制作弹窗里要同时确认 4:3（首页推荐）和 16:9（个人空间）两种比例。',
  },
  {
    key: 'extra',
    title: '更多设置',
    description: '可选设置，多数需要按稿件情况人工判断。',
  },
  { key: 'submit', title: '提交', description: '存草稿 / 立即投稿' },
]

/** 真实后台的全部字段（顺序即页面从上到下的顺序） */
export const BILIBILI_FIELDS: FieldDef[] = [
  // ===== 发布视频 =====
  {
    id: 'video', label: '视频文件', section: 'upload', kind: 'file', required: true,
    source: 'media',
    hint: '网页端 16G 以内、10 小时以内（粉丝≥1000 解锁 64G）；推荐 MP4/MOV/MKV、H.264/H.265 编码、aac 音频',
    selectors: ['input[type="file"][accept*=".mp4"]'],
  },
  { id: 'addVideo', label: '添加视频', section: 'upload', kind: 'note', source: 'manual', manual: true, hint: '可继续添加下一个视频' },
  { id: 'addPart', label: '添加分P', section: 'upload', kind: 'note', source: 'manual', manual: true, hint: '多 P 稿件用' },
  { id: 'replaceVideo', label: '更换视频', section: 'upload', kind: 'note', source: 'manual', manual: true, hint: '上传完成条目右侧的「更换视频」' },

  // ===== 基本设置 =====
  {
    id: 'cover', label: '封面', section: 'basic', kind: 'cover', required: true,
    source: 'manual', manual: true,
    hint: '系统推荐封面 / AI 生成；两个比例（4:3 首页推荐、16:9 个人空间）都会展示给观众，可勾「双比例同步改动」；上传封面支持拖拽图片',
  },
  {
    id: 'title', label: '标题', section: 'basic', kind: 'text', required: true,
    source: 'adapted.title', max: 80, unit: '字',
    hint: '后台计数形如 25/80',
    selectors: ['input[placeholder*="标题"]', 'input[class*="title"]', '.video-title input'],
  },
  {
    id: 'declaration', label: '创作声明', section: 'basic', kind: 'select', required: true,
    source: 'manual', manual: true,
    hint: '后台占位文字「请选择符合您视频内容的创作声明」，下拉里按稿件实际情况选',
  },
  {
    id: 'category', label: '分区', section: 'basic', kind: 'select', required: true,
    source: 'manual', manual: true,
    hint: '投递后不能改，选错只能删了重投（截图里当前为 vlog）',
  },
  {
    id: 'tags', label: '标签', section: 'basic', kind: 'tags', required: true,
    source: 'adapted.topics', max: 10, unit: '个',
    hint: '按回车键 Enter 创建标签；后台显示「还可以添加 N 个标签」；下方有推荐标签可直接点选',
    selectors: ['input[placeholder*="标签"]', 'input[class*="tag"]', 'input[placeholder*="话题"]'],
  },
  {
    id: 'activity', label: '参与话题', section: 'basic', kind: 'note',
    source: 'manual', manual: true,
    hint: '活动话题（如 生活不小野心不大、寻找100个宝藏vlogger、Vlog生活B面 等），可「搜索更多话题」；最多 1 个且投递后不可改',
  },
  {
    id: 'description', label: '简介', section: 'basic', kind: 'textarea',
    source: 'adapted.body', max: 2000, unit: '字',
    hint: '占位文字「填写更全面的相关信息，让更多的人能找到你的视频吧」，后台计数 0/2000',
    selectors: ['textarea[placeholder*="简介"]', '[contenteditable="true"]', 'textarea'],
  },

  // ===== 更多设置 =====
  {
    id: 'scheduled', label: '定时发布', section: 'extra', kind: 'switch',
    source: 'manual', manual: true,
    hint: '最早≥5分钟 / 最晚≤15天；花火、预约、互动视频稿件不可修改或取消',
  },
  {
    id: 'collection', label: '加入合集', section: 'extra', kind: 'note',
    source: 'manual', manual: true,
    hint: '合集功能用于收集整理系列性稿件；开通需权益中心等级达 Lv2',
  },
  {
    id: 'commercial', label: '商业推广', section: 'extra', kind: 'switch',
    source: 'manual', manual: true, hint: '勾选「增加商业推广信息」',
  },
  {
    id: 'more', label: '更多设置', section: 'extra', kind: 'note',
    source: 'manual', manual: true, hint: '含声明与其他高级选项，按稿件情况人工确认',
  },

  // ===== 提交 =====
  { id: 'saveDraft', label: '存草稿', section: 'submit', kind: 'action', source: 'manual', manual: true },
  {
    id: 'submit', label: '立即投稿', section: 'submit', kind: 'action', source: 'manual', manual: true,
    hint: '页面引导气泡：「信息填写后，就可投稿！不需等待上传完成哦~」',
  },
]

/** 封面制作弹窗的板块说明（预览里作为提示展示） */
export const COVER_PANEL = {
  title: '封面制作',
  tabs: ['智能（AI 智能生成封面）', '模版', '文字', '贴纸', '滤镜'],
  ratios: ['首页推荐封面（4:3）', '个人空间封面（16:9）'],
  note: '两个比例的封面都会被展示给观众，请确认 4:3、16:9 比例下的封面效果；可开「双比例同步改动」',
  features: ['配置封面遇到问题？', '上传封面（拖拽图片或点击上传）', '4:3 封面预览（首页推荐 / 个人空间）'],
}

/** 输入上下文：母版 + 该平台适配结果 + 已选素材 + 用户在镜像预览里的覆盖值 */
export interface FieldContext {
  draft: Draft
  adapted: { title: string; body: string; topics: string[] }
  media: string[]
  overrides: Record<string, string>
}

/** 取一个字段当前该显示 / 该填进后台的值（覆盖值优先） */
export function resolveFieldValue(field: FieldDef, ctx: FieldContext): string {
  if (ctx.overrides[field.id] !== undefined) return ctx.overrides[field.id]
  switch (field.source) {
    case 'adapted.title': return ctx.adapted.title
    case 'adapted.body': return ctx.adapted.body
    case 'adapted.topics': return ctx.adapted.topics.join('，')
    case 'media': {
      const p = ctx.media[0]
      return p ? p.split('/').pop() || p : ''
    }
    default: return ''
  }
}

/** 字段值是否为空（用于必填项状态） */
export function fieldFilled(field: FieldDef, ctx: FieldContext): boolean {
  return resolveFieldValue(field, ctx).trim().length > 0
}

/** 一行字段的计数展示，如 "25/80" */
export function fieldCounter(field: FieldDef, ctx: FieldContext): string | null {
  if (!field.max) return null
  const v = resolveFieldValue(field, ctx)
  const n = field.kind === 'tags'
    ? v.split(/[,，\n]/).map(s => s.trim()).filter(Boolean).length
    : Array.from(v).length
  return `${n}/${field.max}`
}

/** 发布时送给引擎的映射条目：字段 id → 值 + 定位规则 + 类型 */
export interface MappingEntry {
  value: string
  kind: FieldKind
  selectors?: string[]
  required?: boolean
  manual?: boolean
}
export type MappingPayload = Record<string, MappingEntry>

/** 把同一张表打包成发布请求的一部分，引擎照着填真实后台 */
export function buildMappingPayload(ctx: FieldContext): MappingPayload {
  const out: MappingPayload = {}
  for (const f of BILIBILI_FIELDS) {
    if (f.kind === 'note' || f.kind === 'action') continue
    out[f.id] = {
      value: resolveFieldValue(f, ctx),
      kind: f.kind,
      selectors: f.selectors,
      required: f.required,
      manual: f.manual,
    }
  }
  return out
}
