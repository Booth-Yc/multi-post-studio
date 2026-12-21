/**
 * 一键发布引擎的本地 HTTP 服务。
 * 桌面界面通过 localhost 调用它；它跑在用户自己电脑上，不联网上传任何东西。
 *
 * API:
 *   GET  /api/status                     各平台授权状态 + 存储位置
 *   POST /api/login/start                打开某平台登录页（有头浏览器，用户自己扫码）
 *   POST /api/login/save                 用户扫码完成后保存登录态
 *   POST /api/media/upload               界面把素材文件送到本机，换回绝对路径
 *   POST /api/calibrate                  只读投稿页元素 + 截图（绝不提交）
 *   POST /api/publish                    一键发布（内容 + 勾选平台）
 *   GET  /api/report/:id                 查询某次发布结果
 *   GET  /api/health                     健康检查
 */
import express from 'express';
import { createServer } from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { createMockApp } from '../mock/server.js';
import { hasSession, sessionHealth, listSessions, saveSession, deleteSession, storageInfo } from './session-store.js';
import { calibrate } from './calibrate.js';
import { PublishScheduler } from './scheduler.js';
import type { Platform, PostContent, PublishReport, PublishTarget } from './types.js';

const PLATFORMS: Platform[] = ['xiaohongshu', 'douyin', 'bilibili', 'wechat'];
const LOGIN_URLS: Record<Platform, string> = {
  xiaohongshu: 'https://creator.xiaohongshu.com/login',
  douyin: 'https://creator.douyin.com/',
  bilibili: 'https://passport.bilibili.com/login',
  wechat: 'https://channels.weixin.qq.com/login',
};

const app = express();
// 本地服务跨域：允许桌面界面（localhost/127.0.0.1）调用
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
app.use(express.json({ limit: '2mb' }));

// 登录会话中的浏览器（有头，用户能看见并扫码）
let loginBrowser: Browser | null = null;
let loginContext: BrowserContext | null = null;
let loginPage: Page | null = null;
// 最近的发布报告，供界面查询
const reports = new Map<string, PublishReport>();

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'one-post-publisher' }));

app.get('/api/status', (_req, res) => {
  const status = PLATFORMS.map(p => ({
    platform: p,
    authorized: hasSession(p),
    ...sessionHealth(p),
  }));
  res.json({ status, sessions: listSessions(), storage: storageInfo() });
});

