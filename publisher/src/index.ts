/**
 * 一键发布引擎的本地 HTTP 服务。
 * 桌面界面通过 localhost 调用它；它跑在用户自己电脑上，不联网上传任何东西。
 *
 * API:
 *   GET  /api/status                     各平台授权状态 + 存储位置
 *   POST /api/login/start                打开某平台登录页（有头浏览器，用户自己扫码）
 *   POST /api/login/save                 用户扫码完成后保存登录态
 *   POST /api/publish                    一键发布（内容 + 勾选平台）
 *   GET  /api/report/:id                 查询某次发布结果
 *   GET  /api/health                     健康检查
 */
import express from 'express';
import { createServer } from 'node:http';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { createMockApp } from '../mock/server.js';
import { hasSession, listSessions, saveSession, deleteSession, storageInfo } from './session-store.js';
import { COMPOSE_URLS } from './adapters/base.js';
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
