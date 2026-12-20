/**
 * 端到端验证：用本地模拟后台跑通"一键发布"全链路。
 * 勾选 3 个平台（抖音/小红书/视频号）→ 一键发布 → 核对模拟后台收到的记录。
 * 图文、视频各测一次。不需要任何真实账号。
 */
import { createServer, type Server } from 'node:http';
import { createMockApp, records } from '../mock/server.js';
import { PublishScheduler } from './scheduler.js';
import type { PostContent } from './types.js';

function startMock(): Promise<{ server: Server; port: number }> {
  return new Promise(resolve => {
    const app = createMockApp();
    const server = createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      resolve({ server, port });
    });
  });
}

async function main() {
  const { server, port } = await startMock();
  const base = `http://127.0.0.1:${port}`;
  console.log(`模拟后台已启动: ${base}`);

  const scheduler = new PublishScheduler({
    mockBaseUrl: base,
    headless: true,
    jitterMs: [200, 400],
    retries: 0,
  });

  const targets = [
    { platform: 'douyin' as const },
    { platform: 'xiaohongshu' as const },
    { platform: 'wechat' as const },
  ];

  // ---- 用例 1：图文 ----
  const imagePost: PostContent = {
    title: '3个动作，让桌面整洁到不想收拾',
    body: '桌面乱不是懒，是收纳方法没选对。\n1. 所有东西先清空\n2. 每类物品固定一个家\n3. 每天睡前2分钟复位',
    tags: ['收纳整理', '桌面改造', '生活技巧'],
    media: [],
    kind: 'image',
  };
  console.log('\n=== 用例1：图文，勾选 抖音/小红书/视频号 ===');
  const progress: string[] = [];
  const report1 = await scheduler.publish(imagePost, targets, r => {
    progress.push(`${r.platform}:${r.ok ? '成功' : '失败'}`);
  });
  console.log('发布进度:', progress.join(' → '));
  console.log('成功数:', report1.succeeded, '/ 总数:', report1.results.length);
  console.log('结果链接回收:', report1.results.map(r => r.url || '-').join(' | '));

  // ---- 用例 2：视频 ----
  const videoPost: PostContent = {
    title: '30秒看完我的桌面改造',
    body: '从乱到整洁，只用了3个动作。',
    tags: ['桌面改造', '效率提升'],
    media: [],
    kind: 'video',
  };
  console.log('\n=== 用例2：视频，勾选 抖音/B站 ===');
  const report2 = await scheduler.publish(videoPost, [
    { platform: 'douyin' }, { platform: 'bilibili' },
  ]);
  console.log('成功数:', report2.succeeded, '/ 总数:', report2.results.length);

  // ---- 核对模拟后台记录 ----
  console.log('\n=== 模拟后台收到的记录核对 ===');
  const byPlatform = records.reduce<Record<string, number>>((acc, r) => {
    const p = String(r.platform);
    acc[p] = (acc[p] || 0) + 1;
    return acc;
  }, {});
  console.log('各平台记录数:', JSON.stringify(byPlatform));
  const sample = records[0] as Record<string, unknown> | undefined;
  console.log('首条记录内容:', sample ? JSON.stringify({
    platform: sample.platform, title: sample.title, tags: sample.tags,
  }) : '无');

  // ---- 断言 ----
  const ok1 = report1.succeeded === 3;
  const ok2 = report2.succeeded === 2;
  const recordsOk = records.length === 5 && byPlatform['douyin'] === 2;
  const contentOk = !!sample && String(sample.title).includes('桌面');

  console.log('\n=== 验证结论 ===');
  console.log('图文一键发3平台:', ok1 ? '通过' : '失败');
  console.log('视频一键发2平台:', ok2 ? '通过' : '失败');
  console.log('后台记录回收(5条/抖音2条):', recordsOk ? '通过' : '失败');
  console.log('内容正确送达:', contentOk ? '通过' : '失败');

  await new Promise<void>(resolve => server.close(() => resolve()));
  if (!(ok1 && ok2 && recordsOk && contentOk)) process.exit(1);
}

main().catch(e => { console.error('验证失败:', e); process.exit(1); });
