# 一稿四方（Multi-Post Studio）

一次编辑，自动适配小红书 / 抖音 / B站 / 视频号四个平台的发布内容。跨平台桌面软件（Mac / Windows），账号数据只存本机。

## 定位：这是「发布工作台」，不是「自动发布机器人」

调研四个平台的官方规则后（详见 `docs/PLATFORM_RULES.md`），没有任何一个平台允许个人开发者做无人值守的全自动发布。所以本工具的定位是：

> 帮你把一次内容变成四个平台都能用的样子，给出每平台的发布前检查清单，把最后一下「发布」留给你。

这样既解决"四平台分别改很累"的真实痛点，又不踩平台红线（封号、限流、违规批量铺量）。

## 技术栈

| 层 | 技术 | 为什么 |
|---|---|---|
| 桌面外壳 | Tauri 2.0 | 用系统自带浏览器内核（Mac 上是 WebKit），包小、启动快、原生质感 |
| 界面 | React 19 + TypeScript | 主流、类型安全，配合 CSS 做圆润丝滑的苹果风 |
| 构建 | Vite 8 | 快 |
| 存储 | 浏览器 localStorage | 草稿只存本机，不联网、不上传 |
| 适配引擎 | `src/adapter.ts` 纯函数 | 输入输出确定，可单测，不依赖界面 |

## 功能（当前版本 v0.1）

- 一次编辑母版：标题、正文、话题、内容类型（图文/视频）、AI 标注、地理位置
- 母版体检：按最严标准（小红书 20 字标题 / 5 分钟视频）给出提醒
- 四平台自动适配：
  - 标题/正文按各平台上限截断
  - 话题数量与格式按平台规则处理
  - 生成发布前检查清单（B站分区不可改、抖音话题要点选、小红书 AI 标注等）
- 一键复制标题/正文/话题或全部
- 自动保存到本机，刷新不丢
- 苹果风界面：圆角、柔和阴影、丝滑过渡、支持深色模式

## 运行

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
  "$STAGING" "app/src-tauri/target/release/bundle/dmg/一稿四方_0.1.0_aarch64.dmg"

# 3. 校验并清理
hdiutil verify "app/src-tauri/target/release/bundle/dmg/一稿四方_0.1.0_aarch64.dmg"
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
│   └── 一稿四方_0.1.0_aarch64.dmg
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

- [x] 第一步：四平台规则深挖（已完成）
- [x] 第二步：内容中台原型（适配引擎 + 苹果风界面，已完成 v0.1）
- [ ] 第三步：发布通道（B站官方接口 → 抖音 → 小红书 → 视频号半自动）
- [ ] 第四步：数据回收看板（四平台数据对照）
