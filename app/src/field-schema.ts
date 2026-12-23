/**
 * 四平台「发布视频」字段映射表（唯一数据源）
 * ---------------------------------------------------------------
 * 用法：左边母版只填一次 → 这里定义每个平台有哪些字段、上限、来源和后台定位规则
 *       → 右边预览按这张表渲染出"这一家实际会发出去什么" → 发布时按同一张表填真实后台。
 * 不存在第二套翻译，改一处，预览和真发同时生效。
 *
 * 数据来源：
 *   - B站：2026-12-21 用户提供的四张真实后台截图（页面实测）
 *   - 其余三家：docs/PLATFORM_RULES.md 已确认的官方规则，后台定位规则待扫码后校准
 *
 * 选择器 = 告诉程序"页面里哪个框是标题/简介/封面"的定位描述。
 * 平台页面常改版，所以每个字段允许多个候选，依次尝试。
 */
import type { Draft, PlatformKey } from './types'

export type FieldKind =
  | 'text' | 'textarea' | 'tags' | 'select' | 'switch'
  | 'cover' | 'file' | 'note' | 'action'
export type FieldSource =
  | 'adapted.title' | 'adapted.body' | 'adapted.topics'
  | 'media' | 'cover' | 'draft.location' | 'draft.aiAssisted' | 'manual'
export type SectionKey = 'upload' | 'basic' | 'extra' | 'publish' | 'submit'

export interface FieldDef {
  id: string
  /** 后台页面上的字段名 */
  label: string
  section: SectionKey
  kind: FieldKind
  /** 后台标了红色星号，不填不让发 */
  required?: boolean
  source: FieldSource
  /** 字数/个数上限 */
  max?: number
  /** 上限的单位说明 */
  unit?: string
  /** 页面上的提示文字或需要人工确认的规则 */
  hint?: string
  /** 下拉可选值 */
  options?: string[]
  /** 真实后台定位规则，按优先级排列 */
  selectors?: string[]
  /** 程序不猜默认值；但如果用户在预览里亲自选了，仍会被填进后台 */
  manual?: boolean
  /** 文件类字段：cover = 封面，video = 视频/图片素材 */
  upload?: 'cover' | 'video'
}

export interface SectionDef {
  key: SectionKey
  title: string
  description?: string
}

export interface PlatformSchema {
  key: PlatformKey
  name: string
  color: string
  soft: string
  /** 该平台推荐封面比例 */
  coverRatio: string
  /** 视频要求的一句话说明 */
  mediaRule: string
  /** 字段定义是否来自真实后台实测（false = 来自官方规则，后台定位待校准） */
  calibrated: boolean
  sections: SectionDef[]
  fields: FieldDef[]
}

const SECTIONS_BILI: SectionDef[] = [
  { key: 'upload', title: '发布视频', description: '先传视频，页面显示「上传完成」后才会出现下面填稿件信息的表单；可添加分P、更换视频。' },
  { key: 'basic', title: '基本设置', description: '带红色星号的是必填项。封面制作弹窗里要同时确认 4:3（首页推荐）和 16:9（个人空间）两种比例。' },
  { key: 'extra', title: '更多设置', description: '可选设置，多数需要按稿件情况人工判断。' },
  { key: 'submit', title: '提交', description: '存草稿 / 立即投稿' },
]

/** 抖音「发布视频」真实页面的板块划分（2026-12-21 截图实测） */
const SECTIONS_DOUYIN: SectionDef[] = [
  { key: 'upload', title: '上传视频', description: '顶部三个提示：视频大小和格式（1 小时内 / 16G 内）、视频画质（支持 4K）、视频画幅；点「上传视频」或把文件拖进来。' },
  { key: 'basic', title: '基础信息', description: '作品描述（标题 0/30 + 简介 0/1000，内含 #添加话题 @好友）、官方活动、设置封面（竖 3:4 + 横 4:3 两张）、添加合集、自主声明。' },
  { key: 'extra', title: '扩展信息', description: '视频章节、添加标签（位置 + 热点词）、关联热点。' },
  { key: 'publish', title: '发布设置', description: '谁可以看、保存权限、发布时间，都是单选，页面默认已选好。' },
  { key: 'submit', title: '提交', description: '底部「发布 / 暂存离开」两个按钮；预览里不真提交，用下方「一键发布」。' },
]

