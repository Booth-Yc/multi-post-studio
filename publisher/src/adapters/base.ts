/**
 * 适配器基类：把"填表→传素材→提交"的共同流程抽出来。
 * 每个平台继承它，只提供自己的选择器（选择器可外部覆盖，平台改版不用改逻辑）。
 */
import type { Page } from 'playwright';
import type { AdapterOptions, Platform, PlatformAdapter, PostContent } from '../types.js';

/** 平台默认选择器（真实平台创作中心）。平台改版后由外部 selectors 覆盖。 */
export const DEFAULT_SELECTORS: Record<Platform, Record<string, string>> = {
  xiaohongshu: {
    title: 'input[placeholder*="标题"]',
    body: '[contenteditable="true"]',
    tags: 'input[placeholder*="话题"]',
    upload: 'input[type="file"]',
    submit: 'button:has-text("发布")',
  },
  douyin: {
    title: 'input[placeholder*="标题"]',
    body: '[contenteditable="true"]',
    tags: 'input[placeholder*="话题"]',
    upload: 'input[type="file"]',
    submit: 'button:has-text("发布")',
  },
  bilibili: {
    title: 'input[placeholder*="标题"]',
    body: '[contenteditable="true"]',
    tags: 'input[placeholder*="标签"]',
    upload: 'input[type="file"]',
    submit: 'button:has-text("立即投稿")',
  },
  wechat: {
    title: 'input[placeholder*="标题"]',
    body: '[contenteditable="true"]',
    tags: 'input[placeholder*="话题"]',
    upload: 'input[type="file"]',
    submit: 'button:has-text("发表")',
  },
};

/** 真实平台创作中心地址 */
export const COMPOSE_URLS: Record<Platform, string> = {
  xiaohongshu: 'https://creator.xiaohongshu.com/publish/publish',
  douyin: 'https://creator.douyin.com/creator-micro/content/upload',
  bilibili: 'https://member.bilibili.com/platform/upload/video/frame',
  wechat: 'https://channels.weixin.qq.com/platform/post/create',
};

export abstract class BaseAdapter implements PlatformAdapter {
  abstract platform: Platform;

  /** 平台特有的发布细节（某些平台步骤不同），子类可覆盖 */
  protected async beforeSubmit(_page: Page, _content: PostContent, _sel: Record<string, string>) {}

  async publish(page: Page, content: PostContent, opts: AdapterOptions): Promise<{ url?: string }> {
    const sel = { ...DEFAULT_SELECTORS[this.platform], ...(opts.selectors || {}) };

    await page.goto(opts.composeUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(800);

    // 1) 填标题
    if (content.title && await page.locator(sel.title).count()) {
      await page.locator(sel.title).first().fill(content.title);
    }
    // 2) 填正文（contenteditable 用 fill 也可）
    if (content.body && await page.locator(sel.body).count()) {
      await page.locator(sel.body).first().fill(content.body);
    }
    // 3) 填话题/标签（逐个输入并回车，贴近真实操作）
    if (content.tags.length && await page.locator(sel.tags).count()) {
      const tagInput = page.locator(sel.tags).first();
      for (const raw of content.tags) {
        const tag = raw.startsWith('#') ? raw : `#${raw}`;
        await tagInput.fill(tag);
        await tagInput.press('Enter');
        await page.waitForTimeout(150);
      }
    }
    // 4) 传素材（图片或视频）
    if (content.media.length && await page.locator(sel.upload).count()) {
      await page.locator(sel.upload).first().setInputFiles(content.media);
      await page.waitForTimeout(600);
    }

    // 5) 平台特有步骤
    await this.beforeSubmit(page, content, sel);

    // 6) 安全阀门：可暂停等人工确认（默认关，界面可开）
    if (opts.pauseBeforeSubmit) {
      await page.waitForTimeout(3000);
    }

    // 7) 提交
    if (!await page.locator(sel.submit).count()) {
      throw new Error(`找不到发布按钮（选择器：${sel.submit}）。平台可能改版，请在配置里覆盖选择器。`);
    }
    await page.locator(sel.submit).first().click();
    await page.waitForTimeout(1200);

    // 尽量抓一个结果链接；抓不到不算失败（很多平台发布后跳转复杂）
    let url: string | undefined;
    try {
      const href = await page.evaluate(() => {
        const a = document.querySelector<HTMLAnchorElement>('a[href*="/explore/"],a[href*="/video/"],a[href*="/detail/"]');
        return a?.href;
      });
      if (href) url = href;
    } catch { /* 忽略 */ }
    return { url };
  }
}

/** 小红书 */
export class XiaohongshuAdapter extends BaseAdapter {
  platform = 'xiaohongshu' as const;
}

/** 抖音 */
export class DouyinAdapter extends BaseAdapter {
  platform = 'douyin' as const;
}

/** B站 */
export class BilibiliAdapter extends BaseAdapter {
  platform = 'bilibili' as const;
}

/** 视频号 */
export class WechatAdapter extends BaseAdapter {
  platform = 'wechat' as const;
}
