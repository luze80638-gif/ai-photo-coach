/**
 * 内置 7 款人像滤镜 + 自定义调色滤镜持久化 + 统一预览/Canvas 渲染引擎（v1.8.0）
 * 保证实时取景预览、高清拍照成片、对比图与拍后无损换滤镜 100% 色彩一致。
 */

const CUSTOM_FILTERS_KEY = 'ai_photo_coach_custom_filters_v1'
const ACTIVE_FILTER_KEY = 'ai_photo_coach_active_filter_v1'
const FILTER_INTENSITY_KEY = 'ai_photo_coach_filter_intensity_v1'

export const TINT_PRESETS = [
  { id: 'none', label: '无叠色', tint: null },
  {
    id: 'airy_blue',
    label: '清透蓝',
    tint: { color: 'rgba(210, 236, 255, 0.14)', blend: 'screen' },
  },
  {
    id: 'warm_amber',
    label: '落日金',
    tint: { color: 'rgba(255, 154, 86, 0.18)', blend: 'soft-light' },
  },
  {
    id: 'film_cream',
    label: '奶油复古',
    tint: { color: 'rgba(255, 198, 130, 0.14)', blend: 'soft-light' },
  },
  {
    id: 'cool_ice',
    label: '冷白调',
    tint: { color: 'rgba(180, 215, 255, 0.16)', blend: 'soft-light' },
  },
  {
    id: 'mint_fuji',
    label: '富士青绿',
    tint: { color: 'rgba(130, 224, 210, 0.12)', blend: 'soft-light' },
  },
  {
    id: 'peach_pink',
    label: '柔粉气色',
    tint: { color: 'rgba(255, 182, 193, 0.16)', blend: 'soft-light' },
  },
]

export const BUILTIN_FILTERS = [
  {
    id: 'original',
    name: '原图',
    isCustom: false,
    css: { brightness: 1, contrast: 1, saturate: 1, sepia: 0, hueRotate: 0, grayscale: 0 },
    tintId: 'none',
    tint: null,
    vignette: 0,
  },
  {
    id: 'japanese_airy',
    name: '清透日系',
    isCustom: false,
    css: { brightness: 1.08, contrast: 0.92, saturate: 0.88, sepia: 0.04, hueRotate: -2, grayscale: 0 },
    tintId: 'airy_blue',
    tint: { color: 'rgba(210, 236, 255, 0.14)', blend: 'screen' },
    vignette: 0,
  },
  {
    id: 'kodak_film',
    name: '胶片复古',
    isCustom: false,
    css: { brightness: 1.02, contrast: 1.06, saturate: 0.9, sepia: 0.22, hueRotate: -4, grayscale: 0 },
    tintId: 'film_cream',
    tint: { color: 'rgba(255, 198, 130, 0.14)', blend: 'soft-light' },
    vignette: 0.24,
  },
  {
    id: 'cool_fair',
    name: '冷白去黄',
    isCustom: false,
    css: { brightness: 1.06, contrast: 1.02, saturate: 0.94, sepia: 0, hueRotate: -8, grayscale: 0 },
    tintId: 'cool_ice',
    tint: { color: 'rgba(180, 215, 255, 0.16)', blend: 'soft-light' },
    vignette: 0,
  },
  {
    id: 'sunset_warm',
    name: '落日暖阳',
    isCustom: false,
    css: { brightness: 1.04, contrast: 1.04, saturate: 1.14, sepia: 0.18, hueRotate: -6, grayscale: 0 },
    tintId: 'warm_amber',
    tint: { color: 'rgba(255, 154, 86, 0.18)', blend: 'soft-light' },
    vignette: 0.14,
  },
  {
    id: 'fuji_fresh',
    name: '富士清新',
    isCustom: false,
    css: { brightness: 1.02, contrast: 1.09, saturate: 1.08, sepia: 0.05, hueRotate: 4, grayscale: 0 },
    tintId: 'mint_fuji',
    tint: { color: 'rgba(130, 224, 210, 0.12)', blend: 'soft-light' },
    vignette: 0.1,
  },
  {
    id: 'editorial_bw',
    name: '质感黑白',
    isCustom: false,
    css: { brightness: 1.03, contrast: 1.24, saturate: 0, sepia: 0.04, hueRotate: 0, grayscale: 1 },
    tintId: 'none',
    tint: null,
    vignette: 0.28,
  },
]

export function getTintById(tintId) {
  return TINT_PRESETS.find((t) => t.id === tintId)?.tint || null
}

function sanitizeFilterEntry(raw) {
  if (!raw || typeof raw !== 'object' || !raw.id || !raw.name) return null
  const c = raw.css || {}
  const tintId = typeof raw.tintId === 'string' ? raw.tintId : 'none'
  return {
    id: String(raw.id),
    name: String(raw.name).slice(0, 12),
    isCustom: true,
    css: {
      brightness: Number.isFinite(Number(c.brightness)) ? Number(c.brightness) : 1,
      contrast: Number.isFinite(Number(c.contrast)) ? Number(c.contrast) : 1,
      saturate: Number.isFinite(Number(c.saturate)) ? Number(c.saturate) : 1,
      sepia: Number.isFinite(Number(c.sepia)) ? Number(c.sepia) : 0,
      hueRotate: Number.isFinite(Number(c.hueRotate)) ? Number(c.hueRotate) : 0,
      grayscale: Number.isFinite(Number(c.grayscale)) ? Number(c.grayscale) : 0,
    },
    tintId,
    tint: getTintById(tintId),
    vignette: Number.isFinite(Number(raw.vignette))
      ? Math.min(0.45, Math.max(0, Number(raw.vignette)))
      : 0,
  }
}

