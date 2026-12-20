// 数据类型定义：草稿（母版）与四个平台的适配结果

export type PlatformKey = 'xiaohongshu' | 'douyin' | 'bilibili' | 'channels'
export type ContentType = 'image' | 'video'

// 母版草稿：用户只编辑这一份，工具自动转成四个平台版本
export interface Draft {
  title: string          // 母版标题
  body: string           // 母版正文
  topics: string[]       // 母版话题（不带 # 号）
  contentType: ContentType
  videoSeconds: number   // 视频时长（秒）
  aiAssisted: boolean    // 是否用了 AI 辅助创作
  location: string       // 地理位置（小红书用）
}

// 单个平台的适配结果
export interface PlatformResult {
  key: PlatformKey
  name: string
  title: string
  body: string
  topics: string[]       // 已按平台格式处理（如 #话题）
  topicLabel: string     // 话题这一栏叫什么（标签/话题）
  titleCount: number
  bodyCount: number
  topicCount: number
  warnings: string[]     // 需要注意的问题（超长、缺失等）
  checks: string[]       // 发布前人工确认项
  coverRatio: string     // 该平台推荐封面比例
}

// 适配总结果
export interface AdaptResult {
  platforms: Record<PlatformKey, PlatformResult>
  masterIssues: string[] // 母版本身的问题
}
