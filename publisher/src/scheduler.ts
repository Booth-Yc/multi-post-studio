/**
 * 发布调度器：一键发布的大脑。
 * - 按勾选的平台串行发布（不是并发，降低被判自动化的风险）
 * - 每个平台之间加随机间隔（jitter）
 * - 单平台失败自动重试
 * - 汇总每个平台的结果
 * - 登录态从本机加密存储读取，注入浏览器上下文
 */
import { chromium, type Browser } from 'playwright';
import crypto from 'node:crypto';
import { loadSession, storageInfo } from './session-store.js';
import { COMPOSE_URLS, DEFAULT_SELECTORS } from './adapters/base.js';
import { CN_CONTEXT } from './browser-context.js';
import { publishOneAttempt } from './attempt.js';
import { setStage } from './run-state.js';
import type { EngineConfig, Platform, PostContent, PublishReport, PublishResult, PublishTarget } from './types.js';

function sleep(ms: number) { return new Promise(r => setTimeout(r, ms)); }

function jitter(ms: [number, number]): number {
  return Math.floor(ms[0] + Math.random() * (ms[1] - ms[0]));
}

/** demo 模式下每个平台的模拟发布页路径 */
const MOCK_PATH: Record<Platform, string> = {
  xiaohongshu: '/mock/xiaohongshu.html',
  douyin: '/mock/douyin.html',
  bilibili: '/mock/bilibili.html',
  wechat: '/mock/wechat.html',
};

export class PublishScheduler {
  private cfg: EngineConfig;

  constructor(cfg: EngineConfig = {}) {
    this.cfg = {
      jitterMs: [1500, 3500],
      retries: 1,
    pauseBeforeSubmit: false,
    pauseMs: 8000,
    headless: false,
    ...cfg,
    };
  }

  /**
   * 一键发布：把同一篇内容发到勾选的多个平台。
   * onProgress 回调让界面能实时显示进度。
   */
  async publish(
    content: PostContent,
    targets: PublishTarget[],
    onProgress?: (r: PublishResult) => void,
  ): Promise<PublishReport> {
    const id = crypto.randomUUID().slice(0, 8);
    const startedAt = new Date().toISOString();
    const results: PublishResult[] = [];
    const isDemo = !!this.cfg.mockBaseUrl;

    const CN: Record<string, string> = {
      bilibili: 'B站', douyin: '抖音', xiaohongshu: '小红书', wechat: '视频号',
    };
    let browser: Browser | null = null;
    try {
      setStage(`正在启动本机 Chrome（自动操作窗口），准备发布到 ${targets.map(t => CN[t.platform] || t.platform).join('、')}…`);
      browser = await chromium.launch({
        headless: this.cfg.headless ?? !isDemo,
        // 用系统 Chrome，避免再下载浏览器；缓存里有 chromium 时也可不传
        channel: 'chrome',
      });

      for (const target of targets) {
        const name = CN[target.platform] || target.platform;
        setStage(`正在发布到 ${name}…`);
        const result = await this.publishOne(browser, content, target, id);
        results.push(result);
        setStage(`${name}：${result.ok ? '本平台已完成' : `失败（${result.error}）`}`);
        onProgress?.(result);
        // 平台之间随机间隔，降低被判自动化风险
        if (targets.indexOf(target) < targets.length - 1) {
          await sleep(jitter(this.cfg.jitterMs!));
        }
      }
    } finally {
      await browser?.close();
    }

    const finishedAt = new Date().toISOString();
    const succeeded = results.filter(r => r.ok).length;
    return {
      id,
      startedAt,
      finishedAt,
      results,
      succeeded,
      failed: results.length - succeeded,
    };
  }

  private async publishOne(
    browser: Browser,
    globalContent: PostContent,
    target: PublishTarget,
    runId: string,
  ): Promise<PublishResult> {
    const { platform } = target;
    // 每个平台可用自己适配后的文案；没给就用全局母版
    const content: PostContent = target.content || globalContent;
    const account = target.account || 'default';
    const started = Date.now();
    const isDemo = !!this.cfg.mockBaseUrl;

    // 真实模式：读取本机加密登录态；没有就明确报错，不静默跳过
    let storageState: unknown = undefined;
    if (!isDemo) {
      const session = loadSession(platform, account);
      if (!session) {
        return {
          platform, ok: false,
          error: `未授权 ${platform}。请先在本机扫码登录授权。`,
          elapsedMs: 0,
        };
      }
      storageState = session;
    }

    const context = await browser.newContext({
      ...CN_CONTEXT,
      ...(storageState ? { storageState: storageState as never } : {}),
    });
    const page = await context.newPage();

    const composeUrl = isDemo
      ? `${this.cfg.mockBaseUrl}${MOCK_PATH[platform]}?run=${runId}`
      : COMPOSE_URLS[platform];

    let lastError = '';
    const retries = this.cfg.retries ?? 1;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const out = await publishOneAttempt(page, content, {
          platform,
          composeUrl,
          demo: isDemo,
          pauseBeforeSubmit: this.cfg.pauseBeforeSubmit ?? false,
          pauseMs: this.cfg.pauseMs,
          selectors: isDemo
            ? MOCK_SELECTORS
            : { ...DEFAULT_SELECTORS[platform], ...(this.cfg.selectors?.[platform] || {}) },
          // 演示模式不套用真实后台的字段映射
          mapping: isDemo ? undefined : target.mapping,
        });
        await context.close();
        return { platform, ok: true, url: out.url, elapsedMs: Date.now() - started, demo: isDemo };
      } catch (e) {
        lastError = e instanceof Error ? e.message : String(e);
        if (attempt < retries) {
          await sleep(800);
          await page.goto('about:blank');
        }
      }
    }
    await context.close();
    return { platform, ok: false, error: lastError, elapsedMs: Date.now() - started, demo: isDemo };
  }
}

/** demo 模式下模拟页的选择器（和 mock HTML 对应） */
export const MOCK_SELECTORS: Record<string, string> = {
  title: '#title',
  body: '#body',
  tags: '#tags',
  upload: '#media',
  submit: '#submit',
};

/** 供界面显示：登录态存在哪 */
export function getStorageInfo() { return storageInfo(); }
