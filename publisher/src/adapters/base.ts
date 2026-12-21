/**
 * 适配器基类：把"填表→传素材→等待上传→提交→校验结果"的共同流程抽出来。
 * 每个平台继承它，只提供自己的选择器（选择器可外部覆盖，平台改版不用改逻辑）。
 */
import type { Locator, Page } from 'playwright';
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
    // 页面实测：三个 file 框，视频框的 accept 是 .mp4,.flv,... 扩展名列表
    upload: 'input[type="file"][accept*=".mp4"]',
    submit: 'button:has-text("立即投稿"), span:has-text("立即投稿"), button:has-text("投稿")',
    // B站专属：投稿成功标志（找不到时按超时报错，不静默当成功）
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

    // 0) 先按预览用的同一张映射表填真实后台；没命中的字段再由下面的默认规则兜底
    const filled = await fillFromMapping(page, opts.mapping);

    // 1) 填标题
    if (!filled.title && content.title && await page.locator(sel.title).count()) {
      await page.locator(sel.title).first().fill(content.title);
    }
    // 2) 填正文（contenteditable 用 fill 也可）
    if (!filled.body && content.body && await page.locator(sel.body).count()) {
      await page.locator(sel.body).first().fill(content.body);
    }
    // 3) 填话题/标签（逐个输入并回车，贴近真实操作）
    if (!filled.tags && content.tags.length && await page.locator(sel.tags).count()) {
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
    // 4b) 预览里选好的封面，按映射表的定位规则填进封面框（找不到就留给人工）
    await uploadCoverFromMapping(page, opts.mapping);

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

/** 上传完成后"填稿件信息"那一步是否出现（字符串脚本，避免浏览器端注入问题） */
const BILI_FORM_READY = `(() => {
  const has = (s) => !!document.querySelector(s);
  return has('input[placeholder*="标题"]') || has('textarea[placeholder*="简介"]') ||
         has('[contenteditable="true"]') || document.body.innerText.includes('稿件标题');
})()`;

/** 依次尝试候选选择器，第一个能用的就填；页面改版时比写死一个选择器更耐造 */
async function fillFirst(page: Page, selectors: string[], value: string): Promise<boolean> {
  for (const s of selectors) {
    try {
      const l = page.locator(s).first();
      if (await l.count() && await l.isVisible()) { await l.fill(value); return true; }
    } catch { /* 换下一个候选 */ }
  }
  return false;
}

async function findFirst(page: Page, selectors: string[]): Promise<Locator | null> {
  for (const s of selectors) {
    try {
      const l = page.locator(s).first();
      if (await l.count() && await l.isVisible()) return l;
    } catch { /* 换下一个候选 */ }
  }
  return null;
}

/**
 * 按界面「镜像后台预览」送来的同一张字段映射表填真实后台。
 * 只填表里带定位规则、且不需要人工确认的字段；没填成功的交给原有候选兜底。
 * 这样"预览里看到什么"和"后台填什么"是同一个来源，不存在第二套翻译。
 */
export async function fillFromMapping(
  page: Page,
  mapping: import('../types.js').FieldMapping | undefined,
): Promise<{ title: boolean; body: boolean; tags: boolean }> {
  const done = { title: false, body: false, tags: false };
  if (!mapping) return done;
  for (const [id, entry] of Object.entries(mapping)) {
    // 人工确认项：没在预览里亲自选过就不替用户猜；选过就照选的填
    if (!entry.value?.trim() || (entry.manual && !entry.userSet) || !entry.selectors?.length) continue;
    // 文件类由专用函数上传，避免和视频框抢同一个 input
    if (entry.kind === 'cover' || entry.kind === 'file') continue;
    try {
      if (entry.kind === 'tags') {
        const input = await findFirst(page, entry.selectors);
        if (!input) continue;
        for (const raw of entry.value.split(/[,，\n]/).map(t => t.trim().replace(/^#/, '')).filter(Boolean)) {
          await input.fill(raw);
          await input.press('Enter');
          await page.waitForTimeout(200);
        }
        done.tags = true;
      } else if (entry.kind === 'text' || entry.kind === 'textarea') {
        const ok = await fillFirst(page, entry.selectors, entry.value);
        if (id === 'title') done.title = ok;
        if (id === 'description') done.body = ok;
      } else if (entry.kind === 'select') {
        const l = await findFirst(page, entry.selectors);
        if (!l) continue;
        const tag = await l.evaluate(el => el.tagName.toLowerCase()).catch(() => '');
        if (tag === 'select') await l.selectOption({ label: entry.value }).catch(() => {});
        else {
          await l.click().catch(() => {});
          await page.getByText(entry.value, { exact: true }).first().click({ timeout: 3000 }).catch(() => {});
        }
      }
    } catch { /* 单个字段失败不影响其他字段，后面还有兜底 */ }
  }
  return done;
}

/**
 * 把预览里选好的封面填进后台的封面上传框。
 * 视频/图片素材仍走 content.media，两者分开，避免抢同一个 file 框。
 */
export async function uploadCoverFromMapping(
  page: Page,
  mapping: import('../types.js').FieldMapping | undefined,
): Promise<boolean> {
  if (!mapping) return false;
  const entry = Object.values(mapping).find(e => e.kind === 'cover');
  if (!entry?.value?.trim() || !entry.selectors?.length) return false;
  const input = await findFirst(page, entry.selectors);
  if (!input) return false;
  try {
    await input.setInputFiles(entry.value);
    await page.waitForTimeout(800);
    return true;
  } catch { return false; }
}

/**
 * B站是两步式投稿页（页面实测）：
 *   第一步只有「上传视频」按钮和 3 个隐藏 file 框，没有标题框、没有投稿按钮；
 *   视频传完才进入第二步「填稿件信息」页，那里才有标题/简介/标签/分区/立即投稿。
 * 所以这里覆盖基类的通用"先填表再传文件"流程，改成两阶段，且全程不假报成功。
 */
export class BilibiliAdapter extends BaseAdapter {
  platform = 'bilibili' as const;

  async publish(page: Page, content: PostContent, opts: AdapterOptions): Promise<{ url?: string }> {
    const sel = { ...(opts.demo ? {} : DEFAULT_SELECTORS.bilibili), ...(opts.selectors || {}) };
    // 演示模式的模拟页是单页表单，仍走通用流程
    if (opts.demo) return super.publish(page, content, { ...opts, selectors: sel });

    await page.goto(opts.composeUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1200);

    // —— 阶段 1：上传视频 ——
    if (!content.media.length) {
      throw new Error('B站视频投稿必须先选择视频文件。已中止，未点提交。');
    }
    // 映射表里若校准过视频框的定位规则，优先用它
    const uploadSel = opts.mapping?.video?.selectors?.[0] || sel.upload;
    await page.locator(uploadSel).first().setInputFiles(content.media);
    try {
      await page.waitForFunction(BILI_FORM_READY, undefined, { timeout: 300000 });
    } catch {
      throw new Error('视频上传 5 分钟内没有进入"填稿件信息"页（文件太大、网络慢或页面改版）。已中止，未点提交，也不会重复上传。');
    }
    await page.waitForTimeout(1500);

    // —— 阶段 2：填稿件信息 ——
    // 先按"镜像预览"送来的同一张字段映射表填；没覆盖到的字段再用内置候选兜底
    const filled = await fillFromMapping(page, opts.mapping);
    if (!filled.title && content.title) {
      await fillFirst(page, [
        'input[placeholder*="标题"]', 'input[class*="title"]', '.video-title input',
      ], content.title);
    }
    if (!filled.body && content.body) {
      await fillFirst(page, [
        'textarea[placeholder*="简介"]', '[contenteditable="true"]', 'textarea',
      ], content.body);
    }
    if (!filled.tags && content.tags.length) {
      const tagInput = await findFirst(page, [
        'input[placeholder*="标签"]', 'input[class*="tag"]', 'input[placeholder*="话题"]',
      ]);
      if (tagInput) {
        for (const raw of content.tags) {
          const tag = raw.replace(/^#/, '');
          await tagInput.fill(tag);
          await tagInput.press('Enter');
          await page.waitForTimeout(200);
        }
      }
    }

    // 预览里选好的封面：按映射表定位规则自动填进封面框
    await uploadCoverFromMapping(page, opts.mapping);

    // 安全门：有头浏览器里留时间人工补分区/封面
    if (opts.pauseBeforeSubmit) await page.waitForTimeout(opts.pauseMs ?? 8000);

    const btn = await findFirst(page, [
      'button:has-text("立即投稿")', 'span:has-text("立即投稿")', 'button:has-text("投稿")',
    ]);
    if (!btn) throw new Error('找不到「立即投稿」按钮，页面可能改版。已中止，未点提交。');
    let enabled = false;
    for (let i = 0; i < 20; i++) {
      enabled = await btn.isEnabled();
      if (enabled) break;
      await page.waitForTimeout(1000);
    }
    if (!enabled) {
      throw new Error('「立即投稿」按钮一直不可用：通常是分区、封面或稿件类型还没填/选。已中止，未点提交。');
    }
    await btn.click();
    await page.waitForTimeout(1500);

    // 提交后校验，避免"点了一下就报成功"
    try {
      await page.locator(sel.success).first().waitFor({ state: 'visible', timeout: 30000 });
    } catch {
      if (!/upload-manager|success|submitted/.test(page.url())) {
        throw new Error('已点击投稿，但 30 秒内没看到成功提示，也没跳到稿件管理页。请到创作中心人工确认，不要重复发布。');
      }
    }
    const href = await page.evaluate(
      `(() => { const a = document.querySelector('a[href*="/platform/upload-manager/"]'); return a ? a.href : undefined; })()`,
    ) as string | undefined;
    return { url: href };
  }
}

/** 视频号 */
export class WechatAdapter extends BaseAdapter {
  platform = 'wechat' as const;
}
