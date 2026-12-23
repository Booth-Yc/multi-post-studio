import {buildMappingPayload,PLATFORM_SCHEMAS,type FieldContext} from './field-schema'
import type {PlatformKey} from './types'
export type VideoInfo={path:string,width:number,height:number,seconds:number,size:number}
export const ratios:Record<PlatformKey,string[]>={douyin:['3:4','4:3'],bilibili:['4:3','16:9'],channels:['3:4'],xiaohongshu:['3:4']}
export function check(key:PlatformKey,ctx:FieldContext,info?:VideoInfo){
 const fields=PLATFORM_SCHEMAS[key].fields, data=buildMappingPayload(ctx,key)
 const issues:{id:string,msg:string}[]=[]
 const add=(id:string,msg:string)=>issues.push({id,msg})
 for(const f of fields){
  const v=data[f.id]?.value.trim()||''
  const tags=v.split(/[,，\n]/).filter(t=>t.trim())
  if(f.required&&(!v||(f.kind==='tags'&&!tags.length)))add(f.id,'补充'+f.label)
  else if(f.max&&(f.kind==='tags'?tags.length:Array.from(v).length)>f.max)add(f.id,f.label+'超过'+f.max+(f.unit||'字'))
  if(f.kind==='tags'&&Array.from(tags.join('')).length>200)add(f.id,'标签总长超过 200 字')
 }
 if(ratios[key].length>1&&!data.coverWide?.value)add('cover','补充横版封面')
 if(info&&ctx.media[0]===info.path){
 const [gb,hours]={douyin:[16,1],bilibili:[16,10],channels:[20,8],xiaohongshu:[20,4]}[key]
 if(info.size>gb*1024**3)add('video','视频超过 '+gb+' GB')
 if(info.seconds>hours*3600)add('video','时长超过 '+hours+' 小时')
 }
 return issues
}
