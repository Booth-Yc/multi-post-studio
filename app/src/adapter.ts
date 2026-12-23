// 多平台适配引擎：把一份母版草稿，按四个平台的规则转成各自版本
// 规则来源：docs/PLATFORM_RULES.md（2026-12-20 查证）
// 全部是纯函数：输入相同永远输出相同，不碰浏览器、不碰网络，方便测试

import type { Draft, PlatformResult, PlatformKey, AdaptResult } from './types'

// 按"字符"数而非 JS 的字节长度计算（中文一个字算一个，emoji 也算一个）
export function charCount(s: string): number {
  return Array.from(s.trim()).length
}

// 按字符截断，超出的用 … 代替
function truncate(s: string, max: number): { text: string; cut: boolean } {
  const chars = Array.from(s.trim())
  if (chars.length <= max) return { text: s.trim(), cut: false }
  return { text: chars.slice(0, max - 1).join('') + '…', cut: true }
}

// 话题格式：小红书/B站用 #开头空格分隔，抖音正文里带 #，视频号 #xx#
function formatTopics(topics: string[], style: 'hash' | 'plain'): string[] {
  return topics
    .map(t => t.trim().replace(/^#+/, ''))
    .filter(Boolean)
    .map(t => style === 'hash' ? `#${t}` : t)
}

// 母版体检：按最严格的平台（小红书标题 20 字）标准检查
function checkMaster(draft: Draft): string[] {
  const issues: string[] = []
  const titleLen = charCount(draft.title)
  if (titleLen > 20) {
    issues.push(`标题 ${titleLen} 字，超过小红书 20 字硬上限，适配时会自动截断（建议母版就写 20 字内）`)
  }
  // 四家发布页实测后，时长最严的是抖音 1 小时；小红书已放宽到 4 小时。超过 1 小时提醒按最严的那家来。
  if (draft.contentType === 'video' && draft.videoSeconds > 3600) {
    issues.push(`视频 ${Math.round(draft.videoSeconds / 60)} 分钟，超过抖音 1 小时上限（四家里最严），建议母版控制在 1 小时内`)
  }
  if (draft.topics.length === 0) {
    issues.push('还没填话题，四个平台都建议至少带 2–3 个话题')
  }
  if (titleLen > 0 && titleLen <= 10 && draft.title.length > 0) {
    // 核心搜索词前置的提醒不算问题，作为提示放在具体平台里
  }
  return issues
}

// 小红书：标题 20 字硬上限、正文（含话题）1000 字、话题在正文框点 #话题、3:4 封面（2026-12-21 发布页截图实测）
function adaptXiaohongshu(draft: Draft): PlatformResult {
  const warnings: string[] = []
  const checks: string[] = []

  const t = truncate(draft.title, 20)
  if (t.cut) warnings.push('标题超过 20 字，已自动截断（小红书硬上限，首页只显示前 16 字，核心词请前置）')
  if (charCount(draft.title) > 0 && charCount(draft.title) <= 10) {
    warnings.push('标题偏短，小红书搜索权重集中在前 10 字，建议把核心关键词放进来')
  }

  // 话题是正文框里的 #话题 按钮，没有独立话题框，所以按 1000 字上限把话题并进正文算总长
  const topics = formatTopics(draft.topics.slice(0, 10), 'hash')
  if (draft.topics.length > 10) warnings.push(`原有 ${draft.topics.length} 个话题，小红书最多 10 个，已取前 10 个`)
  const missing=topics.filter(t=>!draft.body.includes(t))
  const topicText = missing.length ? `\n\n${missing.join(' ')}` : ''
  const body = truncate(draft.body + topicText, 1000)
  if (body.cut) warnings.push('正文（含话题）超过 1000 字，已自动截断')

  if (draft.aiAssisted) {
    checks.push('用了 AI 辅助创作：发布页「原创声明」要如实打开，「添加内容类型声明」按实际情况选，纯 AI 内容正文开头主动标注')
  }
  checks.push('检查无广告法极限词（最/第一/100%/顶级/万能）')
  checks.push('检查图片无其他平台水印、正文无微信/手机号/二维码等站外导流')
  checks.push('话题在正文框里点 #话题 从联想气泡点选才算带上，直接打字不算')
  if (draft.contentType === 'video') {
    checks.push('发布页实测：4 小时以内、最大 20GB，推荐 mp4/mov；超过 1080P 用网页端上传画质更清晰')
  }
  if (draft.location) checks.push(`发布时可在「添加组件 > 添加地点」加上：${draft.location}`)

  return {
    key: 'xiaohongshu', name: '小红书',
    title: t.text, body: body.text, topics,
    topicLabel: '话题',
    titleCount: charCount(t.text), bodyCount: charCount(body.text), topicCount: topics.length,
    warnings, checks, coverRatio: '3:4 竖版（1080×1440）'
  }
}

// 抖音：作品文字（含话题）≤1000 字、话题≤5 个且要点选、9:16 封面
// 抖音：作品描述框上半是标题 0/30、下半是简介 0/1000，话题点联想气泡（2026-12-21 发布页截图实测）
function adaptDouyin(draft: Draft): PlatformResult {
  const warnings: string[] = []
  const checks: string[] = []

  const t = truncate(draft.title, 30)
  const title = t.text
  if (t.cut) warnings.push('作品标题超过 30 字，已自动截断（发布页计数 0/30）')
  const body = truncate(draft.body, 1000).text
  // 抖音把标题+正文+话题算在一起，总长不能超过 1000
  const topics = formatTopics(draft.topics.slice(0, 5), 'plain')
  const total = charCount(title) + charCount(body) + topics.reduce((n, t) => n + charCount(t), 0)
  if (total > 1000) warnings.push(`作品文字合计 ${total} 字，超过抖音 1000 字上限（含话题和 @），请精简`)
  if (draft.topics.length > 5) warnings.push(`原有 ${draft.topics.length} 个话题，抖音实测最多 5 个，已取前 5 个`)

  checks.push('话题必须在发布页从联想气泡点选，直接打字输入的话题不算数')
  checks.push('设置封面要传两张：竖封面 3:4、横封面 4:3，都可点「选择封面」')
  if (draft.contentType === 'video') {
    checks.push('发布页实测：1 小时以内、16G 以内，鼓励原生中长视频，支持 4K')
  }

  return {
    key: 'douyin', name: '抖音',
    title, body, topics,
    topicLabel: '话题（需点选）',
    titleCount: charCount(title), bodyCount: charCount(body), topicCount: topics.length,
    warnings, checks, coverRatio: '竖 3:4 + 横 4:3 两张'
  }
}

// B站：标题≤80、简介≤2000（2026-12-21 真实后台实测 0/2000）、标签≤10、话题≤1、分区不可改、双比例封面
function adaptBilibili(draft: Draft): PlatformResult {
  const warnings: string[] = []
  const checks: string[] = []

  const t = truncate(draft.title, 80)
  if (t.cut) warnings.push('标题超过 80 字，已自动截断（B站接口上限）')

  const body = truncate(draft.body, 2000)
  if (body.cut) warnings.push('简介超过 2000 字，已自动截断（B站发布页实测上限）')

  // 标签最多 10 个，总长不超过 200 字
  const picked: string[] = []
  let len = 0
  for (const raw of draft.topics) {
    const tag = raw.trim().replace(/^#+/, '')
    if (!tag) continue
    if (picked.length >= 10 || len + charCount(tag) > 200) break
    picked.push(tag)
    len += charCount(tag)
  }
  if (draft.topics.length > picked.length) warnings.push(`话题数与总长超过 B站上限（10 个 / 200 字），已截取前 ${picked.length} 个`)

  checks.push('创作声明必填：在后台下拉里选符合稿件内容的声明')
  checks.push('分区必须选对：投递后不能改，选错只能删了重投')
  checks.push('参与话题最多 1 个且投递后不能改，没把握就不加')
  checks.push('封面制作里确认 4:3（首页推荐）与 16:9（个人空间）两种比例，可勾「双比例同步改动」')
  if (draft.contentType === 'video') {
    checks.push('视频网页端 16G / 10 小时以内，推荐 MP4/MOV/MKV、H.264/H.265、aac 音频')
  }

  return {
    key: 'bilibili', name: 'B站',
    title: t.text, body: body.text, topics: picked,
    topicLabel: '标签',
    titleCount: charCount(t.text), bodyCount: charCount(body.text), topicCount: picked.length,
    warnings, checks, coverRatio: '4:3 与 16:9 两个位置'
  }
}

// 视频号：视频描述框承载正文与话题、短标题选填、3 行折叠（2026-12-21 发布页截图实测）
function adaptChannels(draft: Draft): PlatformResult {
  const warnings: string[] = []
  const checks: string[] = []

  const body = truncate(draft.body, 1000)
  if (body.cut) warnings.push('视频描述超过 1000 字，已自动截断')

  // 视频号 3 行折叠：这里只提醒，不替用户砍内容
  const lineCount = body.text.split('\n').filter(l => l.trim()).length
  if (lineCount > 3) warnings.push(`视频描述有 ${lineCount} 行，视频号超过 3 行会折叠，重要信息请放前 3 行`)

  const topics = formatTopics(draft.topics.slice(0, 10), 'hash')
  if (topics.length < 3) warnings.push('视频号建议至少 3 个热门标签，曝光机会更大')

  checks.push('视频号没有第三方发布接口：程序靠本机浏览器自动化在视频号助手后台发表')
  checks.push('不能用 GIF 图片和 HDR 视频；H.265 视频要在 iOS 或 Mac Safari 发表')
  checks.push('不能纯发文字，必须配视频或图片')
  if (draft.contentType === 'video') {
    checks.push('发布页实测：8 小时以内、不超过 20GB、建议 1080p 及以上；封面 3:4')
  }

  return {
    key: 'channels', name: '视频号',
    title: truncate(draft.title, 20).text, body: body.text, topics,
    topicLabel: '话题',
    titleCount: charCount(draft.title), bodyCount: charCount(body.text), topicCount: topics.length,
    warnings, checks, coverRatio: '3:4（个人主页和分享卡片）'
  }
}

// 主入口：一份母版 → 四个平台结果
export function adapt(draft: Draft): AdaptResult {
  return {
    masterIssues: checkMaster(draft),
    platforms: {
      xiaohongshu: adaptXiaohongshu(draft),
      douyin: adaptDouyin(draft),
      bilibili: adaptBilibili(draft),
      channels: adaptChannels(draft),
    }
  }
}

// 平台顺序（界面展示用）
export const PLATFORM_ORDER: PlatformKey[] = ['xiaohongshu', 'douyin', 'bilibili', 'channels']

// 默认母版草稿（让用户打开就有东西看）
export function defaultDraft(): Draft {
  return {
    title: '3个动作，让桌面整洁到不想收拾',
    body: '桌面乱不是懒，是收纳方法没选对。\n\n1. 所有东西先清空，只放回一周内用过的\n2. 给每类物品固定一个"家"，用完必归位\n3. 每天睡前花 2 分钟复位，第二天效率翻倍\n\n你有什么收纳妙招？评论区聊聊～',
    topics: ['收纳整理', '桌面改造', '生活技巧', '效率提升', '断舍离'],
    contentType: 'image',
    videoSeconds: 60,
    aiAssisted: false,
    location: '',
  }
}
