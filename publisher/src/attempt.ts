/** 单次发布尝试：根据平台选适配器，执行一次填表提交。 */
import type { Page } from 'playwright';
import type { AdapterOptions, Platform, PostContent } from './types.js';
import {
  XiaohongshuAdapter, DouyinAdapter, BilibiliAdapter, WechatAdapter,
} from './adapters/base.js';

const ADAPTERS = {
  xiaohongshu: new XiaohongshuAdapter(),
  douyin: new DouyinAdapter(),
  bilibili: new BilibiliAdapter(),
  wechat: new WechatAdapter(),
};

export async function publishOneAttempt(
  page: Page,
  content: PostContent,
  opts: AdapterOptions & { platform: Platform },
): Promise<{ url?: string }> {
  const adapter = ADAPTERS[opts.platform];
  return adapter.publish(page, content, opts);
}