/** 小红书「发布笔记 > 上传视频」真实页面的板块划分（2026-12-21 截图实测） */
const SECTIONS_XHS: SectionDef[] = [
  { key: 'upload', title: '上传视频', description: '顶部四个标签页「上传视频 / 上传图文 / 写长文 / 发播客」，当前是上传视频；拖拽或点「上传视频」，支持 4 小时以内、最大 20GB，推荐 mp4/mov。' },
  { key: 'basic', title: '笔记内容', description: '标题、正文、话题已从左边母版映射过来；封面可「设置封面」选本机图或用「智能推荐封面」一键生成，还有 PK封面。' },
  { key: 'extra', title: '内容设置与组件', description: '添加章节、加入合集、原创声明、内容类型声明，以及添加地点/群聊/投票等组件、关联活动、店内商品，按稿件情况选。' },
  { key: 'publish', title: '更多设置', description: '公开可见（默认）、定时发布开关，按稿件情况选。' },
  { key: 'submit', title: '提交', description: '底部「暂存离开 / 发布笔记」两个按钮；预览里不真提交，用下方「一键发布」。' },
]

/** 视频号「发表动态」真实页面的板块划分（2026-12-21 截图实测） */
const SECTIONS_CHANNELS: SectionDef[] = [
  { key: 'upload', title: '上传视频与封面', description: '左侧虚线框上传视频（8 小时内 / 20GB 内 / 建议 1080p）；右侧封面预览是 3:4，点「编辑」可裁剪。' },
  { key: 'basic', title: '内容信息', description: '视频描述、短标题、话题已从左边母版映射过来；视频描述框里可点 #话题、@视频号。' },
  { key: 'extra', title: '更多设置', description: '位置、合集、链接、活动、定时发表、视频标注，按稿件情况选，留空的项程序不会替你猜。' },
  { key: 'submit', title: '提交', description: '真实页面底部是「保存草稿 / 手机预览 / 发表」三个按钮；预览里不真提交，用下方「一键发布」。' },
]

