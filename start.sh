#!/usr/bin/env bash
# 一稿四方 · 一键启动
# 同时启动发布引擎（含演示模拟后台）和界面，打开浏览器即可用。
set -e
ROOT="$(cd "$(dirname "$0")" && pwd)"

echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  一稿四方 · 正在启动"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

# 依赖检查
if [ ! -d "$ROOT/publisher/node_modules" ]; then
  echo "首次运行：安装发布引擎依赖…"
  npm install --prefix "$ROOT/publisher" --registry=https://registry.npmmirror.com --no-audit --no-fund
fi
if [ ! -d "$ROOT/app/node_modules" ]; then
  echo "首次运行：安装界面依赖…"
  npm install --prefix "$ROOT/app" --registry=https://registry.npmmirror.com --no-audit --no-fund
fi

# 启动发布引擎（后台）
echo "启动发布引擎 (8787) + 演示后台 (8788)…"
(cd "$ROOT/publisher" && npm run start) &
ENGINE_PID=$!

# 启动界面（后台）
echo "启动界面 (5173)…"
(cd "$ROOT/app" && npm run dev -- --host 127.0.0.1) &
UI_PID=$!

# 等引擎就绪
for i in $(seq 1 20); do
  if curl -s http://127.0.0.1:8787/api/health >/dev/null 2>&1; then break; fi
  sleep 0.5
done

echo ""
echo "✓ 已就绪"
echo "  界面：     http://127.0.0.1:5173"
echo "  发布引擎： http://127.0.0.1:8787"
echo "  演示后台： http://127.0.0.1:8788"
echo ""
echo "默认就是演示模式，不碰真实账号。关闭请按 Ctrl+C。"

# 打开浏览器（macOS）
open http://127.0.0.1:5173 2>/dev/null || true

# 捕获退出，清理后台进程
trap "kill $ENGINE_PID $UI_PID 2>/dev/null || true; echo '已停止'" EXIT
wait
