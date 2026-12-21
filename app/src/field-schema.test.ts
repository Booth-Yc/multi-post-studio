// 字段映射表测试：保证"预览用的表"和"发布时填后台用的表"是同一张
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaultDraft, adapt } from './adapter'
import {
  BILIBILI_FIELDS, BILIBILI_SECTIONS, PLATFORM_SCHEMAS, buildMappingPayload,
  coverPathOf, coverSourceOf, fieldCounter, fieldFilled, resolveFieldPath, resolveFieldValue,
} from './field-schema'
import type { FieldContext } from './field-schema'

const ctx = (): FieldContext => {
  const draft = defaultDraft()
  return { draft, adapted: adapt(draft).platforms.bilibili, media: ['/tmp/我的视频.mp4'], overrides: {} }
}

test('字段 id 唯一，板块顺序与真实后台一致', () => {
  const ids = BILIBILI_FIELDS.map(f => f.id)
  assert.equal(new Set(ids).size, ids.length)
  assert.deepEqual(BILIBILI_SECTIONS.map(s => s.key), ['upload', 'basic', 'extra', 'submit'])
  for (const f of BILIBILI_FIELDS) assert.ok(BILIBILI_SECTIONS.some(s => s.key === f.section))
})

test('必填项覆盖后台红星字段：封面/标题/创作声明/分区/标签/视频', () => {
  const required = BILIBILI_FIELDS.filter(f => f.required).map(f => f.id)
  for (const id of ['video', 'cover', 'title', 'declaration', 'category', 'tags']) {
    assert.ok(required.includes(id), `缺少必填字段 ${id}`)
  }
})

test('实测上限：标题 80、简介 2000、标签 10 个', () => {
  const byId = Object.fromEntries(BILIBILI_FIELDS.map(f => [f.id, f]))
  assert.equal(byId.title.max, 80)
  assert.equal(byId.description.max, 2000)
  assert.equal(byId.tags.max, 10)
})

test('母版值映射进预览值，覆盖值优先', () => {
  const c = ctx()
  const byId = Object.fromEntries(BILIBILI_FIELDS.map(f => [f.id, f]))
  assert.equal(resolveFieldValue(byId.title, c), c.adapted.title)
  assert.equal(resolveFieldValue(byId.description, c), c.adapted.body)
  assert.equal(resolveFieldValue(byId.tags, c), c.adapted.topics.join('，'))
  assert.equal(resolveFieldValue(byId.video, c), '我的视频.mp4')
  assert.equal(fieldCounter(byId.title, c), `${Array.from(c.adapted.title).length}/80`)
  assert.equal(fieldFilled(byId.declaration, c), false)

  const overridden = { ...c, overrides: { title: '我在预览里改的标题' } }
  assert.equal(resolveFieldValue(byId.title, overridden), '我在预览里改的标题')
  assert.equal(fieldFilled(byId.title, overridden), true)
})

test('发布映射与预览显示的是同一份值，且带定位规则', () => {
  const c = { ...ctx(), overrides: { category: 'vlog' } }
  const m = buildMappingPayload(c)
  const byId = Object.fromEntries(BILIBILI_FIELDS.map(f => [f.id, f]))
  assert.equal(m.title.value, resolveFieldValue(byId.title, c))
  assert.equal(m.description.value, resolveFieldValue(byId.description, c))
  assert.equal(m.tags.value, resolveFieldValue(byId.tags, c))
  assert.equal(m.category.value, 'vlog')
  assert.ok(m.title.selectors?.length)
  assert.ok(m.description.selectors?.length)
  assert.ok(m.tags.selectors?.length)
  // 纯提示/按钮不进映射，不会被误填
  assert.equal(m.saveDraft, undefined)
  assert.equal(m.more, undefined)
})

test('四个平台各有自己的字段表，字段来源都指向母版或本机素材', () => {
  for (const key of ['xiaohongshu', 'douyin', 'bilibili', 'channels'] as const) {
    const s = PLATFORM_SCHEMAS[key]
    assert.ok(s.fields.length >= 6, `${key} 字段太少`)
    assert.equal(new Set(s.fields.map(f => f.id)).size, s.fields.length, `${key} 字段 id 重复`)
    assert.ok(s.fields.some(f => f.kind === 'cover'), `${key} 缺封面字段`)
    assert.ok(s.fields.some(f => f.kind === 'file'), `${key} 缺视频字段`)
    for (const f of s.fields) assert.ok(s.sections.some(x => x.key === f.section))
    // 每个平台都能独立打包映射，值来自该平台适配结果
    const c: FieldContext = {
      platform: key, draft: defaultDraft(), adapted: adapt(defaultDraft()).platforms[key],
      media: [], covers: {}, overrides: {},
    }
    const m = buildMappingPayload(c, key)
    assert.ok(m.title || m.description || m.caption)
  }
  assert.equal(PLATFORM_SCHEMAS.bilibili.calibrated, true)
  assert.equal(PLATFORM_SCHEMAS.douyin.calibrated, true)
  assert.equal(PLATFORM_SCHEMAS.channels.calibrated, true)
})

