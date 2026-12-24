import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  // 相对路径打包，部署到 GitHub Pages 子目录（如 /multi-post-studio/）也能正确加载资源
  base: './',
  plugins: [react()],
})
