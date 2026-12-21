/**
 * 发布页字段探测：带着本机登录态打开某平台的投稿页，只读地列出"要填哪些信息"。
 *
 * 这是「预览镜像 + 映射填表」的第一步：先把真实后台有哪些字段摸清楚，
 * 再把同一份字段清单用于界面预览渲染和浏览器自动填表。
 * 全程不点击提交、不填任何内容、不上传任何文件。
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadSession } from './session-store.js';
import { COMPOSE_URLS } from './adapters/base.js';
import { CN_CONTEXT } from './browser-context.js';
import type { Platform } from './types.js';

const SHOT_DIR = path.join(os.homedir(), '.multi-post-studio', 'calibration');

export interface ProbedField {
  kind: 'input' | 'textarea' | 'editable' | 'file' | 'select' | 'button' | 'label';
  text?: string;
  placeholder?: string;
  accept?: string;
  className?: string;
  outer?: string;
}

export interface ProbeResult {
  platform: Platform;
  url: string;
  title: string;
  loggedIn: boolean;
  hasSessionFile: boolean;
  screenshot?: string;
  fields: ProbedField[];
  hints: string[];
  error?: string;
}

/** 页面内只读抓字段（字符串脚本，避免 esbuild 注入的浏览器端辅助函数问题） */
const PROBE_SCRIPT = `(() => {
  const trim = (s) => (s || '').trim().replace(/\\s+/g, ' ').slice(0, 80);
  const cls = (el) => typeof el.className === 'string' ? el.className.slice(0, 120) : undefined;
  const fields = [];
  for (const el of document.querySelectorAll('input,textarea,[contenteditable],select')) {
    const tag = el.tagName.toLowerCase();
    let kind = 'input';
    if (tag === 'textarea') kind = 'textarea';
    else if (tag === 'select') kind = 'select';
    else if (el.getAttribute('type') === 'file') kind = 'file';
    else if (el.getAttribute('contenteditable') === 'true') kind = 'editable';
    fields.push({
      kind,
      placeholder: el.getAttribute('placeholder') || el.getAttribute('data-placeholder') || undefined,
      accept: el.getAttribute('accept') || undefined,
      className: cls(el),
      outer: tag === 'input' ? el.outerHTML.slice(0, 220) : undefined,
    });
  }
  for (const el of document.querySelectorAll('button,[role="button"]')) {
    const text = trim(el.textContent);
    if (text) fields.push({ kind: 'button', text, className: cls(el) });
  }
  const hintRe = /上传|标题|简介|标签|话题|分区|封面|声明|定时|可见|原创|位置|合集|时长|格式|大小|比例|水印|AI|活动|权限|允许|声明|添加|选择|描述|分类|地点/;
  const hints = [];
  for (const el of document.querySelectorAll('body *')) {
    if (el.children.length) continue;
    const text = trim(el.textContent);
    if (text && text.length <= 80 && hintRe.test(text)) {
      if (!hints.includes(text)) hints.push(text);
      if (hints.length >= 120) break;
    }
  }
  return { fields: fields.slice(0, 220), hints };
})()`;

export async function probePlatform(platform: Platform, url?: string, account = 'default'): Promise<ProbeResult> {
  const state = loadSession(platform, account);
  const result: ProbeResult = {
    platform, url: '', title: '', loggedIn: false,
    hasSessionFile: !!state, fields: [], hints: [],
  };
  let browser;
  try {
    browser = await chromium.launch({ headless: true, channel: 'chrome' });
    const context = await browser.newContext({
      ...CN_CONTEXT,
      ...(state ? { storageState: state as never } : {}),
    });
    const page = await context.newPage();
    await page.goto(url || COMPOSE_URLS[platform], { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(4000);
    result.url = page.url();
    result.title = await page.title();
    result.loggedIn = !/passport|login|signin/i.test(result.url);

    fs.mkdirSync(SHOT_DIR, { recursive: true, mode: 0o700 });
    const shot = path.join(SHOT_DIR, `${platform}-probe.png`);
    try { await page.screenshot({ path: shot, fullPage: false }); result.screenshot = shot; } catch { /* 忽略 */ }

    const dump = await page.evaluate(PROBE_SCRIPT) as Pick<ProbeResult, 'fields' | 'hints'>;
    result.fields = dump.fields;
    result.hints = dump.hints;
    await context.close();
    return result;
  } catch (e) {
    return { ...result, error: e instanceof Error ? e.message : String(e) };
  } finally {
    await browser?.close();
  }
}