/** B站真实后台的全部字段（顺序即页面从上到下的顺序） */
export const BILIBILI_FIELDS: FieldDef[] = [
  // ===== 发布视频 =====
  {
    id: 'video', label: '视频文件', section: 'upload', kind: 'file', required: true,
    source: 'media', upload: 'video',
    hint: '网页端 16G 以内、10 小时以内（粉丝≥1000 解锁 64G）；推荐 MP4/MOV/MKV、H.264/H.265 编码、aac 音频',
    // 实测：投稿第一页有 3 个 file 框，B站上传组件只认 name="buploader" 那个
    selectors: ['input[type="file"][name="buploader"][accept*=".mp4"]', 'input[type="file"][name="buploader"]'],
  },
  { id: 'addVideo', label: '添加视频', section: 'upload', kind: 'note', source: 'manual', manual: true, hint: '可继续添加下一个视频' },
  { id: 'addPart', label: '添加分P', section: 'upload', kind: 'note', source: 'manual', manual: true, hint: '多 P 稿件用' },
  { id: 'replaceVideo', label: '更换视频', section: 'upload', kind: 'note', source: 'manual', manual: true, hint: '上传完成条目右侧的「更换视频」' },

  // ===== 基本设置 =====
  {
    id: 'cover', label: '封面', section: 'basic', kind: 'cover', required: true,
    source: 'cover', upload: 'cover',
    hint: '系统推荐封面 / AI 生成；4:3 首页推荐、16:9 个人空间两个比例都会展示，可勾「双比例同步改动」',
    selectors: [
      'input[type="file"][accept*="image"]',
      'input[type="file"][accept*=".jpg"]',
      'input[type="file"][accept*=".png"]',
    ],
  },
  {
    id: 'title', label: '标题', section: 'basic', kind: 'text', required: true,
    source: 'adapted.title', max: 80, unit: '字',
    hint: '后台计数形如 25/80',
    selectors: ['input[placeholder*="标题"]', 'input[class*="title"]', '.video-title input'],
  },
  {
    id: 'declaration', label: '创作声明', section: 'basic', kind: 'select', required: true,
    source: 'manual', manual: true,
    options: ['自制', '转载', '二创', 'AI 辅助创作'],
    hint: '后台占位文字「请选择符合您视频内容的创作声明」，选定后发布时会自动帮你选',
    selectors: ['input[placeholder*="创作声明"]', '.declaration-select', '[class*="declaration"] input'],
  },
  {
    id: 'category', label: '分区', section: 'basic', kind: 'select', required: true,
    source: 'manual', manual: true,
    options: ['vlog', '生活', '美食', '数码', '知识', '影视', '游戏', '音乐', '动画', '运动', '汽车', '时尚', '娱乐', '资讯'],
    hint: '投递后不能改，选错只能删了重投；选定后发布时自动选，没选就留给你在浏览器里补',
    selectors: ['[class*="select-item-cont-inserted"]', '[class*="category"] input', 'input[placeholder*="分区"]'],
  },
  {
    id: 'tags', label: '标签', section: 'basic', kind: 'tags', required: true,
    source: 'adapted.topics', max: 10, unit: '个',
    hint: '按回车键 Enter 创建标签；后台显示「还可以添加 N 个标签」',
    selectors: ['input[placeholder*="标签"]', 'input[class*="tag"]', 'input[placeholder*="话题"]'],
  },
  {
    id: 'activity', label: '参与话题', section: 'basic', kind: 'note',
    source: 'manual', manual: true,
    options: ['生活不小野心不大', '寻找100个宝藏vlogger', '舌尖真探事务所', '料理研究所', '了不起的旅行家', 'Vlog生活B面'],
    hint: '最多 1 个且投递后不可改；没把握就不加',
  },
  {
    id: 'description', label: '简介', section: 'basic', kind: 'textarea',
    source: 'adapted.body', max: 2000, unit: '字',
    hint: '占位文字「填写更全面的相关信息，让更多的人能找到你的视频吧」，后台计数 0/2000',
    selectors: ['textarea[placeholder*="简介"]', '[contenteditable="true"]', 'textarea'],
  },

  // ===== 更多设置 =====
  { id: 'scheduled', label: '定时发布', section: 'extra', kind: 'switch', source: 'manual', manual: true,
    hint: '最早≥5分钟 / 最晚≤15天；花火、预约、互动视频稿件不可修改或取消' },
  { id: 'collection', label: '加入合集', section: 'extra', kind: 'note', source: 'manual', manual: true,
    hint: '合集功能用于收集整理系列性稿件；开通需权益中心等级达 Lv2' },
  { id: 'commercial', label: '商业推广', section: 'extra', kind: 'switch', source: 'manual', manual: true,
    hint: '勾选「增加商业推广信息」' },
  { id: 'more', label: '更多设置', section: 'extra', kind: 'note', source: 'manual', manual: true,
    hint: '含声明与其他高级选项，按稿件情况人工确认' },

  // ===== 提交 =====
  { id: 'saveDraft', label: '存草稿', section: 'submit', kind: 'action', source: 'manual', manual: true },
  { id: 'submit', label: '立即投稿', section: 'submit', kind: 'action', source: 'manual', manual: true,
    hint: '页面引导气泡：「信息填写后，就可投稿！不需等待上传完成哦~」' },
]

/**
 * 小红书「发布笔记 > 上传视频」：字段顺序、名称、占位文字按 2026-12-21 用户提供的四张真实截图。
 * 注意：话题是正文框里的 #话题 按钮（点联想气泡才生效），没有独立话题输入框，
 * 所以话题字段设为 note 并在发布时并入正文值（和抖音/视频号一致）。
 */
