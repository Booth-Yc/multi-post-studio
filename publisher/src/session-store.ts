/**
 * 登录态本机加密存储。
 *
 * 安全承诺：
 * - 账号密码/扫码凭证只在本机产生，不上传、不经过任何服务器、不经过 AI。
 * - 磁盘上存的是 AES-256-GCM 加密后的 storageState，没有密钥打不开。
 * - 密钥文件权限设为 600（只有当前用户可读），存在用户主目录的隐藏文件夹。
 *
 * 注意：这是"本机加密"，防的是别人直接拷走文件。若要防同一台电脑上其他程序读取，
 * 生产环境应改用系统钥匙串（macOS Keychain / Windows Credential Manager）。README 有说明。
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Platform, SessionEnvelope } from './types.js';

const HOME_DIR = path.join(os.homedir(), '.multi-post-studio');
const KEY_FILE = path.join(HOME_DIR, 'master.key');
const SESSION_DIR = path.join(HOME_DIR, 'sessions');

function ensureDirs() {
  fs.mkdirSync(SESSION_DIR, { recursive: true, mode: 0o700 });
}

/** 获取或创建本机主密钥（32 字节），文件权限 600 */
export function getOrCreateKey(): Buffer {
  ensureDirs();
  if (fs.existsSync(KEY_FILE)) {
    const b64 = fs.readFileSync(KEY_FILE, 'utf8').trim();
    return Buffer.from(b64, 'base64');
  }
  const key = crypto.randomBytes(32);
  fs.writeFileSync(KEY_FILE, key.toString('base64'), { mode: 0o600 });
  return key;
}

/** 平台+账号 → 会话文件名 */
function sessionPath(platform: Platform, account: string): string {
  const safe = account.replace(/[^a-zA-Z0-9_\-\u4e00-\u9fa5]/g, '_') || 'default';
  return path.join(SESSION_DIR, `${platform}.${safe}.enc.json`);
}

/** 加密并保存登录态 */
export function saveSession(platform: Platform, storageState: unknown, account = 'default'): SessionEnvelope {
  const key = getOrCreateKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = JSON.stringify(storageState);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const envelope: SessionEnvelope = {
    platform,
    account,
    createdAt: new Date().toISOString(),
    ciphertext: ciphertext.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
  };
  fs.writeFileSync(sessionPath(platform, account), JSON.stringify(envelope, null, 2), { mode: 0o600 });
  return envelope;
}

/** 读取并解密登录态；文件不存在或篡改返回 null */
export function loadSession(platform: Platform, account = 'default'): unknown | null {
  const file = sessionPath(platform, account);
  if (!fs.existsSync(file)) return null;
  try {
    const key = getOrCreateKey();
    const env = JSON.parse(fs.readFileSync(file, 'utf8')) as SessionEnvelope;
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(env.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(env.authTag, 'base64'));
    const plain = Buffer.concat([
      decipher.update(Buffer.from(env.ciphertext, 'base64')),
      decipher.final(),
    ]);
    return JSON.parse(plain.toString('utf8'));
  } catch {
    // 密钥不匹配或文件被篡改——当作没有登录态，绝不泄露原始内容
    return null;
  }
}

/** 某平台是否已有登录态 */
export function hasSession(platform: Platform, account = 'default'): boolean {
  return loadSession(platform, account) !== null;
}

/** 删除某平台登录态 */
export function deleteSession(platform: Platform, account = 'default'): boolean {
  const file = sessionPath(platform, account);
  if (!fs.existsSync(file)) return false;
  fs.unlinkSync(file);
  return true;
}

/** 列出所有已授权的平台 */
export function listSessions(): Array<{ platform: Platform; account: string; createdAt: string }> {
  ensureDirs();
  if (!fs.existsSync(SESSION_DIR)) return [];
  return fs.readdirSync(SESSION_DIR)
    .filter(f => f.endsWith('.enc.json'))
    .map(f => {
      try {
        const env = JSON.parse(fs.readFileSync(path.join(SESSION_DIR, f), 'utf8')) as SessionEnvelope;
        return { platform: env.platform, account: env.account, createdAt: env.createdAt };
      } catch {
        return null;
      }
    })
    .filter((x): x is { platform: Platform; account: string; createdAt: string } => x !== null);
}

/**
 * 本机登录态"健康检查"：只看加密文件里的 cookie 数量与是否过期，不联网、不碰平台。
 * 用来区分"本机存了文件"和"这个登录态真的还能用"——测试造的空会话不会被误当成已授权。
 */
export function sessionHealth(platform: Platform, account = 'default') {
  const state = loadSession(platform, account) as { cookies?: Array<{ domain?: string; expires?: number }> } | null;
  const cookies = Array.isArray(state?.cookies) ? state!.cookies! : [];
  const now = Date.now() / 1000;
  const valid = cookies.filter(c => !c.expires || c.expires < 0 || c.expires > now);
  return {
    cookieCount: cookies.length,
    validCount: valid.length,
    expired: cookies.length > 0 && valid.length === 0,
    usable: valid.length > 0,
  };
}

/**
 * 保存授权前的质检：判断浏览器里是不是真的登录成功了。
 * B站 认 SESSDATA / DedeUserID 这两个登录凭证（网站存在浏览器里的小票，叫 cookie）；
 * 没有它们就说明只是打开了登录页、还没扫码成功，绝不能存成"已授权"。
 */
export function loginQuality(platform: Platform, state: unknown): { ok: boolean; reason: string; cookieCount: number } {
  const cookies = (state as { cookies?: Array<{ name?: string; expires?: number }> } | null)?.cookies;
  const list = Array.isArray(cookies) ? cookies : [];
  const now = Date.now() / 1000;
  const live = list.filter(c => !c.expires || c.expires < 0 || c.expires > now);
  const names = new Set(live.map(c => c.name));
  if (platform === 'bilibili') {
    const ok = names.has('SESSDATA') && names.has('DedeUserID');
    return {
      ok,
      reason: ok ? 'B站登录凭证有效' : '还没检测到 B站 登录成功。请在弹出的窗口里用 B站 App 扫码（二维码失效就点一下刷新），看到进入创作中心后再点保存。',
      cookieCount: list.length,
    };
  }
  const ok = live.length > 0;
  return {
    ok,
    reason: ok ? '检测到有效登录凭证' : '还没检测到登录成功，请先在弹出的窗口里完成扫码/登录再点保存。',
    cookieCount: list.length,
  };
}

/** 存储目录位置（供界面显示，证明文件在本机） */
export function storageInfo() {
  return { dir: SESSION_DIR, keyFile: KEY_FILE };
}
