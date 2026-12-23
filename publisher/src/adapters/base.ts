/**
 * 适配器基类：把"填表→传素材→等待上传→提交→校验结果"的共同流程抽出来。
 * 每个平台继承它，只提供自己的选择器（选择器可外部覆盖，平台改版不用改逻辑）。
 */
import type { Locator, Page } from 'playwright';
import type { AdapterOptions, Platform, PlatformAdapter, PostContent } from '../types.js';
import { setStage } from '../run-state.js';

async function approve(page:Page, wide?:string){
  setStage('请在平台浏览器中核对内容，点击确认提交或取消')
  await page.bringToFront()
  const ok=await page.evaluate((extra)=>new Promise<boolean>(resolve=>{
    const box=document.createElement('div')
    box.style.cssText='position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:2147483647;background:#152337;color:white;padding:14px;border-radius:14px;box-shadow:0 5px 30px #0004;font:14px system-ui;max-width:80vw'
    const label=document.createElement('div')
    label.textContent='一稿四方 · 核对视频、封面、话题及必填信息后再提交。'+(extra?'请核对第二张封面，若未自动填入请手动选择 '+extra:'')
    box.append(label)
    for(const [i,name] of ['取消本次投稿','确认提交到本平台'].entries()){
      const b=document.createElement('button')
      b.type='button'; b.textContent=name
      b.style.cssText='margin:8px 8px 0 0;border:0;padding:8px 14px;border-radius:8px;cursor:pointer;background:'+(i?'#206ae0;color:white':'white;color:#222')
      b.onclick=e=>{if(e.isTrusted){box.remove();resolve(i===1)}}
      box.append(b)
    }
    document.body.append(box)
  }),wide?.split(/[\\/]/).pop()||'')
  if(!ok)throw new Error('用户已取消，未提交')
}