const XHS_FIELDS: FieldDef[] = [
  // ===== 上传视频 =====
  { id: 'video', label: '视频文件', section: 'upload', kind: 'file', required: true, source: 'media', upload: 'video',
    hint: '拖拽视频到此或点「上传视频」；支持时长 4 小时以内、最大 20GB；推荐 mp4/mov；超过 1080P 用网页端上传画质更清晰',
    selectors: ['input[type="file"][accept*="video"]', 'input[type="file"]'] },

  // ===== 笔记内容 =====
  {
    id: 'cover', label: '设置封面', section: 'basic', kind: 'cover', required: true,
    source: 'cover', upload: 'cover',
    hint: '默认提取视频第一帧作为封面；点「设置封面」选本机图片，或点「智能推荐封面」一键生成三套方案；还有 PK封面开关。左边母版封面默认填这里，可单独换',
    selectors: ['input[type="file"][accept*="image"]', 'input[type="file"]'],
  },
  { id: 'title', label: '标题', section: 'basic', kind: 'text', required: true, source: 'adapted.title', max: 20, unit: '字',
    hint: '占位文字「填写标题会有更多赞哦」，右侧有「智能标题」下拉；20 字硬上限，核心词请前置',
    selectors: ['input[placeholder*="填写标题会有更多赞哦"]', 'input[placeholder*="标题"]', '[contenteditable="true"][data-placeholder*="标题"]'] },
  { id: 'description', label: '正文', section: 'basic', kind: 'textarea', required: true, source: 'adapted.body', max: 1000, unit: '字',
    hint: '占位文字「输入正文描述，真诚有价值的分享予人温暖」，计数 0/1000；话题在正文框里点 #话题 添加',
    selectors: ['[contenteditable="true"]', 'textarea'] },
  { id: 'tags', label: '话题', section: 'basic', kind: 'note', source: 'adapted.topics',
    hint: '正文框下方有 #话题 / @用户 / @表情 按钮和推荐话题（#生活美学 等）；话题会并入正文，计数含在 1000 字内',
    selectors: ['button:has-text("话题")', 'text=话题'] },

  // ===== 内容设置与组件 =====
  { id: 'chapter', label: '添加章节', section: 'extra', kind: 'note', source: 'manual', manual: true,
    hint: '清晰的视频结构提升观看体验，有助于完播率；可点「智能生成章节」' },
  { id: 'collection', label: '加入合集', section: 'extra', kind: 'select', source: 'manual', manual: true,
    hint: '汇集系列视频，有利于连续性观看；可点「创建合集」',
    selectors: ['[class*="collection"]', 'text=加入合集'] },
  { id: 'original', label: '原创声明', section: 'extra', kind: 'switch', source: 'draft.aiAssisted',
    hint: '开关，页面默认关；母版勾了「用了 AI 辅助创作」时会打开，按稿件实际情况确认' },
  { id: 'contentDecl', label: '添加内容类型声明', section: 'extra', kind: 'select', source: 'manual', manual: true,
    hint: '下拉「添加内容类型声明」，按稿件情况选',
    selectors: ['[class*="declaration"]', 'text=内容类型声明'] },
  { id: 'location', label: '添加地点', section: 'extra', kind: 'text', source: 'draft.location',
    hint: '「添加组件」里的「添加地点」；来自母版地理位置，可留空',
    selectors: ['input[placeholder*="地点"]', '[class*="location"] input'] },
  { id: 'group', label: '选择群聊', section: 'extra', kind: 'select', source: 'manual', manual: true,
    hint: '「添加组件」里的「选择群聊」，按稿件情况选' },
  { id: 'quoteNote', label: '引用笔记', section: 'extra', kind: 'note', source: 'manual', manual: true,
    hint: '「添加组件」里的「引用笔记」，按稿件情况选' },
  { id: 'vote', label: '添加投票', section: 'extra', kind: 'note', source: 'manual', manual: true,
    hint: '「添加组件」里的「添加投票」，按稿件情况选' },
  { id: 'livePreview', label: '关联直播预告', section: 'extra', kind: 'note', source: 'manual', manual: true,
    hint: '「添加组件」里的「关联直播预告」，按稿件情况选' },
  { id: 'markFriend', label: '标记地点或朋友', section: 'extra', kind: 'note', source: 'manual', manual: true,
    hint: '「添加组件」里的「标记地点或朋友」，按稿件情况选' },
  { id: 'route', label: '添加路线', section: 'extra', kind: 'note', source: 'manual', manual: true,
    hint: '「添加组件」里的「添加路线」，按稿件情况选' },
  { id: 'activity', label: '关联活动', section: 'extra', kind: 'note', source: 'manual', manual: true,
    options: ['RED精选作者评选', '此刻存档计划'],
    hint: '页面展示了 RED精选作者评选、此刻存档计划，点「关联」参加；按稿件情况选' },
  { id: 'shopProduct', label: '店内商品', section: 'extra', kind: 'note', source: 'manual', manual: true,
    hint: '「选择我店铺内的商品」，点「添加商品」关联；有店铺且要带货才用' },

  // ===== 更多设置 =====
  { id: 'visibility', label: '公开可见', section: 'publish', kind: 'select', source: 'manual', manual: true,
    options: ['公开可见', '仅自己可见'],
    hint: '下拉，页面默认「公开可见」',
    selectors: ['[class*="permission"] input', 'text=公开可见'] },
  { id: 'scheduled', label: '定时发布', section: 'publish', kind: 'switch', source: 'manual', manual: true,
    hint: '开关，页面默认关（立即发布）' },

  // ===== 提交 =====
  { id: 'saveDraft', label: '暂存离开', section: 'submit', kind: 'action', source: 'manual', manual: true },
  { id: 'submit', label: '发布笔记', section: 'submit', kind: 'action', source: 'manual', manual: true },
]

