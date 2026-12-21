/** 素材上限：B站不能再被一刀切的 2GB 误拦；其余平台各按各的规则 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { ALLOWED_EXT, limitError, limitFor, MEDIA_LIMITS, normalizePlatform } from '../src/media-limits.js';

const GB = 1024 ** 3;

test('B站网页端上限是 16GB，且能容纳大于 2GB 的视频', () => {
  const b = limitFor('bilibili');
  assert.equal(b.bytes, 16 * GB);
  assert.equal(b.label, '16GB');
  assert.equal(b.platformName, 'B站');
  assert.ok(3 * GB < b.bytes, '3GB 的 B站视频必须放行');
  assert.ok(2 * GB < b.bytes, '旧的 2GB 硬限制已移除');
});

test('四平台各按自己的规则，视频号界面键 channels 与引擎键 wechat 等价', () => {
  assert.equal(limitFor('douyin').bytes, 16 * GB, '抖音发布页实测 16G');
  assert.equal(limitFor('xiaohongshu').bytes, 20 * GB, '小红书发布页实测 20GB/4小时');
  assert.equal(limitFor('xiaohongshu').label, '20GB');
  assert.equal(limitFor('wechat').bytes, limitFor('channels').bytes);
  assert.equal(limitFor('wechat').bytes, 20 * GB, '视频号发布页实测 20GB');
  assert.ok(limitFor('default').bytes >= 16 * GB, '通用素材不额外卡大小');
  assert.equal(MEDIA_LIMITS.bilibili.note.includes('粉丝数≥1000'), true, '要写清 64G 解锁条件');
});

test('未知或拼错的平台参数退回最宽松档，不会导致上传不了', () => {
  assert.equal(normalizePlatform(''), 'default');
  assert.equal(normalizePlatform('BILIBILI'), 'bilibili');
  assert.equal(normalizePlatform('not-a-platform'), 'default');
  assert.equal(limitFor(undefined).bytes, limitFor('default').bytes);
});

test('环境变量可覆盖上限（B站粉丝≥1000 解锁 64G 的场景）', () => {
  const key = 'MEDIA_MAX_GB_BILIBILI';
  const old = process.env[key];
  try {
    process.env[key] = '64';
    assert.equal(limitFor('bilibili').bytes, 64 * GB);
    assert.equal(limitFor('bilibili').label, '64GB');
    assert.equal(limitFor('douyin').bytes, 16 * GB, '只影响被覆盖的那一家');
    process.env[key] = '0';
    assert.equal(limitFor('bilibili').bytes, 16 * GB, '非法值回退默认');
  } finally {
    if (old === undefined) delete process.env[key]; else process.env[key] = old;
  }
});

test('超限提示要说清是哪家的什么上限，以及去哪里核对', () => {
  const msg = limitError(limitFor('bilibili'));
  assert.match(msg, /B站/);
  assert.match(msg, /16GB/);
  assert.match(msg, /发布页|粉丝数≥1000/);
});

test('常见视频与图片格式都允许上传', () => {
  for (const ext of ['.mp4', '.mov', '.mkv', '.webm', '.jpg', '.png', '.heic']) {
    assert.equal(ALLOWED_EXT.has(ext), true, `${ext} 应被允许`);
  }
  assert.equal(ALLOWED_EXT.has('.exe'), false);
});
