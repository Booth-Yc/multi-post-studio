// 公共类型定义：发布引擎与界面之间的契约

/** 四个支持的平台 */
export type Platform = 'xiaohongshu' | 'douyin' | 'bilibili' | 'wechat';

/** 内容形式 */
export type ContentKind = 'image' | 'video';

/** 一篇待发布的内容（用户只在左边填一次） */
export interface PostContent {
  title: string;
  body: string;
  tags: string[];
  /** 本地媒体文件的绝对路径数组（图片或视频） */
  media: string[];
  kind: ContentKind;
}

/**
 * 字段映射条目：界面「镜像后台预览」里的一个字段，对应真实后台的一个输入框。
 * 表里带着定位规则（选择器），发布时引擎照着这张表把 value 填进后台。
 */
export interface FieldMappingEntry {
  value: string;
  kind: string;
  selectors?: string[];
  required?: boolean;
  /** 需要人工在后台确认，程序不自动填 */
  manual?: boolean;
  /** 用户在预览里亲自选过，可以自动填进后台 */
  userSet?: boolean;
}

export type FieldMapping = Record<string, FieldMappingEntry>;

/** 单个平台的发布配置（勾选哪个平台、用哪个账号） */
export interface PublishTarget {
  platform: Platform;
  /** 可选：指定账号别名，不填则用该平台默认账号 */
  account?: string;
  /** 可选：该平台专用的适配后内容（标题/正文/标签）；不填则用全局 content */
  content?: PostContent;
  /** 可选：镜像预览同款字段映射表，发布时按它填真实后台 */
  mapping?: FieldMapping;
}

/** 单条发布结果 */
export interface PublishResult {
  platform: Platform;
  ok: boolean;
  /** 平台返回的链接或作品 ID（能拿到就填） */
  url?: string;
  /** 失败原因 */
  error?: string;
  /** 耗时毫秒 */
  elapsedMs: number;
  /** 该平台是否为模拟后台（demo 模式） */
  demo?: boolean;
}

/** 一次一键发布的汇总结果 */
export interface PublishReport {
  id: string;
  startedAt: string;
  finishedAt: string;
  results: PublishResult[];
  succeeded: number;
  failed: number;
}

/** 登录态在磁盘上的加密封装 */
export interface SessionEnvelope {
  platform: Platform;
  account: string;
  createdAt: string;
  /** AES-256-GCM 加密后的 Playwright storageState JSON */
  ciphertext: string;
  iv: string;
  authTag: string;
}

/** 平台适配器统一接口 */
export interface PlatformAdapter {
  platform: Platform;
  /** 在浏览器中完成一次发布；page 已加载登录态 */
  publish(page: import('playwright').Page, content: PostContent, opts: AdapterOptions): Promise<{ url?: string }>;
}

/** 适配器运行选项 */
export interface AdapterOptions {
  /** 平台创作中心地址（可被 demo 模式替换成本地模拟页） */
  composeUrl: string;
  /** 是否为本地模拟后台（演示模式不套用真实平台选择器） */
  demo?: boolean;
  /** 是否在发布前暂停等待人工确认（安全阀门） */
  pauseBeforeSubmit: boolean;
  /** 暂停毫秒数，默认 8000 */
  pauseMs?: number;
  /** 选择器覆盖：平台改版后在这里改，不用动逻辑代码 */
  selectors?: Record<string, string>;
  /** 镜像预览同款字段映射表（B站 两步式投稿页按它填表） */
  mapping?: FieldMapping;
}

/** 引擎运行配置 */
export interface EngineConfig {
  /** 本地模拟后台地址；设置后所有平台走 demo，不碰真实平台 */
  mockBaseUrl?: string;
  /** 每个平台发布前的随机间隔范围（毫秒），用于降低被判自动化的风险 */
  jitterMs?: [number, number];
  /** 单个平台失败重试次数 */
  retries?: number;
  /** 发布前是否需要人工点确认 */
  pauseBeforeSubmit?: boolean;
  /** 提交前暂停毫秒数，留时间肉眼确认（默认 8000） */
  pauseMs?: number;
  /** 按平台覆盖选择器：页面校准后填这里，不用改代码 */
  selectors?: Partial<Record<Platform, Record<string, string>>>;
  /** 无头模式；真实发布时建议 false（你能看到浏览器在操作） */
  headless?: boolean;
}

/** 页面校准结果：只读页面元素，不提交任何内容 */
export interface CalibrationResult {
  platform: Platform;
  url: string;
  loggedIn: boolean;
  title: string;
  screenshot?: string;
  inputs: Array<{ tag: string; type?: string; placeholder?: string; id?: string; className?: string; outer: string }>;
  buttons: Array<{ tag: string; text: string; className?: string }>;
  hints: Array<{ tag: string; text: string; className?: string }>;
  error?: string;
}