/**
 * 抖音：字段顺序、名称、占位文字按 2026-12-21 用户提供的「发布视频」真实截图。
 * 注意：作品描述是一个大框，上半是作品标题（0/30）、下半是作品简介（0/1000），
 * 框内还有 #添加话题、@好友 按钮；话题必须点联想气泡才算带上。
 */
const DY_FIELDS: FieldDef[] = [
  // ===== 上传视频 =====
  { id: 'video', label: '上传视频', section: 'upload', kind: 'file', required: true, source: 'media', upload: 'video',
    hint: '顶部提示：支持投稿 1 小时以内、16G 以内的视频，鼓励原生中长视频；支持 4K；画幅建议 16:9 / 9:16 / 3:4 / 4:3 / 9:19.5。点「上传视频」或把文件拖进来',
    selectors: ['input[type="file"][accept*="video"]', 'input[type="file"]'] },

  // ===== 基础信息 =====
  { id: 'title', label: '作品标题', section: 'basic', kind: 'text', required: true, source: 'adapted.title', max: 30, unit: '字',
    hint: '作品描述框上半部分，占位文字「填写作品标题，为作品获得更多流量」，计数 0/30',
    selectors: ['input[placeholder*="填写作品标题"]', 'input[placeholder*="作品标题"]', '.title-input input'] },
  { id: 'description', label: '作品简介', section: 'basic', kind: 'textarea', required: true, source: 'adapted.body', max: 1000, unit: '字',
    hint: '作品描述框下半部分，占位文字「添加作品简介」，计数 0/1000',
    selectors: ['[contenteditable="true"]', 'textarea[placeholder*="简介"]', 'textarea'] },
  { id: 'tags', label: '话题', section: 'basic', kind: 'note', source: 'adapted.topics',
    hint: '在作品描述框里点 #添加话题 按钮，从联想气泡点选才算带上；话题会并入简介',
    selectors: ['button:has-text("添加话题")', 'text=添加话题'] },
  { id: 'officialActivity', label: '官方活动', section: 'basic', kind: 'select', source: 'manual', manual: true,
    hint: '可点选官方活动获取流量，如「2026我的旅途之星」等；按稿件情况选，没选就留空',
    selectors: ['[class*="activity"]', 'text=官方活动'] },
  { id: 'cover', label: '设置封面', section: 'basic', kind: 'cover', required: true, source: 'cover', upload: 'cover',
    hint: '真实页面有两张：竖封面 3:4、横封面 4:3，都要点「选择封面」；还有 AI 智能推荐封面。左边母版封面默认填两张，可在这里分别换',
    selectors: ['input[type="file"][accept*="image"]', 'input[type="file"]'] },
  { id: 'collection', label: '添加合集', section: 'basic', kind: 'select', source: 'manual', manual: true,
    hint: '下拉「请选择合集」，按稿件情况选',
    selectors: ['[class*="collection"]', 'input[placeholder*="合集"]'] },
  { id: 'declaration', label: '自主声明', section: 'basic', kind: 'select', source: 'manual', manual: true,
    hint: '下拉「请选择自主声明」，按稿件情况选',
    selectors: ['[class*="declaration"]', 'text=自主声明'] },

  // ===== 扩展信息 =====
  { id: 'chapter', label: '视频章节', section: 'extra', kind: 'note', source: 'manual', manual: true,
    hint: '为进度条增加章节信息，让视频结构更清晰；已添加的章节会显示在这里' },
  { id: 'location', label: '添加标签', section: 'extra', kind: 'text', source: 'draft.location',
    hint: '下拉选「位置」再输入地理位置；来自母版，可留空',
    selectors: ['input[placeholder*="地理位置"]', 'input[placeholder*="位置"]'] },
  { id: 'hotspot', label: '关联热点', section: 'extra', kind: 'select', source: 'manual', manual: true,
    hint: '占位文字「点击输入热点词」，按稿件情况选',
    selectors: ['input[placeholder*="热点"]', '[class*="hotspot"]'] },

  // ===== 发布设置 =====
  { id: 'visibility', label: '谁可以看', section: 'publish', kind: 'select', source: 'manual', manual: true,
    options: ['公开', '好友可见', '仅自己可见'],
    hint: '单选，页面默认「公开」',
    selectors: ['[class*="permission"] input', 'text=谁可以看'] },
  { id: 'savePermission', label: '保存权限', section: 'publish', kind: 'select', source: 'manual', manual: true,
    options: ['允许', '不允许'],
    hint: '单选，页面默认「允许」',
    selectors: ['[class*="save"] input', 'text=保存权限'] },
  { id: 'scheduled', label: '发布时间', section: 'publish', kind: 'select', source: 'manual', manual: true,
    options: ['立即发布', '定时发布'],
    hint: '单选，页面默认「立即发布」',
    selectors: ['[class*="schedule"] input', 'text=发布时间'] },

  // ===== 提交 =====
  { id: 'saveDraft', label: '暂存离开', section: 'submit', kind: 'action', source: 'manual', manual: true },
  { id: 'submit', label: '发布', section: 'submit', kind: 'action', source: 'manual', manual: true },
]

