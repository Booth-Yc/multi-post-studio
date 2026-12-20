# 一键发布引擎（one-post-publisher）

一稿四方v0.2 的核心：**在你自己的电脑上，用浏览器自动化把一篇内容发到多个平台**。登录态加密只存本机，不上传、不经过任何服务器或 AI。

## 安全与合规边界（先读这段）

| 事项 | 说明 |
|---|---|
| 账号密码 | **绝不外给**。你在本机打开的浏览器里自己扫码登录，程序只保存登录后的临时凭证 |
| 登录态存储 | AES-256-GCM 加密，密钥文件权限 600，存在 `~/.multi-post-studio/`。生产环境应改接系统钥匙串（macOS Keychain / Windows 凭据管理器） |
| 是否联网上传 | 否。引擎只监听 `127.0.0.1`，数据不出本机 |
| 风险 | 模拟点击属灰色地带，可能触发平台限流/警告；平台页面改版会导致选择器失效，需要维护 |
| 频率控制 | 平台之间随机间隔（默认 1.5–3.5 秒）、失败重试、串行发布，降低被判自动化的概率 |

## 演示模式（无需账号，先看效果）

```bash
# 装依赖（国内镜像）
npm install --registry=https://registry.npmmirror.com

# 启动引擎（8787）+ 演示后台（8788）
npm run start

# 界面里打开"演示模式"，勾选平台，点一键发布
# 引擎会用本地模拟后台跑完整流程，结果列表显示"模拟发布成功"
```

端到端验证（命令行，不需要界面）：
```bash
npm test     # 加密存储单元测试
npm run verify  # 一键发布全链路：图文发3平台 + 视频发2平台，核对结果
```

## 真实平台落地（需要你本人授权，我无法代做）

演示模式用的是本地模拟页。要真发到平台，按下面步骤：

**1. 授权登录**（每个平台一次）
```
POST /api/login/start  { "platform": "douyin" }
```
引擎会打开一个**有头浏览器**，你在里面扫码/登录。登录完成后：
```
POST /api/login/save   { "platform": "douyin" }
```
登录态加密存到本机。之后就不用再登录了（除非过期）。

**2. 校准选择器**（关键，平台改版后必做）
每个平台的发布页结构不同，且会变。选择器集中在 `src/adapters/base.ts` 的 `DEFAULT_SELECTORS`。
用浏览器开发者工具（F12）查看真实发布页的元素，把选择器改成对应值。可通过 `/api/publish` 的 `options.selectors` 临时覆盖，不用改代码。

**3. 先小批量试**
第一次务必只勾 1 个平台、发 1 条测试内容，确认成功后再加量。真发布时建议把 `pauseBeforeSubmit` 设为 true——程序填好内容后暂停，你人工确认无误再点发布。

**4. 一键发布**
```
POST /api/publish
{
  "content": { "title": "...", "body": "...", "tags": [...], "media": ["本地路径"], "kind": "image" },
  "targets": [
    { "platform": "douyin", "content": { ...抖音适配后的文案... } },
    { "platform": "xiaohongshu", "content": { ...小红书适配后的文案... } }
  ],
  "options": { "headless": false, "pauseBeforeSubmit": true }
}
```

## API 一览

| 接口 | 作用 |
|---|---|
| `GET /api/health` | 健康检查 |
| `GET /api/status` | 各平台授权状态 + 存储位置 |
| `POST /api/login/start` | 打开登录页（有头浏览器，本人扫码） |
| `POST /api/login/save` | 保存登录态到本机加密存储 |
| `POST /api/logout` | 删除某平台登录态 |
| `POST /api/publish` | 一键发布（支持每平台独立文案） |
| `GET /api/report/:id` | 查询发布结果 |

## 架构

```
界面(React) ──HTTP──> 引擎(index.ts)
                        ├─ session-store.ts   登录态 AES-256-GCM 加密
                        ├─ scheduler.ts       串行调度 + 随机间隔 + 重试 + 结果回收
                        └─ adapters/          四平台发布适配器（选择器可覆盖）
```

`mock/server.ts` 是四个本地模拟发布页，仅供演示和端到端验证，不碰真实平台。
