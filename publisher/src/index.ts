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
import { hasSession, sessionHealth, loginQuality, listSessions, saveSession, deleteSession, storageInfo } from './session-store.js';
import { CN_CONTEXT } from './browser-context.js';
import { calibrate } from './calibrate.js';
import { probePlatform } from './probe.js';
import { ALLOWED_EXT, limitError, limitFor, MEDIA_LIMITS } from './media-limits.js';
import { beginRun, endRun, getRun } from './run-state.js';
import { PublishScheduler } from './scheduler.js';
import type { Platform, PostContent, PublishReport, PublishTarget } from './types.js';

const PLATFORMS: Platform[] = ['xiaohongshu', 'douyin', 'bilibili', 'wechat'];
const LOGIN_URLS: Record<Platform, string> = {
  xiaohongshu: 'https://creator.xiaohongshu.com/login',
  douyin: 'https://creator.douyin.com/',
  // 明确指定国内站参数：裸地址会被 B站 自动补上 site=OVERSEAS（海外站参数）
  bilibili: 'https://passport.bilibili.com/login?site=MAIN&lang=zh-CN',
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
let loginPlatform: Platform | null = null;
let loginTimer: ReturnType<typeof setInterval> | null = null;
let autoSaveHint = '';
// 最近的发布报告，供界面查询
const reports = new Map<string, PublishReport>();

function stopLoginWatch() {
  if (loginTimer) clearInterval(loginTimer);
  loginTimer = null;
}

/**
 * 自动检测扫码成功并保存授权。
 * 用户已经在界面点过「授权」，等于同意程序读取这个窗口的登录态；
 * 凭证仍然只加密存本机，且必须过同一套质检（没扫码绝不落盘）。
 */
async function watchLoginOnce() {
  if (!loginContext || !loginPlatform) return;
  const platform = loginPlatform;
  try {
    const state = await loginContext.storageState();
    const quality = loginQuality(platform, state);
    if (!quality.ok) return;
    saveSession(platform, state);
    stopLoginWatch();
    loginPlatform = null;
    await loginBrowser?.close();
    loginBrowser = null; loginContext = null; loginPage = null;
    autoSaveHint = `已自动检测到 ${platform === 'bilibili' ? 'B站' : platform} 扫码登录成功，授权已加密保存到本机（${quality.cookieCount} 项凭证）。可以点「检测页面元素」了。`;
  } catch { /* 页面正在跳转时读不到，下一轮再试 */ }
}

function startLoginWatch(platform: Platform) {
  stopLoginWatch();
  loginPlatform = platform;
  loginTimer = setInterval(watchLoginOnce, 2000);
  // 最多盯 10 分钟，避免用户忘了关窗口导致常驻轮询
  setTimeout(() => { if (loginPlatform === platform) stopLoginWatch(); }, 10 * 60 * 1000);
}

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'one-post-publisher' }));

app.get('/api/status', (_req, res) => {
  const status = PLATFORMS.map(p => ({
    platform: p,
    authorized: hasSession(p),
    ...sessionHealth(p),
  }));
  // 把当前实际生效的素材上限告诉界面，方便核对（环境变量覆盖后这里也会跟着变）
  const mediaLimits = Object.fromEntries(
    Object.entries(MEDIA_LIMITS).map(([key, v]) => [key, { label: limitFor(key).label, note: v.note }]),
  );
  res.json({ manualApproval: true, status, sessions: listSessions(), storage: storageInfo(), loginPending: loginPlatform, autoSaveHint, mediaLimits, publishRun: getRun() });
});