/**
 * 视频号：channels 是界面键，引擎里对应 wechat。
 * 字段顺序、名称、占位文字全部按 2026-12-21 用户提供的「视频管理 / 发表动态」真实截图。
 * 注意：视频号没有独立"标题"框——主内容在「视频描述」，标题是选填的「短标题」。
 */
const CHANNELS_FIELDS: FieldDef[] = [
  // ===== 上传（页面左侧虚线框）=====
  { id: 'video', label: '视频文件', section: 'upload', kind: 'file', required: true, source: 'media', upload: 'video',
    hint: '支持上传 8 小时以内、不超过 20GB 的视频，建议分辨率为 1080p 及以上',
    selectors: ['input[type="file"][accept*="video"]', 'input[type="file"]'] },
  // ===== 封面预览（页面右侧顶部，"编辑"按钮 + 3:4 说明）=====
  { id: 'cover', label: '封面预览', section: 'upload', kind: 'cover', required: true, source: 'cover', upload: 'cover',
    hint: '个人主页和分享卡片 3:4；点「编辑」可裁剪，点击方框选本机图片',
    selectors: ['input[type="file"][accept*="image"]', 'input[type="file"]'] },

  // ===== 内容信息 =====
  { id: 'description', label: '视频描述', section: 'basic', kind: 'textarea', required: true, source: 'adapted.body', max: 1000, unit: '字',
    hint: '占位文字「添加描述」；描述框里可带 #话题、@视频号，超过 3 行会被折叠所以重点前置',
    selectors: ['[contenteditable="true"]', 'textarea[placeholder*="描述"]', 'textarea'] },
  { id: 'shortTitle', label: '短标题', section: 'basic', kind: 'text', source: 'adapted.title', max: 20, unit: '字',
    hint: '占位文字「填写短标题有机会获得更多流量」；选填，来自母版标题',
    selectors: ['input[placeholder*="短标题"]', 'input[placeholder*="流量"]'] },
  { id: 'topics', label: '话题', section: 'basic', kind: 'note', source: 'adapted.topics',
    hint: '视频号没有独立话题框：在「视频描述」里点 #话题 按钮添加，话题格式 #xx#；下面的话题会自动并入描述',
    selectors: ['#话题', 'button:has-text("话题")'] },

  // ===== 更多设置 =====
  { id: 'location', label: '位置', section: 'extra', kind: 'text', source: 'draft.location',
    hint: '下拉选择，页面默认显示「中山市」；来自母版地理位置，可留空',
    selectors: ['input[placeholder*="位置"]', '[class*="location"]'] },
  { id: 'collection', label: '添加到合集', section: 'extra', kind: 'select', source: 'manual', manual: true,
    hint: '下拉「选择合集」，按稿件情况选；没选就留空',
    selectors: ['[class*="collection"]', 'input[placeholder*="合集"]'] },
  { id: 'link', label: '链接', section: 'extra', kind: 'select', source: 'manual', manual: true,
    hint: '下拉「选择链接」，按稿件情况选；没选就留空',
    selectors: ['[class*="link"]', 'input[placeholder*="链接"]'] },
  { id: 'activity', label: '活动', section: 'extra', kind: 'select', source: 'manual', manual: true,
    hint: '下拉，页面默认「不参与活动」',
    selectors: ['[class*="activity"]', 'input[placeholder*="活动"]'] },
  { id: 'scheduled', label: '定时发表', section: 'extra', kind: 'select', source: 'manual', manual: true,
    options: ['不定时', '定时'],
    hint: '单选「不定时 / 定时」，默认不定时',
    selectors: ['[class*="schedule"]', 'input[type="radio"]'] },
  { id: 'videoMark', label: '视频标注', section: 'extra', kind: 'select', source: 'manual', manual: true,
    hint: '下拉「选择视频标注」，按稿件情况选；没选就留空',
    selectors: ['[class*="mark"]', 'input[placeholder*="标注"]'] },

  // ===== 提交（底部三个按钮）=====
  { id: 'saveDraft', label: '保存草稿', section: 'submit', kind: 'action', source: 'manual', manual: true },
  { id: 'preview', label: '手机预览', section: 'submit', kind: 'action', source: 'manual', manual: true },
  { id: 'submit', label: '发表', section: 'submit', kind: 'action', source: 'manual', manual: true },
]

