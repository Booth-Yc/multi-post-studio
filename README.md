# 一稿四方（Multi-Post Studio）

一次编辑，自动适配小红书 / 抖音 / B站 / 视频号，并**一键发布到勾选的多个平台**。跨平台桌面软件（Mac / Windows），账号登录态加密只存本机。

## 定位：一次编辑 → 多平台适配 → 一键发布

调研四个平台的官方规则后（详见 `docs/PLATFORM_RULES.md`），没有任何一个平台允许个人开发者做**无人值守**的全自动发布。所以本工具的定位是：

> 你在自己电脑上扫码授权一次，之后填一次内容、勾选要发的平台、点一下「一键发布」，程序用浏览器自动化逐个平台填表提交。账号不离开你的电脑，最后一下发布由你掌控（可设人工确认）。

v0.1 只做"适配 + 复制"，确实没省掉"分别发布"这一步。v0.2 补上了**真正的一键发布引擎**：

- **登录态本机加密**：扫码后的凭证用 AES-256-GCM 加密存本机，不上传、不经过任何服务器或 AI
- **一键多发**：勾选任意平台，串行发布，平台间随机间隔 + 失败重试 + 结果回收
- **每平台用各自适配后的文案**：小红书版发小红书、B站版发B站，不是同一份硬发
- **演示模式**：不开账号也能用本地模拟后台跑通全流程，先看效果

⚠️ 风险须知：模拟点击属灰色地带，可能触发平台限流/警告；平台页面改版会导致选择器失效需维护。工具内置频率控制降低风险，但不承诺绝对安全。详见 `publisher/README.md`。

## 技术栈

| 层 | 技术 | 为什么 |
|---|---|---|
| 桌面外壳 | Tauri 2.0 | 用系统自带浏览器内核（Mac 上是 WebKit），包小、启动快、原生质感 |
| 界面 | React 19 + TypeScript | 主流、类型安全，配合 CSS 做圆润丝滑的苹果风 |
| 构建 | Vite 8 | 快 |
| 存储 | 浏览器 localStorage | 草稿只存本机，不联网、不上传 |
| 适配引擎 | `src/adapter.ts` 纯函数 | 输入输出确定，可单测，不依赖界面 |
| 发布引擎 | `publisher/`（Node + Playwright） | 本机浏览器自动化，登录态加密，一键多发 |

## 功能（当前版本 v0.2）

- 一次编辑母版：标题、正文、话题、内容类型（图文/视频）、AI 标注、地理位置
- 母版体检：按最严标准（小红书 20 字标题 / 5 分钟视频）给出提醒
- 四平台自动适配：
  - 标题/正文按各平台上限截断
  - 话题数量与格式按平台规则处理
  - 生成发布前检查清单（B站分区不可改、抖音话题要点选、小红书 AI 标注等）
- 一键复制标题/正文/话题或全部
- 自动保存到本机，刷新不丢
- **一键发布**：勾选平台 → 本机加密登录态 → 浏览器自动化逐个发布 → 结果回收（v0.2）
- 苹果风界面：圆角、柔和阴影、丝滑过渡、支持深色模式

## 快速开始（推荐）

```bash
# 一条命令同时启动引擎 + 界面，自动打开浏览器
./start.sh
```

默认就是**演示模式**：用本地模拟后台跑通一键发布全流程，不需要账号。在界面里勾选平台点「一键发布」即可看到效果。

**桌面版（DMG 安装）双击即可用**：即使没启动发布引擎，演示模式也会自动降级成「纯本地演示」——在 App 里直接模拟发布，勾选平台点发布就能看到结果，完全不需要终端或 Node 环境。要真实发布时才需要启动引擎并授权。

真发到平台需要先授权（本人扫码）+ 校准选择器，详见 `publisher/README.md`。

## 分别启动（开发用）

```bash
cd app
npm install

# 浏览器里开发调试
npm run dev

# 跑适配引擎测试（10 个）
npm test

# 启动桌面应用开发模式（需先装 Rust）
npm run tauri:dev

# 打包桌面应用（Mac 出 .dmg，Windows 出 .msi/.exe）
npm run tauri:build
```

首次跑 Tauri 需要 Rust 工具链：`curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh`

### macOS 27+ 打包 DMG 的坑（已踩过）

macOS 27 把老命令 `hdiutil` 标为弃用，Tauri 自带的 DMG 打包脚本会失败（报 `bad regex` / `unable to proceed with final disk image creation`）。**应用本身编译是成功的，只是最后一步做安装包失败。** 遇到时手动打 DMG 即可：

```bash
# 1. 先把 .app 放进一个临时目录（关键：让镜像根目录下是完整的 .app，而不是摊平的 Contents）
STAGING=$(mktemp -d /tmp/dmg.XXXXXX)
cp -R "app/src-tauri/target/release/bundle/macos/一稿四方.app" "$STAGING/"

# 2. 用系统推荐的新命令从文件夹创建压缩镜像
diskutil image create from --format UDZO --volumeName "一稿四方" \
  "$STAGING" "app/src-tauri/target/release/bundle/dmg/一稿四方_0.2.0_aarch64.dmg"

# 3. 校验并清理
hdiutil verify "app/src-tauri/target/release/bundle/dmg/一稿四方_0.2.0_aarch64.dmg"
rm -rf "$STAGING"
```

如果打包中途失败留下挂载残留，用 `hdiutil info` 找到挂载点，再 `hdiutil detach "/Volumes/xxx" -force` 清掉。

## 项目结构

```
multi-post-studio/
├── docs/
│   └── PLATFORM_RULES.md      # 四平台规则清单（调研依据，含可信度分级）
├── releases/                  # 已打包好的桌面应用（macOS arm64）
│   ├── 一稿四方.app
│   └── 一稿四方_0.2.0_aarch64.dmg
└── app/
    ├── src/
    │   ├── adapter.ts         # 适配引擎（纯函数，核心逻辑）
    │   ├── adapter.test.ts    # 10 个单元测试
    │   ├── types.ts           # 数据类型
    │   ├── App.tsx            # 主界面
    │   ├── App.css            # 苹果风样式
    │   └── index.css          # 全局样式与主题变量
    ├── src-tauri/             # Tauri 桌面配置（Rust）
    │   ├── tauri.conf.json    # 窗口尺寸、标识符、打包配置
    │   └── icons/             # 应用图标
    └── package.json
```

## 设计原则

1. **账号登录态只存本机**，不上传任何服务器
2. **不承诺无人值守发布**，规避封号风险
3. **适配结果可预览、可手动改**，自动只做初稿
4. **规则可追溯**：每个数字都能在 `PLATFORM_RULES.md` 找到出处和可信度标记

## 后续路线

- [x] 第一步：四平台规则深挖
- [x] 第二步：内容中台原型（适配引擎 + 苹果风界面，v0.1）
- [x] 第三步：一键发布引擎（本机加密登录态 + 浏览器自动化 + 演示模式，v0.2）
- [ ] 第四步：真实平台选择器校准（需本人授权后逐个平台验证）
- [ ] 第五步：数据回收看板（四平台数据对照）
