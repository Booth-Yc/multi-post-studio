/**
 * 页面校准：带着本机登录态打开平台投稿页，只"看"不"发"。
 *
 * 用途：平台网页经常改版，程序得知道"标题填哪个框、视频传哪个按钮、提交点哪个"。
 * 这个接口把页面上真实存在的输入框、按钮、提示文字抓成清单，并存一张截图到本机，
 * 供人（或开发者）据此把选择器填进 options.selectors。
 *
 * 安全：全程不点击任何提交/上传按钮，不填任何内容，不上传任何文件。
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadSession } from './session-store.js';
import { COMPOSE_URLS } from './adapters/base.js';
import { CN_CONTEXT } from './browser-context.js';
import type { CalibrationResult, Platform } from './types.js';

const SHOT_DIR = path.join(os.homedir(), '.multi-post-studio', 'calibration');

/** 在页面里只读地抓元素清单（纯 JS 字符串，不点击、不填写、不上传） */
const DUMP_SCRIPT = `(() => {
  const outer = (el) => el.outerHTML.slice(0, 240);
  const inputs = [...document.querySelectorAll('input,textarea,[contenteditable]')].slice(0, 80).map(el => ({
    tag: el.tagName.toLowerCase(),
    type: el.getAttribute('type') || undefined,
    placeholder: el.getAttribute('placeholder') || el.getAttribute('data-placeholder') || undefined,
    id: el.id || undefined,
    className: typeof el.className === 'string' ? el.className.slice(0, 120) : undefined,
    outer: outer(el),
  }));
  const buttons = [...document.querySelectorAll('button,[role="button"],a')]
    .map(el => ({
      tag: el.tagName.toLowerCase(),
      text: (el.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 60),
      className: typeof el.className === 'string' ? el.className.slice(0, 120) : undefined,
    }))
    .filter(b => b.text.length > 0).slice(0, 80);
  const hints = [...document.querySelectorAll('body *')]
    .filter(el => el.children.length === 0)
    .map(el => ({
      tag: el.tagName.toLowerCase(),
      text: (el.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 60),
      className: typeof el.className === 'string' ? el.className.slice(0, 120) : undefined,
    }))
    .filter(h => h.text && /上传|标题|标签|分区|投稿|封面|简介|类型|声明|发布|100%|完成/.test(h.text))
    .slice(0, 80);
  return { inputs, buttons, hints };
})()`;

export async function calibrate(platform: Platform, account = 'default'): Promise<CalibrationResult> {
  const base: CalibrationResult = {
    platform, url: '', loggedIn: false, title: '', inputs: [], buttons: [], hints: [],
  };
  const session = loadSession(platform, account);
  if (!session) {
    return { ...base, error: `未授权 ${platform}，请先扫码登录并保存授权。` };
  }

  let browser;
  try {
    browser = await chromium.launch({ headless: false, channel: 'chrome' });
    const context = await browser.newContext({ ...CN_CONTEXT, storageState: session as never });
    const page = await context.newPage();
    await page.goto(COMPOSE_URLS[platform], { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(3500);

    const url = page.url();
    const title = await page.title();
    const loggedIn = !/passport|login|signin/i.test(url);

    fs.mkdirSync(SHOT_DIR, { recursive: true, mode: 0o700 });
    const shot = path.join(SHOT_DIR, `${platform}.png`);
    try { await page.screenshot({ path: shot, fullPage: false }); } catch { /* 截图失败不影响清单 */ }

    // 用字符串形式传给页面，避开 tsx/esbuild 给函数注入的 __name 辅助函数在浏览器里不存在的问题
    const dump = await page.evaluate(DUMP_SCRIPT) as Pick<CalibrationResult, 'inputs' | 'buttons' | 'hints'>;

    await context.close();
    return { ...base, url, title, loggedIn, screenshot: shot, ...dump };
  } catch (e) {
    return { ...base, error: e instanceof Error ? e.message : String(e) };
  } finally {
    await browser?.close();
  }
}