export const PLATFORM_SCHEMAS: Record<PlatformKey, PlatformSchema> = {
  xiaohongshu: {
    key: 'xiaohongshu', name: '小红书', color: '#ff2e4d', soft: '#fff0f2',
    coverRatio: '3:4 竖版（1080×1440）', mediaRule: '4 小时内 · ≤20GB · MP4/MOV',
    calibrated: true, sections: SECTIONS_XHS, fields: XHS_FIELDS,
  },
  douyin: {
    key: 'douyin', name: '抖音', color: '#161823', soft: '#f0f0f2',
    coverRatio: '竖 3:4 + 横 4:3 两张', mediaRule: '1 小时内 · ≤16G · 支持 4K',
    calibrated: true, sections: SECTIONS_DOUYIN, fields: DY_FIELDS,
  },
  bilibili: {
    key: 'bilibili', name: 'B站', color: '#00a1d6', soft: '#eaf7fd',
    coverRatio: '4:3 + 16:9 双比例', mediaRule: '16G / 10 小时内 · MP4/MOV/MKV',
    calibrated: true, sections: SECTIONS_BILI, fields: BILIBILI_FIELDS,
  },
  channels: {
    key: 'channels', name: '视频号', color: '#07c160', soft: '#eafaf0',
    coverRatio: '3:4（个人主页和分享卡片）', mediaRule: '8 小时内 · ≤20GB · 建议 1080p',
    calibrated: true, sections: SECTIONS_CHANNELS, fields: CHANNELS_FIELDS,
  },
}

/** 兼容旧引用的两个别名 */
export const BILIBILI_SECTIONS = SECTIONS_BILI

/** 封面制作弹窗的板块说明（B站预览里作为提示展示） */
export const COVER_PANEL = {
  title: '封面制作',
  tabs: ['智能（AI 智能生成封面）', '模版', '文字', '贴纸', '滤镜'],
  ratios: ['首页推荐封面（4:3）', '个人空间封面（16:9）'],
  note: '两个比例的封面都会被展示给观众，请确认 4:3、16:9 比例下的封面效果；可开「双比例同步改动」',
  features: ['配置封面遇到问题？', '上传封面（拖拽图片或点击上传）', '4:3 封面预览（首页推荐 / 个人空间）'],
}

/** 输入上下文：母版 + 该平台适配结果 + 已选素材/封面 + 用户在预览里改过的值 */
export interface FieldContext {
  /** 当前平台；不传时按 B站 处理（兼容旧测试） */
  platform?: PlatformKey
  draft: Draft
  adapted: { title: string; body: string; topics: string[] }
  /** 视频/图片素材的绝对路径 */
  media: string[]
  /** 各平台单独选的封面绝对路径（优先于母版封面） */
  covers?: Record<string, string>
  /** 左边母版选的封面：一次选好，自动映射到四个平台 */
  masterCover?: string
  /** 当前平台里用户手改过的字段值（覆盖母版映射） */
  overrides: Record<string, string>
}

