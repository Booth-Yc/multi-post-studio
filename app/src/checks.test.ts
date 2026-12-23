import {test} from 'node:test'
import assert from 'node:assert/strict'
import {check} from './checks'
import {adapt,defaultDraft} from './adapter'
import {buildMappingPayload} from './field-schema'
const draft=defaultDraft()
const ctx={draft,platform:'douyin' as const,adapted:adapt(draft).platforms.douyin,media:['test.mp4'],overrides:{},covers:{'auto3:4':'a','auto4:3':'b','auto16:9':'c',douyinWide:'d'}}
test('独立横版不会改变其他平台，也不覆盖竖版',()=>{
 const d=buildMappingPayload(ctx)
 assert.equal(d.cover.value,'a');assert.equal(d.coverWide.value,'d')
 const b=buildMappingPayload({...ctx,platform:'bilibili'})
 assert.equal(b.cover.value,'b');assert.equal(b.coverWide.value,'c')
})
test('最终文案按平台校验，超长覆盖值和超时视频均拦截',()=>{
 const c={...ctx,overrides:{description:'字'.repeat(1001)}}
 const issues=check('douyin',c,{path:'test.mp4',width:1920,height:1080,seconds:3601,size:1024})
 assert.deepEqual(issues.map(i=>i.id),['description','video'])
 assert.equal(buildMappingPayload(c).description.value,c.overrides.description)
})
test('仅有竖封面时提示补充横封面',()=>{
 assert.ok(check('douyin',{...ctx,covers:{'auto3:4':'a'}}).some(i=>i.id==='cover'))
})
