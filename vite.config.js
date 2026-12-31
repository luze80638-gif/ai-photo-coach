import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import basicSsl from '@vitejs/plugin-basic-ssl'
import { transform as transformLightningCss } from 'lightningcss'

/**
 * 展平 CSS `@layer` 块（保留原始顺序：properties → theme → base → components → utilities）
 * 解决荣耀 / 华为 / vivo / OPPO 等国产自带浏览器（Chromium < 99 内核）遇到 `@layer` 整块丢弃导致白屏无样式的问题。
 */
function unwrapCssLayers(css) {
  let out = ''
  let i = 0
  const len = css.length

  while (i < len) {
    if (css.startsWith('@layer', i)) {
      const nextChar = css[i + 6]
      if (nextChar === ' ' || nextChar === '\t' || nextChar === '\n' || nextChar === '{' || nextChar === ';') {
        let j = i + 6
        while (j < len && css[j] !== '{' && css[j] !== ';') {
          j++
        }
        // 语句形式 `@layer components;` 直接移除
        if (j < len && css[j] === ';') {
          i = j + 1
          continue
        }
        // 块形式 `@layer utilities { ... }` 剥离外壳保留内部样式
        if (j < len && css[j] === '{') {
          let depth = 1
          let k = j + 1
          while (k < len && depth > 0) {
            const ch = css[k]
            if (ch === '"' || ch === "'") {
              const quote = ch
              k++
              while (k < len && css[k] !== quote) {
                if (css[k] === '\\') k++
                k++
              }
            } else if (ch === '{') {
              depth++
            } else if (ch === '}') {
              depth--
            }
            k++
          }
          const inner = css.slice(j + 1, k - 1)
          out += unwrapCssLayers(inner)
          i = k
          continue
        }
      }
    }
    out += css[i]
    i++
  }

  return out
}

/**
 * 为老内核 Chromium (< 108) 补齐 dvh -> vh 高度兜底，并将未受支持的 `:where(.space-y-...)` 简化为普通选择器
 */
function applyLegacyCssFallbacks(css) {
  let result = css
    // 1. 补齐 height / max-height 的 dvh -> vh 回退
    .replace(/((?:max-|min-)?height\s*:\s*)(\d+(?:\.\d+)?)dvh/g, '$1$2vh;$1$2dvh')
    // 2. 移除老内核不认识的 `@supports (color:color-mix(...))` 嵌套覆盖块前的安全保底已存在，无需改动；
    //    将 Tailwind v4 的 `:where(.space-y-...)` 展平为普通类选择器，兼容 Chromium < 88
    .replace(/:where\((\.space-[xy]-[^)]+)\)/g, '$1')

  // 3. 为 Chromium < 104（不支持独立 translate 属性）追加 @supports 兜底，保证对焦框、滑块、开关位置准确
  result +=
    '\n@supports not (translate:0){.-translate-x-1\\/2,.-translate-y-1\\/2,.translate-x-0\\.5,.translate-x-5\\.5,.translate-y-0\\.5{transform:translate(var(--tw-translate-x,0),var(--tw-translate-y,0))}}'
  return result
}

function legacyBrowserCssCompatPlugin() {
  return {
    name: 'jingyu-legacy-browser-css-compat',
    enforce: 'post',
    generateBundle(_options, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type === 'asset' && file.fileName.endsWith('.css')) {
          const rawCss =
            typeof file.source === 'string'
              ? file.source
              : Buffer.from(file.source).toString('utf8')

          const unwrapped = unwrapCssLayers(rawCss)

          // 通过 LightningCSS 向下编译至 Chrome 70 / Safari 13：全面降级 oklch()、逻辑属性与前缀，通吃所有国产老内核浏览器
          const transformed = transformLightningCss({
            filename: file.fileName,
            code: Buffer.from(unwrapped, 'utf8'),
            minify: true,
            targets: {
              chrome: 70 << 16,
              android: 70 << 16,
              safari: 13 << 16,
              ios_saf: 13 << 16,
            },
          })

          file.source = applyLegacyCssFallbacks(
            Buffer.from(transformed.code).toString('utf8'),
          )
        }
      }
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), legacyBrowserCssCompatPlugin(), basicSsl()],
  build: {
    target: ['es2020', 'chrome80', 'safari14'],
    cssTarget: ['chrome80', 'safari14'],
  },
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
