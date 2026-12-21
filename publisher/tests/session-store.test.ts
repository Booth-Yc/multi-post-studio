import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saveSession, loadSession, hasSession, deleteSession, loginQuality, sessionHealth } from '../src/session-store.js';

test('登录态加密存储：保存后能读回，内容是原样对象', () => {
  const state = { cookies: [{ name: 'session', value: 'secret-token', domain: 'x.com' }], origins: [] };
  saveSession('douyin', state, 'test-account');
  const loaded = loadSession('douyin', 'test-account') as typeof state;
  assert.deepEqual(loaded, state);
  assert.equal(hasSession('douyin', 'test-account'), true);
});

test('不同账号的登录态互相隔离', () => {
  saveSession('bilibili', { cookies: [{ name: 'a', value: '1' }] }, 'account-a');
  saveSession('bilibili', { cookies: [{ name: 'b', value: '2' }] }, 'account-b');
  const a = loadSession('bilibili', 'account-a') as { cookies: Array<{ name: string }> };
  const b = loadSession('bilibili', 'account-b') as { cookies: Array<{ name: string }> };
  assert.equal(a.cookies[0].name, 'a');
  assert.equal(b.cookies[0].name, 'b');
});

test('删除登录态后读不到', () => {
  saveSession('wechat', { cookies: [] }, 'to-delete');
  assert.equal(hasSession('wechat', 'to-delete'), true);
  deleteSession('wechat', 'to-delete');
  assert.equal(hasSession('wechat', 'to-delete'), false);
  assert.equal(loadSession('wechat', 'to-delete'), null);
});

test('不存在的登录态返回 null 而不是抛错', () => {
  assert.equal(loadSession('xiaohongshu', 'never-existed'), null);
});

// ---- v0.3：防止"只打开登录页、没扫码"被存成已授权 ----
test('B站没扫码（空 cookie）时拒绝保存授权', () => {
  const q = loginQuality('bilibili', { cookies: [], origins: [] });
  assert.equal(q.ok, false);
  assert.match(q.reason, /扫码/);
});

test('B站有 SESSDATA + DedeUserID 才算登录成功', () => {
  const state = { cookies: [
    { name: 'SESSDATA', value: 'x', expires: -1 },
    { name: 'DedeUserID', value: '123', expires: -1 },
    { name: 'buvid3', value: 'y', expires: -1 },
  ] };
  assert.equal(loginQuality('bilibili', state).ok, true);
  assert.equal(loginQuality('bilibili', { cookies: [{ name: 'buvid3', value: 'y' }] }).ok, false);
});

test('过期凭证不算有效登录态', () => {
  const expired = { cookies: [{ name: 'SESSDATA', expires: 1 }, { name: 'DedeUserID', expires: 1 }] };
  assert.equal(loginQuality('bilibili', expired).ok, false);
  saveSession('wechat', expired, 'expired-check');
  assert.equal(sessionHealth('wechat', 'expired-check').usable, false);
  assert.equal(sessionHealth('wechat', 'expired-check').expired, true);
  deleteSession('wechat', 'expired-check');
});

test('其他平台有未过期凭证即可通过质检', () => {
  assert.equal(loginQuality('douyin', { cookies: [{ name: 'sessionid', expires: -1 }] }).ok, true);
  assert.equal(loginQuality('douyin', { cookies: [] }).ok, false);
});