/** 打开登录页：有头浏览器，用户自己扫码/登录。登录态只在本机内存里，未落盘。 */
app.post('/api/login/start', async (req, res) => {
  const platform = req.body.platform as Platform;
  if (!PLATFORMS.includes(platform)) return res.status(400).json({ error: '不支持的平台' });
  try {
    loginBrowser = await chromium.launch({ headless: false, channel: 'chrome' });
    loginContext = await loginBrowser.newContext();
    loginPage = await loginContext.newPage();
    await loginPage.goto(LOGIN_URLS[platform], { waitUntil: 'domcontentloaded' });
    res.json({ ok: true, message: `已打开 ${platform} 登录页，请在浏览器里扫码登录。登录完成后点「保存授权」。` });
  } catch (e) {
    res.status(500).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

/** 用户扫码完成后调用：把当前浏览器的登录态加密存到本机。 */
app.post('/api/login/save', async (req, res) => {
  const platform = req.body.platform as Platform;
  const account = req.body.account || 'default';
  if (!loginContext) return res.status(400).json({ error: '请先打开登录页' });
  try {
    const state = await loginContext.storageState();
    saveSession(platform, state, account);
    await loginBrowser?.close();
    loginBrowser = null; loginContext = null; loginPage = null;
    res.json({ ok: true, message: `${platform} 授权已加密保存到本机` });
  } catch (e) {
    res.status(500).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

app.post('/api/logout', (req, res) => {
  const platform = req.body.platform as Platform;
  const account = req.body.account || 'default';
  res.json({ ok: deleteSession(platform, account) });
});

/**
 * 素材上传：界面把选中的文件本体 POST 到本机引擎，引擎存到本机目录并返回绝对路径。
 * 为什么需要它：桌面窗口（WebView）里的文件选择框只给文件名，不给绝对路径，
 * 浏览器自动化上传文件必须拿到真实路径。文件全程只在本机 127.0.0.1 内流转。
 */
const MEDIA_DIR = path.join(os.homedir(), '.multi-post-studio', 'media');
const ALLOWED_EXT = new Set([
  '.mp4', '.mov', '.m4v', '.avi', '.mkv', '.webm', '.flv',
  '.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.heic',
]);
app.post('/api/media/upload', (req, res) => {
  const name = path.basename(String(req.query.name || 'media'))
    .replace(/[^a-zA-Z0-9._\-\u4e00-\u9fa5]/g, '_');
  const ext = path.extname(name).toLowerCase();
  if (!ALLOWED_EXT.has(ext)) {
    return res.status(400).json({ error: `不支持的文件类型：${ext || '未知'}` });
  }
  fs.mkdirSync(MEDIA_DIR, { recursive: true, mode: 0o700 });
  const dest = path.join(MEDIA_DIR, `${Date.now()}-${name}`);
  const ws = fs.createWriteStream(dest, { mode: 0o600 });
  const MAX = 2 * 1024 * 1024 * 1024; // 2 GB
  let size = 0;
  let done = false;
  const finish = (code: number, body: object) => {
    if (done) return;
    done = true;
    res.status(code).json(body);
  };
  req.on('data', (chunk: Buffer) => {
    size += chunk.length;
    if (size > MAX) {
      ws.destroy();
      try { fs.unlinkSync(dest); } catch { /* 忽略 */ }
      finish(413, { error: '文件超过 2 GB 上限' });
      req.destroy();
    }
  });
  ws.on('finish', () => finish(200, { ok: true, path: dest, name, size }));
  ws.on('error', (e) => finish(500, { error: e.message }));
  req.pipe(ws);
});

/** 页面校准：只读投稿页元素和截图，绝不点提交、绝不上传文件。 */
app.post('/api/calibrate', async (req, res) => {
  const platform = req.body.platform as Platform;
  if (!PLATFORMS.includes(platform)) return res.status(400).json({ error: '不支持的平台' });
  const result = await calibrate(platform, req.body.account || 'default');
  res.json(result);
});

/** 一键发布：同一篇内容发到勾选的多个平台。 */
app.post('/api/publish', async (req, res) => {
  const content = req.body.content as PostContent;
  const targets = req.body.targets as PublishTarget[];
  const opts = req.body.options || {};
  if (!content || !Array.isArray(targets) || targets.length === 0) {
    return res.status(400).json({ error: '缺少内容或勾选平台' });
  }
  const isDemo = !!opts.mockBaseUrl;
  const scheduler = new PublishScheduler({
    mockBaseUrl: opts.mockBaseUrl,
    headless: isDemo ? true : (opts.headless ?? false),
    jitterMs: opts.jitterMs || [1500, 3500],
    retries: opts.retries ?? 1,
    pauseBeforeSubmit: opts.pauseBeforeSubmit ?? false,
    pauseMs: opts.pauseMs,
    selectors: opts.selectors,
  });
  try {
    const report = await scheduler.publish(content, targets);
    reports.set(report.id, report);
    res.json(report);
  } catch (e) {
    res.status(500).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

app.get('/api/report/:id', (req, res) => {
  const report = reports.get(req.params.id);
  if (!report) return res.status(404).json({ error: '找不到该发布记录' });
  res.json(report);
});

const PORT = Number(process.env.PORT || 8787);
const MOCK_PORT = PORT + 1;

// 演示模式：把模拟后台挂在相邻端口，界面不授权账号也能看到一键发布全流程
const mockApp = createMockApp();
createServer(mockApp).listen(MOCK_PORT, '127.0.0.1', () => {
  console.log(`演示模拟后台已启动: http://127.0.0.1:${MOCK_PORT}`);
});

app.listen(PORT, '127.0.0.1', () => {
  console.log(`一键发布引擎已启动: http://127.0.0.1:${PORT}`);
  console.log(`登录态存储位置: ${storageInfo().dir}`);
});
