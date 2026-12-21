// 字段映射表测试：保证"预览用的表"和"发布时填后台用的表"是同一张
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaultDraft, adapt } from './adapter'
import {
  BILIBILI_FIELDS, BILIBILI_SECTIONS, buildMappingPayload,
  fieldCounter, fieldFilled, resolveFieldValue,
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
