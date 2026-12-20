import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saveSession, loadSession, hasSession, deleteSession } from '../src/session-store.js';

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
