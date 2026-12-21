/**
 * 素材上传大小上限（唯一数据源）
 * ---------------------------------------------------------------
 * 之前所有平台统一卡 2GB，把 B站「16GB 以内」的正常视频误拦了。
 * 现在按平台各按各的规则来，规则来源见 docs/PLATFORM_RULES.md；
 * B站以 2026-12-21 用户提供的创作中心投稿页截图为准（一手）。
 *
 * 平台规则会变、且常按账号等级放开，所以：
 *   1. 上限可用环境变量 MEDIA_MAX_GB_<平台大写> 覆盖（例：B站粉丝≥1000 解锁 64G
 *      时，启动引擎前执行 export MEDIA_MAX_GB_BILIBILI=64）；
 *   2. 上限只用来「提前拦住明显不合适的文件」，最终仍以平台发布页实际显示为准。
 */
const GB = 1024 ** 3;

/** 界面用的平台键和引擎里的键略有不同：视频号界面叫 channels，引擎叫 wechat */
export type LimitPlatform = 'xiaohongshu' | 'douyin' | 'bilibili' | 'wechat' | 'channels' | 'default';

export const VIDEO_EXT = new Set([
  '.mp4', '.mov', '.m4v', '.avi', '.mkv', '.webm', '.flv',
]);
export const IMAGE_EXT = new Set([
  '.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.heic',
]);
export const ALLOWED_EXT = new Set([...VIDEO_EXT, ...IMAGE_EXT]);

export interface MediaLimit {
  /** 字节数 */
  bytes: number;
  /** 给人看的简短上限 */
  label: string;
  /** 平台名，用于错误提示 */
  platformName: string;
  /** 规则说明，超限时一起告诉用户 */
  note: string;
}

/** 各平台网页端投稿页的素材上限；没有明确官方数字的不乱卡 */
export const MEDIA_LIMITS: Record<LimitPlatform, MediaLimit> = {
  bilibili: {
    bytes: 16 * GB, label: '16GB', platformName: 'B站',
    note: 'B站网页端 16GB 以内、时长 10 小时以内；粉丝数≥1000 可自动解锁 64G 超大文件，解锁后可用 MEDIA_MAX_GB_BILIBILI=64 放开本机限制',
  },
  douyin: {
    bytes: 16 * GB, label: '16GB', platformName: '抖音',
    note: '抖音创作者中心「发布视频」页实测：1 小时以内、16G 以内，鼓励原生中长视频（2026-12-21 用户截图一手）；取代早前 4GB 的说法',
  },
  xiaohongshu: {
    bytes: 20 * GB, label: '20GB', platformName: '小红书',
    note: '小红书创作服务平台「上传视频」页实测：支持时长 4 小时以内、最大 20GB，推荐 mp4/mov（2026-12-21 用户截图一手）；超过 1080P 用网页端上传画质更清晰',
  },
  wechat: {
    bytes: 20 * GB, label: '20GB', platformName: '视频号',
    note: '视频号电脑端发布页实测：8 小时以内、不超过 20GB、建议 1080p 及以上（2026-12-21 用户截图一手）；取代早前帮助中心 2GB/4GB 的说法',
  },
  channels: {
    bytes: 20 * GB, label: '20GB', platformName: '视频号',
    note: '视频号电脑端发布页实测：8 小时以内、不超过 20GB、建议 1080p 及以上（2026-12-21 用户截图一手）；取代早前帮助中心 2GB/4GB 的说法',
  },
  /** 没带平台参数（例如「一键发布」里的通用素材）：不额外拦，取最宽松档 */
  default: {
    bytes: 64 * GB, label: '64GB', platformName: '本机素材',
    note: '未指定平台，按最宽松档（B站 64G 超大文件）处理；发布时仍由对应平台后台判定',
  },
};

/** 规范化平台参数，未知值退回 default，避免拼错参数就永远上传不了 */
export function normalizePlatform(value: unknown): LimitPlatform {
  const key = String(value || '').toLowerCase();
  return key in MEDIA_LIMITS ? (key as LimitPlatform) : 'default';
}

/** 取本次上传的上限；环境变量优先级最高，方便账号等级提升后不改代码直接放开 */
export function limitFor(value: unknown): MediaLimit {
  const platform = normalizePlatform(value);
  const base = MEDIA_LIMITS[platform];
  const envKey = `MEDIA_MAX_GB_${platform.toUpperCase()}`;
  const override = Number(process.env[envKey]);
  if (Number.isFinite(override) && override > 0) {
    return { ...base, bytes: override * GB, label: `${override}GB` };
  }
  return base;
}

/** 超限时给用户看的完整原因（大白话 + 平台的真实规则） */
export function limitError(limit: MediaLimit): string {
  return `文件超过${limit.platformName}的 ${limit.label} 上限。${limit.note}`;
}