/** 取某平台最终会用的封面：平台单独选过就用它，否则用母版封面 */
export function coverPathOf(ctx: FieldContext): string {
  const key = ctx.platform || 'bilibili'
  return ctx.covers?.[key] || ctx.covers?.[key==='bilibili'?'auto4:3':'auto3:4'] || ctx.masterCover || ''
}

/** 封面是从母版映射来的，还是这个平台另选的 */
export function coverSourceOf(ctx: FieldContext): 'master' | 'platform' | 'none' {
  const key = ctx.platform || 'bilibili'
  if (ctx.covers?.[key]) return 'platform'
  if (ctx.masterCover) return 'master'
  return 'none'
}

/** 取一个字段当前该显示 / 该填进后台的值（覆盖值优先） */
export function resolveFieldValue(field: FieldDef, ctx: FieldContext): string {
  if (ctx.overrides[field.id] !== undefined) return ctx.overrides[field.id]
  switch (field.source) {
    case 'adapted.title': return ctx.adapted.title
    case 'adapted.body': {
      if(ctx.platform!=='channels'&&ctx.platform!=='douyin')return ctx.adapted.body
      const topics=ctx.adapted.topics.map(t=>'#'+t.replace(/^#|#$/g,'')).filter(t=>!ctx.adapted.body.includes(t))
      return [ctx.adapted.body,topics.join(' ')].filter(Boolean).join('\n\n')
    }
    case 'adapted.topics': return ctx.adapted.topics.join('，')
    case 'media': {
      const p = ctx.media[0]
      return p ? p.split('/').pop() || p : ''
    }
    case 'cover': {
      const p = coverPathOf(ctx)
      return p ? p.split('/').pop() || p : ''
    }
    case 'draft.location': return ctx.draft.location
    case 'draft.aiAssisted': return ctx.draft.aiAssisted ? '开' : ''
    default: return ''
  }
}

/** 文件类字段的真实绝对路径（发布时用，预览只用文件名显示） */
export function resolveFieldPath(field: FieldDef, ctx: FieldContext): string {
  if (field.upload === 'cover') return coverPathOf(ctx)
  if (field.upload === 'video') return ctx.media[0] || ''
  return ''
}

/** 字段值是否为空（用于必填项状态） */
export function fieldFilled(field: FieldDef, ctx: FieldContext): boolean {
  if (field.kind === 'cover' || field.kind === 'file') return !!resolveFieldPath(field, ctx)
  return resolveFieldValue(field, ctx).trim().length > 0
}

/** 一行字段的计数展示，如 "25/80" */
export function fieldCounter(field: FieldDef, ctx: FieldContext): string | null {
  if (!field.max) return null
  const v = resolveFieldValue(field, ctx)
  const n = field.kind === 'tags'
    ? v.split(/[,，\n]/).map(s => s.trim()).filter(Boolean).length
    : Array.from(v).length
  return `${n}/${field.max}`
}

/** 发布时送给引擎的映射条目：字段 id → 值 + 定位规则 + 类型 */
export interface MappingEntry {
  value: string
  kind: FieldKind
  selectors?: string[]
  required?: boolean
  /** 程序不猜默认值 */
  manual?: boolean
  /** 用户在预览里亲自填过，可以自动填进后台 */
  userSet?: boolean
}
export type MappingPayload = Record<string, MappingEntry>

/** 把同一张表打包成发布请求的一部分，引擎照着填真实后台 */
export function buildMappingPayload(ctx: FieldContext, platform: PlatformKey = ctx.platform || 'bilibili'): MappingPayload {
  const out: MappingPayload = {}
  for (const f of PLATFORM_SCHEMAS[platform].fields) {
    if (f.kind === 'note' || f.kind === 'action') continue
    const isFile = f.kind === 'cover' || f.kind === 'file'
    const value = isFile ? resolveFieldPath(f, ctx) : resolveFieldValue(f, ctx)
    out[f.id] = {
      value,
      kind: f.kind,
      selectors: f.selectors,
      required: f.required,
      manual: f.manual,
      userSet: ctx.overrides[f.id] !== undefined,
    }
  }
  const extra=ctx.covers?.[platform+'Wide']||(platform==='douyin'?ctx.covers?.['auto4:3']:platform==='bilibili'?ctx.covers?.['auto16:9']:'')
  if(extra) out.coverWide={value:extra,kind:'cover',userSet:true,selectors:['input[type="file"][accept*="image"]']}
  return out
}
