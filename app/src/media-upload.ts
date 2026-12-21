/**
 * 本机素材上传：右侧预览和下方「一键发布」共用同一条链路。
 * 浏览器/桌面窗口里选文件只给文件名，浏览器自动化上传需要完整路径，
 * 所以把文件本体送到本机引擎 /api/media/upload，换回真实绝对路径。
 * 文件只留在这台电脑的 ~/.multi-post-studio/media/，不会上传到任何平台或服务器。
 */
const ENGINE = 'http://127.0.0.1:8787'

export interface PickedAsset {
  /** 本机绝对路径；引擎没启动时是 local:文件名，只能用于演示 */
  path: string
  /** 图片的本机预览地址（blob，仅在本机浏览器内存里） */
  previewUrl?: string
  name: string
}

/** 引擎会加时间戳防重名，显示时把它去掉 */
export function assetName(path: string): string {
  const raw = path.split('/').pop() || path
  return raw.replace(/^\d{10,}-/, '').replace(/^local:/, '')
}

/**
 * 选完一个文件后换回本机路径；engineOn=false 时退化为纯本地演示路径。
 * platform 告诉引擎按哪家的规则校验大小（B站 16GB、抖音 4GB…），
 * 不传就是通用素材，按最宽松档处理。
 */
export async function uploadAsset(file: File, engineOn: boolean, platform?: string): Promise<PickedAsset> {
  const previewUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined
  if (!engineOn) {
    return { path: `local:${file.name}`, previewUrl, name: file.name }
  }
  const params = new URLSearchParams({ name: file.name })
  if (platform) params.set('platform', platform)
  const r = await fetch(`${ENGINE}/api/media/upload?${params}`, {
    method: 'POST', body: file,
  })
  const data = await r.json()
  if (!data.path) throw new Error(data.error || '本机保存失败')
  return { path: data.path as string, previewUrl, name: file.name }
}

/** 生成一张小缩略图存本机，刷新页面后预览里仍能看到封面长什么样 */
export async function thumbnailDataUrl(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error('图片读取失败'))
      img.src = url
    })
    const scale = Math.min(1, 240 / Math.max(img.width, img.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(img.width * scale))
    canvas.height = Math.max(1, Math.round(img.height * scale))
    canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.8)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** 探测引擎是否在线（预览和发布面板共用） */
export async function engineOnline(): Promise<boolean> {
  try {
    const r = await fetch(`${ENGINE}/api/health`, { signal: AbortSignal.timeout(1500) })
    return r.ok
  } catch { return false }
}