export function loadCustomFilters() {
  try {
    const raw = window.localStorage.getItem(CUSTOM_FILTERS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.map(sanitizeFilterEntry).filter(Boolean)
  } catch {
    return []
  }
}

export function saveCustomFilters(list) {
  const clean = (Array.isArray(list) ? list : [])
    .map(sanitizeFilterEntry)
    .filter(Boolean)
  try {
    window.localStorage.setItem(CUSTOM_FILTERS_KEY, JSON.stringify(clean))
  } catch {
    // ignore
  }
  return clean
}

export function loadActiveFilterId() {
  try {
    return window.localStorage.getItem(ACTIVE_FILTER_KEY) || 'original'
  } catch {
    return 'original'
  }
}

export function saveActiveFilterId(id) {
  const val = id || 'original'
  try {
    window.localStorage.setItem(ACTIVE_FILTER_KEY, val)
  } catch {
    // ignore
  }
  return val
}

export function loadFilterIntensity() {
  try {
    const raw = Number(window.localStorage.getItem(FILTER_INTENSITY_KEY))
    if (Number.isFinite(raw) && raw >= 0 && raw <= 1) return raw
  } catch {
    // ignore
  }
  return 1
}

export function saveFilterIntensity(val) {
  const clamped = Math.min(1, Math.max(0, Number(val) || 0))
  try {
    window.localStorage.setItem(FILTER_INTENSITY_KEY, String(clamped))
  } catch {
    // ignore
  }
  return clamped
}

function lerp(a, b, t) {
  return a + (b - a) * t
}

export function isFilterActive(filterDef, intensity = 1) {
  return Boolean(filterDef && filterDef.id !== 'original' && intensity > 0.005)
}

/**
 * 构建组合后的 CSS filter 字符串（可无缝叠加小太阳曝光 extraBrightness）
 */
export function buildCssFilterString(filterDef, intensity = 1, extraBrightness = 1) {
  const t = filterDef && filterDef.id !== 'original'
    ? Math.min(1, Math.max(0, Number(intensity) || 0))
    : 0
  const extraB = Number(extraBrightness) || 1

  if (t <= 0.005) {
    return extraB !== 1 ? `brightness(${extraB.toFixed(3)})` : 'none'
  }

  const c = filterDef.css || {}
  const b = (lerp(1, c.brightness ?? 1, t) * extraB).toFixed(3)
  const ct = lerp(1, c.contrast ?? 1, t).toFixed(3)
  const s = lerp(1, c.saturate ?? 1, t).toFixed(3)
  const sep = lerp(0, c.sepia ?? 0, t).toFixed(3)
  const hue = lerp(0, c.hueRotate ?? 0, t).toFixed(1)
  const gs = lerp(0, c.grayscale ?? 0, t).toFixed(3)

  return `brightness(${b}) contrast(${ct}) saturate(${s}) sepia(${sep}) hue-rotate(${hue}deg) grayscale(${gs})`
}

/**
 * 在 Canvas 2D 上叠加氛围叠色层与电影暗角（确保导出成片与取景预览一致）
 */
export function applyFilterOverlaysToCanvas(ctx, w, h, filterDef, intensity = 1) {
  if (!ctx || !isFilterActive(filterDef, intensity)) return
  const t = Math.min(1, Math.max(0, Number(intensity) || 0))

  if (filterDef.tint) {
    ctx.save()
    ctx.globalAlpha = t
    ctx.globalCompositeOperation = filterDef.tint.blend || 'soft-light'
    ctx.fillStyle = filterDef.tint.color
    ctx.fillRect(0, 0, w, h)
    ctx.restore()
  }

  if (filterDef.vignette > 0) {
    ctx.save()
    const vig = ctx.createRadialGradient(
      w / 2,
      h / 2,
      Math.min(w, h) * 0.34,
      w / 2,
      h / 2,
      Math.max(w, h) * 0.72,
    )
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)')
    vig.addColorStop(1, `rgba(0, 0, 0, ${(filterDef.vignette * t).toFixed(3)})`)
    ctx.fillStyle = vig
    ctx.fillRect(0, 0, w, h)
    ctx.restore()
  }
}

/**
 * 拍后无损重渲染：在无滤镜原始底片上套用任意内置/自定义滤镜与强度，输出高清 JPEG DataURL
 */
export function renderFilteredImageFromUrl(
  sourceUrl,
  filterDef,
  intensity = 1,
  maxLongSide = 2200,
) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      try {
        const srcW = img.naturalWidth
        const srcH = img.naturalHeight
        const scale = Math.min(1, maxLongSide / Math.max(srcW, srcH))
        const outW = Math.max(1, Math.round(srcW * scale))
        const outH = Math.max(1, Math.round(srcH * scale))

        const canvas = document.createElement('canvas')
        canvas.width = outW
        canvas.height = outH
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          reject(new Error('无法初始化后期画布'))
          return
        }

        const cssFilter = buildCssFilterString(filterDef, intensity, 1)
        if (cssFilter !== 'none' && 'filter' in ctx) {
          ctx.filter = cssFilter
        }
        ctx.drawImage(img, 0, 0, outW, outH)
        if ('filter' in ctx) {
          ctx.filter = 'none'
        }

        applyFilterOverlaysToCanvas(ctx, outW, outH, filterDef, intensity)
        resolve(canvas.toDataURL('image/jpeg', 0.94))
      } catch (err) {
        reject(err)
      }
    }
    img.onerror = () => reject(new Error('无法读取原始底片'))
    img.src = sourceUrl
  })
}