test('封面按平台隔离，选好的路径会进发布映射', () => {
  const draft = defaultDraft()
  const base: FieldContext = {
    platform: 'bilibili', draft, adapted: adapt(draft).platforms.bilibili,
    media: ['/tmp/视频.mp4'], covers: { bilibili: '/tmp/B站封面.png', douyin: '/tmp/抖音封面.jpg' },
    overrides: {},
  }
  assert.equal(coverPathOf(base), '/tmp/B站封面.png')
  const coverField = BILIBILI_FIELDS.find(f => f.kind === 'cover')!
  assert.equal(resolveFieldValue(coverField, base), 'B站封面.png')
  assert.equal(resolveFieldPath(coverField, base), '/tmp/B站封面.png')
  assert.equal(fieldFilled(coverField, base), true)
  assert.equal(buildMappingPayload(base).cover.value, '/tmp/B站封面.png')

  const dy: FieldContext = { ...base, platform: 'douyin', adapted: adapt(draft).platforms.douyin }
  assert.equal(buildMappingPayload(dy, 'douyin').cover.value, '/tmp/抖音封面.jpg')
})

test('母版封面自动映射到没单独选封面的平台，单独选过的优先', () => {
  const draft = defaultDraft()
  const base: FieldContext = {
    platform: 'bilibili', draft, adapted: adapt(draft).platforms.bilibili,
    media: [], covers: {}, masterCover: '/tmp/母版封面.png', overrides: {},
  }
  assert.equal(coverPathOf(base), '/tmp/母版封面.png')
  assert.equal(coverSourceOf(base), 'master')
  assert.equal(buildMappingPayload(base).cover.value, '/tmp/母版封面.png')
  const dy = { ...base, platform: 'douyin' as const, adapted: adapt(draft).platforms.douyin }
  assert.equal(buildMappingPayload(dy, 'douyin').cover.value, '/tmp/母版封面.png')
  const own = { ...base, covers: { bilibili: '/tmp/B站专属.jpg' } }
  assert.equal(coverSourceOf(own), 'platform')
  assert.equal(buildMappingPayload(own).cover.value, '/tmp/B站专属.jpg')
})

