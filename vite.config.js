import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import basicSsl from '@vitejs/plugin-basic-ssl'

export default defineConfig({
  plugins: [react(), tailwindcss(), basicSsl()],
  server: {
    host: true,
    port: 5173,
    https: true,
    proxy: {
      // 同源转发至智谱 AI 接口，避免 iPhone Safari 局域网调试时出现 CORS 跨域拦截
      '/api/glm': {
        target: 'https://open.bigmodel.cn',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/glm/, '/api/paas/v4/chat/completions'),
      },
    },
  },
})
