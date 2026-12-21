/**
 * 适配器基类：把"填表→传素材→等待上传→提交→校验结果"的共同流程抽出来。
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
    // B站创作中心投稿页。真实页面由 React 渲染且常改版，
    // 用 /api/calibrate 抓取实际元素后通过 options.selectors 覆盖即可。
    title: 'input[placeholder*="标题"], .video-title input, input[placeholder*="请输入稿件标题"]',
    body: '[contenteditable="true"], textarea[placeholder*="简介"]',
    tags: 'input[placeholder*="标签"], input[placeholder*="添加标签"]',
    upload: 'input[type="file"][accept*="video"], input[type="file"]',
    submit: 'button:has-text("立即投稿"), span:has-text("立即投稿")',
    // B站专属：上传完成标志、投稿成功标志（找不到时按超时报错，不静默当成功）
    uploadDone: 'text=/上传完成|上传成功|100%/',
    success: 'text=/投稿成功|稿件提交成功|审核中/',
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

  /** 提交后平台特有的结果校验，子类可覆盖；返回链接时可覆盖自动抓取结果 */
  protected async afterSubmit(_page: Page, _content: PostContent, _sel: Record<string, string>): Promise<string | void> {}

  async publish(page: Page, content: PostContent, opts: AdapterOptions): Promise<{ url?: string }> {
    // 演示模式只认模拟页选择器，绝不混入真实平台的额外规则（如等上传完成、等成功提示）
    const sel = { ...(opts.demo ? {} : DEFAULT_SELECTORS[this.platform]), ...(opts.selectors || {}) };

    await page.goto(opts.composeUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1000);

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
    // 4) 传素材（图片或视频）。绝对路径由引擎的 /api/media/upload 提供
    if (content.media.length && await page.locator(sel.upload).count()) {
      await page.locator(sel.upload).first().setInputFiles(content.media);
      await page.waitForTimeout(600);
    }

    // 5) 平台特有步骤（例如 B站 等视频上传完成、等按钮可用）
    await this.beforeSubmit(page, content, sel);

    // 6) 安全阀门：提交前留时间人工看一眼有头浏览器（不合适可直接关掉浏览器/终止引擎）
    if (opts.pauseBeforeSubmit) {
      await page.waitForTimeout(opts.pauseMs ?? 8000);
    }

    // 7) 提交
    if (!await page.locator(sel.submit).count()) {
      throw new Error(`找不到发布按钮（选择器：${sel.submit}）。平台可能改版，请先做页面校准。`);
    }
    await page.locator(sel.submit).first().click();
    await page.waitForTimeout(1200);

    // 8) 提交后结果校验（子类可覆盖；默认只检查是否出现明显的报错文案）
    const checkedUrl = await this.afterSubmit(page, content, sel);
    if (checkedUrl) return { url: checkedUrl };

    // 尽量抓一个结果链接；抓不到不算失败（很多平台发布后跳转复杂）
    let url: string | undefined;
    try {
      const href = await page.evaluate(() => {
        const a = document.querySelector<HTMLAnchorElement>('a[href*="/explore/"],a[href*="/video/"],a[href*="/detail/"],a[href*="/platform/upload-manager/"]');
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

/**
 * B站：视频稿件必须等文件上传完成、投稿按钮可用，才能点提交。
 * 提交后还要等成功提示，避免"点了一下按钮就报成功"的假阳性。
 */
export class BilibiliAdapter extends BaseAdapter {
  platform = 'bilibili' as const;

  protected async beforeSubmit(page: Page, content: PostContent, sel: Record<string, string>) {
    // 只在传了素材、且配置了上传完成标志时才等（演示模式的模拟页没有这个键）
    if (content.media.length && sel.uploadDone) {
      try {
        await page.locator(sel.uploadDone).first().waitFor({ state: 'visible', timeout: 180000 });
      } catch {
        throw new Error('B站视频上传超过 3 分钟仍未完成（或页面改版找不到上传完成标志）。为安全起见已中止，未点提交。请先做页面校准。');
      }
    }
    if (sel.submit) {
      const btn = page.locator(sel.submit).first();
      try {
        await btn.waitFor({ state: 'visible', timeout: 20000 });
        await page.waitForFunction(
          (s: string) => {
            const el = document.querySelector(s);
            if (!el) return false;
            return !(el as HTMLElement).className.includes('disabled') && !(el as HTMLButtonElement).disabled;
          },
          sel.submit,
          { timeout: 30000 },
        );
      } catch {
        throw new Error('B站「立即投稿」按钮一直不可用（可能分区/封面/类型未填或页面改版）。已中止，未点提交。');
      }
    }
  }

  protected async afterSubmit(page: Page, _content: PostContent, sel: Record<string, string>): Promise<string | void> {
    if (!sel.success) return;
    try {
      await page.locator(sel.success).first().waitFor({ state: 'visible', timeout: 30000 });
    } catch {
      // 没看到成功提示不等于一定失败（有的版本直接跳到稿件管理页）
      const url = page.url();
      if (!/upload-manager|success|submitted/.test(url)) {
        throw new Error('已点击投稿，但 30 秒内没看到成功提示，也没跳转到稿件管理页。请到 B站创作中心人工确认，不要重复发布。');
      }
    }
    const href = await page.evaluate(() => {
      const a = document.querySelector<HTMLAnchorElement>('a[href*="/platform/upload-manager/"]');
      return a?.href;
    });
    if (href) return href;
  }
}

/** 视频号 */
export class WechatAdapter extends BaseAdapter {
  platform = 'wechat' as const;
}
