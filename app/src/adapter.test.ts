// 适配引擎单元测试（用 Node 内置测试，无需额外依赖）
// 运行：npx tsx --test src/adapter.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { adapt, charCount, defaultDraft } from './adapter'

test('字符数按字算，中文和 emoji 各算一个', () => {
  assert.equal(charCount('abc'), 3)
  assert.equal(charCount('收纳整理'), 4)
  assert.equal(charCount('😀😀'), 2)
})

test('默认草稿通过母版体检', () => {
  const r = adapt(defaultDraft())
  assert.equal(r.masterIssues.length, 0)
})

test('小红书标题超 20 字会截断并告警', () => {
  const d = defaultDraft()
  d.title = '这是一个非常非常非常长的标题用来测试小红书二十字硬上限会不会被正确截断掉'
  const r = adapt(d)
  const xhs = r.platforms.xiaohongshu
  assert.ok(charCount(xhs.title) <= 20)
  assert.ok(xhs.title.endsWith('…'))
  assert.ok(xhs.warnings.some(w => w.includes('20 字')))
  assert.ok(r.masterIssues.some(i => i.includes('20 字')))
})

test('抖音话题最多 5 个，B站标签最多 10 个', () => {
  const d = defaultDraft()
  d.topics = Array.from({ length: 12 }, (_, i) => `话题${i + 1}`)
  const r = adapt(d)
  assert.equal(r.platforms.douyin.topics.length, 5)
  assert.equal(r.platforms.bilibili.topics.length, 10)
  assert.equal(r.platforms.xiaohongshu.topics.length, 10)
})

test('视频号 3 行以上折叠提醒', () => {
  const d = defaultDraft()
  d.body = '第一行\n第二行\n第三行\n第四行\n第五行'
  const r = adapt(d)
  assert.ok(r.platforms.channels.warnings.some(w => w.includes('折叠')))
})

test('AI 辅助会在小红书生成标注检查项', () => {
  const d = defaultDraft()
  d.aiAssisted = true
  const r = adapt(d)
  assert.ok(r.platforms.xiaohongshu.checks.some(c => c.includes('AI 辅助创作')))
})

test('视频超 1 小时触发母版提醒（四家里最严的是抖音 1 小时）', () => {
  const d = defaultDraft()
  d.contentType = 'video'
  d.videoSeconds = 7200
  const r = adapt(d)
  assert.ok(r.masterIssues.some(i => i.includes('1 小时')))
})

test('B站简介按真实后台实测 2000 字上限截断', () => {
  const d = defaultDraft()
  d.body = '字'.repeat(2100)
  const r = adapt(d)
  const b = r.platforms.bilibili
  assert.ok(charCount(b.body) <= 2000)
  assert.ok(b.warnings.some(w => w.includes('2000')))
  // 250 字是旧规则，真实后台是 0/2000，别再提前截断
  d.body = '字'.repeat(300)
  assert.equal(charCount(adapt(d).platforms.bilibili.body), 300)
})

test('空话题会提醒补话题', () => {
  const d = defaultDraft()
  d.topics = []
  const r = adapt(d)
  assert.ok(r.masterIssues.some(i => i.includes('话题')))
})

test('四个平台都产出结果且封面比例不同', () => {
  const r = adapt(defaultDraft())
  const keys = ['xiaohongshu', 'douyin', 'bilibili', 'channels'] as const
  for (const k of keys) assert.ok(r.platforms[k], `缺少 ${k}`)
  assert.ok(r.platforms.xiaohongshu.coverRatio.includes('3:4'))
  assert.ok(r.platforms.douyin.coverRatio.includes('3:4') && r.platforms.douyin.coverRatio.includes('4:3'))
  assert.ok(r.platforms.bilibili.coverRatio.includes('4:3'))
})
