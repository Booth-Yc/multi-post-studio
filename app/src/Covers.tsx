import {useState} from 'react'
import {uploadAsset,thumbnailDataUrl} from './media-upload'
import {ratios} from './checks'
import type {PlatformKey} from './types'

export async function crop(file:File,ratio:string,x=50,y=50){
 const img=await createImageBitmap(file)
 try{
 const [w,h]=ratio.split(':').map(Number),r=w/h
 const sw=Math.min(img.width,img.height*r),sh=sw/r
 const c=document.createElement('canvas')
 c.width=w===3?1080:w===4?1440:1920;c.height=c.width/r
 c.getContext('2d')!.drawImage(img,(img.width-sw)*x/100,(img.height-sh)*y/100,sw,sh,0,0,c.width,c.height)
 const blob=await new Promise<Blob>((ok,no)=>c.toBlob(b=>b?ok(b):no(Error('生成封面失败')),'image/jpeg',.94))
 return new File([blob],Date.now()+'-'+ratio.replace(':','x')+'.jpg',{type:'image/jpeg'})
 }finally{img.close()}
}
export async function saveImage(file:File,on:boolean){
 const asset=await uploadAsset(file,on)
 if(asset.previewUrl)URL.revokeObjectURL(asset.previewUrl)
 return {path:asset.path,thumb:await thumbnailDataUrl(file)}
}
export function Covers({platform,photos,original,change,busy}:{platform:PlatformKey,photos:Record<string,string>,original?:File,change:(key:string,file?:File)=>void,busy:boolean}){
 return <div className="variants">{ratios[platform].map((ratio,i)=>{
 const k=platform+(i?'Wide':'')
 return <Slot key={k} ratio={ratio} thumb={photos[k]||photos['auto'+ratio]} original={original} apply={f=>change(k,f)} busy={busy} custom={!!photos[k]}/>
 })}</div>
}
function Slot({ratio,thumb,original,apply,busy,custom}:{ratio:string,thumb?:string,original?:File,apply:(f?:File)=>void,busy:boolean,custom:boolean}){
 const [src,set]=useState<File>(),[x,X]=useState(50),[y,Y]=useState(50)
 const [url,U]=useState('')
 function edit(f:File){if(url)URL.revokeObjectURL(url);U(URL.createObjectURL(f));set(f);X(50);Y(50)}
 function clear(){URL.revokeObjectURL(url);U('');set(undefined)}
 return <div><strong>{ratio} · {custom?'独立封面':'跟随母版'}</strong>
 {(url||thumb)&&<img src={url||thumb} style={{aspectRatio:ratio.replace(':','/'),objectPosition:x+'% '+y+'%'}}/>}
 {src?<><label>左右<input type="range" value={x} onChange={e=>X(+e.target.value)}/></label><label>上下<input type="range" value={y} onChange={e=>Y(+e.target.value)}/></label>
 <button disabled={busy} onClick={async()=>{try{apply(await crop(src,ratio,x,y));clear()}catch{alert('图片无法读取，请换一张')}}}>应用裁剪</button><button onClick={clear}>取消</button></>:<>
 <label className="pick">另选图片<input hidden type="file" accept="image/*" disabled={busy} onChange={e=>{const f=e.target.files?.[0];if(f)edit(f);e.target.value=''}}/></label>
 {original&&<button disabled={busy} onClick={()=>edit(original)}>调整构图</button>}
 {custom&&<button disabled={busy} onClick={()=>apply()}>跟随母版</button>}</>}
 </div>
}