/** 打开登录页：有头浏览器，用户自己扫码/登录。登录态只在本机内存里，未落盘。 */
app.post('/api/login/start', async (req, res) => {
  const platform = req.body.platform as Platform;
  if (!PLATFORMS.includes(platform)) return res.status(400).json({ error: '不支持的平台' });
  try {
    const name = platform === 'bilibili' ? 'B站' : platform;
    // 已有登录窗口就复用并刷新，避免重复开一堆 Chrome 窗口
    autoSaveHint = '';
    if (loginBrowser && loginContext && loginPage && !loginPage.isClosed()) {
      await loginPage.goto(LOGIN_URLS[platform], { waitUntil: 'domcontentloaded' });
      startLoginWatch(platform);
      return res.json({ ok: true, message: `已刷新 ${name} 登录页（还是原来那个窗口）。二维码有时效，看到"二维码失效"就点一下刷新，再用手机 B站 App 扫；别点下面的"其他方式登录"。扫码成功会自动保存授权。` });
    }
    loginBrowser = await chromium.launch({ headless: false, channel: 'chrome' });
    loginContext = await loginBrowser.newContext(CN_CONTEXT);
    loginPage = await loginContext.newPage();
    await loginPage.goto(LOGIN_URLS[platform], { waitUntil: 'domcontentloaded' });
    startLoginWatch(platform);
    res.json({ ok: true, message: `已打开 ${name} 登录页。请用手机 B站 App 扫码（二维码失效就点一下刷新），别点"其他方式登录"。扫码成功后会自动保存授权，界面状态也会自己更新。` });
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
    const quality = loginQuality(platform, state);
    if (!quality.ok) {
      // 关键：没真的登录成功就不存，也别关窗口——用户还要继续扫码
      return res.status(400).json({
        error: quality.reason,
        hint: '登录窗口还开着，扫码成功后再点一次「我已登录，保存授权」。',
        cookieCount: quality.cookieCount,
      });
    }
    saveSession(platform, state, account);
    stopLoginWatch();
    loginPlatform = null;
    await loginBrowser?.close();
    loginBrowser = null; loginContext = null; loginPage = null;
    autoSaveHint = `${platform === 'bilibili' ? 'B站' : platform} 授权已加密保存到本机（检测到 ${quality.cookieCount} 项登录凭证）。建议接着点「检测页面元素」核对投稿页。`;
    res.json({ ok: true, message: autoSaveHint });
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
app.post('/api/media/upload', (req, res) => {
  const name = path.basename(String(req.query.name || 'media'))
    .replace(/[^a-zA-Z0-9._\-\u4e00-\u9fa5]/g, '_');
  const ext = path.extname(name).toLowerCase();
  if (!ALLOWED_EXT.has(ext)) {
    return res.status(400).json({ error: `不支持的文件类型：${ext || '未知'}` });
  }
  // 按平台取上限：B站 16GB（可配置为 64GB），不再一刀切卡 2GB
  const limit = limitFor(req.query.platform);
  // 先用请求头里的文件大小预检：超限直接拒绝，不必先往磁盘写几十 GB 再删
  const declared = Number(req.headers['content-length'] || 0);
  if (Number.isFinite(declared) && declared > limit.bytes) {
    return res.status(413).json({ error: limitError(limit) });
  }
  fs.mkdirSync(MEDIA_DIR, { recursive: true, mode: 0o700 });
  const dest = path.join(MEDIA_DIR, `${Date.now()}-${name}`);
  const ws = fs.createWriteStream(dest, { mode: 0o600 });
  let size = 0;
  let done = false;
  const finish = (code: number, body: object) => {
    if (done) return;
    done = true;
    res.status(code).json(body);
  };
  req.on('data', (chunk: Buffer) => {
    if (done) return;
    size += chunk.length;
    if (size > limit.bytes) {
      ws.destroy();
      try { fs.unlinkSync(dest); } catch { /* 忽略 */ }
      finish(413, { error: limitError(limit) });
      req.destroy();
    }
  });
  // 传到一半断开（取消选择、关页面）就清掉残片，别在素材目录里留 0 字节文件
  const cleanup = () => {
    if (done) return;
    ws.destroy();
    try { fs.unlinkSync(dest); } catch { /* 忽略 */ }
  };
  req.on('aborted', cleanup);
  req.on('error', cleanup);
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

/** 发布页字段探测：只读列出真实后台要填哪些信息，供"预览镜像 + 映射填表"使用。 */
app.post('/api/probe', async (req, res) => {
  const platform = req.body.platform as Platform;
  if (!PLATFORMS.includes(platform)) return res.status(400).json({ error: '不支持的平台' });
  res.json(await probePlatform(platform, req.body.url, req.body.account || 'default'));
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
    // 真实发布默认不自动重试：重试会再传一遍几个 GB 的视频，还可能重复投稿
    retries: isDemo ? (opts.retries ?? 1) : 0,
    pauseBeforeSubmit: opts.pauseBeforeSubmit ?? false,
    pauseMs: opts.pauseMs,
    selectors: opts.selectors,
  });
  // 同一时间只允许一个发布任务（引擎是单机的，界面也是串行的）
  beginRun(targets.map(t => t.platform));
  try {
    const report = await scheduler.publish(content, targets);
    reports.set(report.id, report);
    endRun(report.succeeded, report.failed);
    res.json(report);
  } catch (e) {
    endRun(0, targets.length);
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