test('小红书字段按真实发布页：标题20/正文1000、话题并入正文、封面可设置、上限20GB/4小时', () => {
  const s = PLATFORM_SCHEMAS.xiaohongshu
  assert.equal(s.calibrated, true)
  assert.ok(s.coverRatio.includes('3:4'))
  assert.ok(s.mediaRule.includes('20GB') && s.mediaRule.includes('4 小时'))
  const byId = Object.fromEntries(s.fields.map(f => [f.id, f]))
  for (const id of ['video', 'cover', 'title', 'description', 'tags', 'chapter', 'collection', 'original', 'contentDecl', 'location', 'group', 'quoteNote', 'vote', 'livePreview', 'markFriend', 'route', 'activity', 'shopProduct', 'visibility', 'scheduled', 'saveDraft', 'submit']) {
    assert.ok(byId[id], `小红书缺字段 ${id}`)
  }
  assert.equal(byId.title.max, 20)
  assert.equal(byId.description.max, 1000)
  assert.equal(byId.title.source, 'adapted.title')
  assert.equal(byId.description.source, 'adapted.body')
  assert.equal(byId.tags.kind, 'note', '话题是正文框里的按钮，不单独映射')
  assert.ok(byId.video.hint?.includes('20GB'))
  assert.ok(byId.video.hint?.includes('4 小时'))
  assert.ok(byId.cover.hint?.includes('智能推荐封面'))
  // 板块顺序与真实页面一致，含「更多设置」
  assert.deepEqual(s.sections.map(x => x.key), ['upload', 'basic', 'extra', 'publish', 'submit'])
  // 话题在适配层已并入正文，映射里不带独立话题、正文值含话题
  const draft = defaultDraft()
  const c: FieldContext = {
    platform: 'xiaohongshu', draft, adapted: adapt(draft).platforms.xiaohongshu,
    media: ['/tmp/v.mp4'], overrides: {},
  }
  const m = buildMappingPayload(c, 'xiaohongshu')
  assert.equal(m.tags, undefined, '话题不该单独进映射')
  assert.ok(m.description.value.includes(c.adapted.topics[0].replace(/^#| /g, '')), '正文值应含话题')
})

test('抖音字段按真实发布页：标题30/简介1000、话题并入简介、封面双比例、上限16G', () => {
  const s = PLATFORM_SCHEMAS.douyin
  assert.equal(s.calibrated, true)
  assert.ok(s.coverRatio.includes('3:4') && s.coverRatio.includes('4:3'))
  assert.ok(s.mediaRule.includes('16G'))
  const byId = Object.fromEntries(s.fields.map(f => [f.id, f]))
  for (const id of ['video', 'title', 'description', 'tags', 'officialActivity', 'cover', 'collection', 'declaration', 'chapter', 'location', 'hotspot', 'visibility', 'savePermission', 'scheduled', 'saveDraft', 'submit']) {
    assert.ok(byId[id], `抖音缺字段 ${id}`)
  }
  assert.equal(byId.title.max, 30)
  assert.equal(byId.description.max, 1000)
  assert.equal(byId.title.source, 'adapted.title')
  assert.equal(byId.description.source, 'adapted.body')
  assert.equal(byId.tags.kind, 'note', '话题是描述框里的按钮，不单独映射')
  assert.ok(byId.video.hint?.includes('16G'))
  // 板块顺序与真实页面一致，含「发布设置」
  assert.deepEqual(s.sections.map(x => x.key), ['upload', 'basic', 'extra', 'publish', 'submit'])
  // 话题并入简介值
  const draft = defaultDraft()
  const c: FieldContext = {
    platform: 'douyin', draft, adapted: adapt(draft).platforms.douyin,
    media: ['/tmp/v.mp4'], overrides: {},
  }
  const m = buildMappingPayload(c, 'douyin')
  assert.equal(m.tags, undefined, '话题不该单独进映射')
  assert.ok(m.description.value.includes(c.adapted.topics[0].replace(/^#| /g, '')), '简介值应含话题')
})

test('视频号字段按真实发布页：短标题/描述来自母版，话题并入描述，上限 20GB/封面 3:4', () => {
  const s = PLATFORM_SCHEMAS.channels
  assert.equal(s.calibrated, true)
  assert.equal(s.coverRatio, '3:4（个人主页和分享卡片）')
  assert.ok(s.mediaRule.includes('20GB'))
  const byId = Object.fromEntries(s.fields.map(f => [f.id, f]))
  // 截图里的真实字段都在
  for (const id of ['video', 'cover', 'description', 'shortTitle', 'topics', 'location', 'collection', 'link', 'activity', 'scheduled', 'videoMark', 'saveDraft', 'preview', 'submit']) {
    assert.ok(byId[id], `视频号缺字段 ${id}`)
  }
  assert.equal(byId.description.required, true)
  assert.equal(byId.shortTitle.source, 'adapted.title')
  assert.equal(byId.description.source, 'adapted.body')
  assert.ok(byId.video.hint?.includes('20GB'))
  assert.ok(byId.cover.hint?.includes('3:4'))
  // 话题是描述框里的按钮，不单独映射；但发布时并入描述值
  const draft = defaultDraft()
  const c: FieldContext = {
    platform: 'channels', draft, adapted: adapt(draft).platforms.channels,
    media: ['/tmp/v.mp4'], overrides: {},
  }
  const m = buildMappingPayload(c, 'channels')
  assert.equal(m.topics, undefined, '话题不该单独进映射')
  assert.ok(m.description.value.includes(c.adapted.topics[0].replace(/^#|#$| /g, '')), '描述值应含话题')
})

test('预览里亲自选过的人工项带 userSet，发布时才会自动填', () => {
  const c = ctx()
  const auto = buildMappingPayload(c)
  assert.equal(auto.declaration.userSet, false)
  assert.equal(auto.declaration.manual, true)
  const picked = { ...c, overrides: { declaration: '自制', category: 'vlog' } }
  const m = buildMappingPayload(picked)
  assert.equal(m.declaration.userSet, true)
  assert.equal(m.declaration.value, '自制')
  assert.equal(m.category.value, 'vlog')
})