/** 平台默认选择器（真实平台创作中心）。平台改版后由外部 selectors 覆盖。 */
export const DEFAULT_SELECTORS: Record<Platform, Record<string, string>> = {
  xiaohongshu: {
    // 小红书「发布笔记」实测（2026-12-21 截图）：标题占位「填写标题会有更多赞哦」，
    // 正文编辑器是 contenteditable，话题在正文框里点 #话题 按钮（没有独立话题输入框），
    // 底部按钮是「发布笔记」/「暂存离开」。
    title: 'input[placeholder*="填写标题会有更多赞哦"], input[placeholder*="标题"]',
    body: '[contenteditable="true"], textarea',
    // 话题已并入正文，这里不给独立话题框填值；命中按钮时 fill 会失败，交给 fillFromMapping 的兜底跳过
    tags: 'input[placeholder*="话题"]',
    upload: 'input[type="file"][accept*="video"], input[type="file"]',
    submit: 'button:has-text("发布笔记"), button:has-text("发布")',
  },
  douyin: {
    // 抖音「发布视频」实测（2026-12-21 截图）：作品描述框上半是标题（占位「填写作品标题」），
    // 下半是简介（占位「添加作品简介」），话题点 #添加话题 从联想气泡选。
    title: 'input[placeholder*="填写作品标题"], input[placeholder*="作品标题"]',
    body: '[contenteditable="true"], textarea[placeholder*="简介"], textarea',
    tags: 'button:has-text("添加话题"), input[placeholder*="话题"]',
    upload: 'input[type="file"][accept*="video"]',
    submit: 'button:has-text("发布")',
  },
  bilibili: {
    // B站创作中心投稿页。真实页面由 React 渲染且常改版，
    // 用 /api/calibrate 抓取实际元素后通过 options.selectors 覆盖即可。
    title: 'input[placeholder*="标题"], .video-title input, input[placeholder*="请输入稿件标题"]',
    body: '[contenteditable="true"], textarea[placeholder*="简介"]',
    tags: 'input[placeholder*="标签"], input[placeholder*="添加标签"]',
    // 页面实测（2026-12-21 probe）：投稿第一页有 3 个 file 框，
    // 第一个是无 name 的隐藏框，真正被 B站上传组件监听的是 name="buploader" 那个。
    // 以前用 accept*=".mp4" 的 first() 命中了第一个隐藏框，设了文件也不触发上传。
    upload: 'input[type="file"][name="buploader"][accept*=".mp4"]',
    submit: 'button:has-text("立即投稿"), span:has-text("立即投稿"), button:has-text("投稿")',
    // B站专属：投稿成功标志（找不到时按超时报错，不静默当成功）
    success: 'text=/投稿成功|稿件提交成功|审核中/',
  },
  wechat: {
    // 视频号「发表动态」实测（2026-12-21 截图）：描述框带「添加描述」占位，
    // 标题是选填的「短标题」；话题在描述框里点 #话题，没有独立输入框。
    title: 'input[placeholder*="短标题"], input[placeholder*="流量"]',
    body: '[contenteditable="true"], textarea[placeholder*="描述"], textarea',
    tags: 'button:has-text("话题")',
    upload: 'input[type="file"][accept*="video"]',
    submit: 'button:has-text("发表"), span:has-text("发表")',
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

    if (!opts.demo) await approve(page,opts.mapping?.coverWide?.value)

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

/** 上传完成后"填稿件信息"那一步是否出现（只认真输入框，别被页面提示文字骗了） */
const BILI_FORM_READY = `(() => {
  const has = (s) => {
    const el = document.querySelector(s);
    return !!el && (!!el.offsetParent || el.getClientRects().length > 0);
  };
  return has('input[placeholder*="标题"]') || has('textarea[placeholder*="简介"]') ||
         has('[contenteditable="true"]') || has('.video-title input');
})()`;

/** 抓页面上的上传进度文字，给界面/日志显示"传到哪了" */
const BILI_UPLOAD_STATUS = `(() => {
  const lines = document.body.innerText.split('\\n').map(s => s.trim()).filter(Boolean);
  const hit = lines.find(s => s.length <= 60 && /上传中|上传完成|上传失败|%|排队中/.test(s));
  return hit || '';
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
        if (id === 'title' || id === 'shortTitle') done.title = ok;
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
    if(!await input.evaluate(el=>el.getAttribute('accept')?.includes('image'))) return false;
    await input.setInputFiles(entry.value);
    if(mapping.coverWide?.value){
      const labeled=page.locator('input[type="file"][accept*="image"][aria-label*="横"], input[type="file"][accept*="image"][name*="landscape" i]')
      if(await labeled.count()===1 && !await input.evaluate(el=>el.matches('[aria-label*="横"],[name*="landscape" i]')))await labeled.setInputFiles(mapping.coverWide.value)
    }
    await page.waitForTimeout(800);
    return true;
  } catch { return false; }
}

/**
 * B站投稿页第一步真正把视频交出去。
 * 优先点「上传视频」按钮、等文件选择框弹出再给文件（和真人操作完全一样，
 * B站上传组件 buploader 会认这个事件）；组件改版不弹框时，退回到直接给
 * name="buploader" 的输入框设文件。绝不给那个无 name 的隐藏框设文件。
 */
async function uploadVideoOnBilibili(page: Page, file: string, fallbackSelector: string): Promise<void> {
  // 可能盖住上传区的新手引导层，先关掉
  await page.getByText('知道了', { exact: true }).first().click({ timeout: 1500 }).catch(() => {});

  const trigger = await findFirst(page, [
    'button:has-text("上传视频")',
    '[class*="upload"] >> text=上传视频',
    'text=上传视频',
  ]);
  if (trigger) {
    const chooserPromise = page.waitForEvent('filechooser', { timeout: 10000 }).catch(() => null);
    await trigger.click({ timeout: 6000 }).catch(() => {});
    const chooser = await chooserPromise;
    if (chooser) {
      await chooser.setFiles(file);
      setStage('B站：已通过「上传视频」按钮把视频交给投稿页，等它传完…');
      return;
    }
  }

  const candidates = [
    'input[type="file"][name="buploader"][accept*=".mp4"]',
    fallbackSelector,
    'input[type="file"][name="buploader"]',
  ];
  for (const s of candidates) {
    const input = page.locator(s).first();
    if (!await input.count()) continue;
    try {
      await input.setInputFiles(file);
      setStage(`B站：已将视频放进上传框（${s}），等它传完…`);
      return;
    } catch { /* 换下一个候选 */ }
  }
  throw new Error('找不到 B站投稿页的视频上传框（name="buploader"），页面可能改版。已中止，未点提交。');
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

    setStage('B站：已打开投稿页（自动操作的 Chrome 窗口），准备上传视频…');
    await page.goto(opts.composeUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1200);

    // —— 阶段 1：上传视频 ——
    if (!content.media.length) {
      throw new Error('B站视频投稿必须先选择视频文件。已中止，未点提交。');
    }
    // 只交第一个视频：第一步是"选一个视频"，多传会让页面迟迟不进第二步
    await uploadVideoOnBilibili(page, content.media[0], sel.upload);

    // 等"填稿件信息"页出现；期间把页面上的上传进度实时同步给界面和引擎日志
    const deadline = Date.now() + 300000;
    let ready = false;
    while (Date.now() < deadline) {
      ready = await page.evaluate(BILI_FORM_READY).catch(() => false) as boolean;
      if (ready) break;
      const status = await page.evaluate(BILI_UPLOAD_STATUS).catch(() => '') as string;
      setStage(`B站：视频上传中${status ? `（${status}）` : ''}，等出现"填稿件信息"页…`);
      await page.waitForTimeout(5000);
    }
    if (!ready) {
      throw new Error('视频上传 5 分钟内没有进入"填稿件信息"页（文件太大、网络慢或页面改版）。已中止，未点提交，也不会重复上传。');
    }
    await page.waitForTimeout(1500);

    // —— 阶段 2：填稿件信息 ——
    setStage('B站：视频已传完，正在按预览里的映射填标题、简介、标签和封面…');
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

    await approve(page,opts.mapping?.coverWide?.value)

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
    setStage('B站：正在点「立即投稿」…');
    await btn.click();
    await page.waitForTimeout(1500);

    // 提交后校验，避免"点了一下就报成功"
    setStage('B站：已提交，正在等成功提示…');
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
