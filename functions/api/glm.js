/**
 * Cloudflare Pages / EdgeOne Pages 边缘函数代理：POST /api/glm
 * 作用：
 * 1. 将智谱 API Key 安全保存在云端环境变量（GLM_API_KEY）中，避免暴露在前端 JS 里
 * 2. 同源转发请求至智谱开放平台，彻底消除手机浏览器 CORS 跨域问题
 * 3. 公开发布防盗刷 4 重防护：同源 Origin/Referer 校验、请求体积上限（512 KB）、
 *    免费 Flash 模型白名单与参数锁定、轻量单 IP 频控与友好 429 排队提示
 * 4. 若用户在页面设置中填写了自定义 API Key，则优先透传用户的 Authorization 头
 */

const DEFAULT_UPSTREAM_URL = 'https://open.bigmodel.cn/api/paas/v4/chat/completions'
const ALLOWED_FREE_MODELS = new Set(['glm-4v-flash', 'glm-4.6v-flash'])
const MAX_BODY_BYTES = 512 * 1024
const RATE_LIMIT_WINDOW_MS = 60 * 1000
const RATE_LIMIT_MAX_REQUESTS = 25

const FRIENDLY_429_MESSAGE =
  '当前体验人数较多，免费 AI 通道排队中，请稍等 3 秒再试（或在设置中填入个人免费智谱 Key 独享通道）'

// 轻量单实例内存限流桶（Cloudflare Worker 实例复用期间生效，配合上游限流双保险）
const ipRateBuckets = new Map()

function isAllowedOrigin(originStr, requestUrl) {
  if (!originStr) return false
  try {
    const parsed = new URL(originStr)
    if (parsed.origin === requestUrl.origin) return true
    const host = parsed.hostname.toLowerCase()
    if (host === 'ai-photo-coach-3d8.pages.dev' || host.endsWith('.ai-photo-coach-3d8.pages.dev')) {
      return true
    }
    if (host === 'localhost' || host === '127.0.0.1') {
      return true
    }
    return false
  } catch {
    return false
  }
}

function verifySameOriginRequest(request, requestUrl) {
  const origin = (request.headers.get('Origin') || '').trim()
  const referer = (request.headers.get('Referer') || '').trim()
  const secFetchSite = (request.headers.get('Sec-Fetch-Site') || '').trim().toLowerCase()

  if (origin) {
    return { ok: isAllowedOrigin(origin, requestUrl), matchedOrigin: origin }
  }
  if (referer) {
    try {
      const refOrigin = new URL(referer).origin
      return { ok: isAllowedOrigin(refOrigin, requestUrl), matchedOrigin: refOrigin }
    } catch {
      return { ok: false, matchedOrigin: '' }
    }
  }
  // 极少数隐私浏览器同时剥离 Origin/Referer 时，仅放行明确标记为同源的浏览请求
  if (secFetchSite === 'same-origin') {
    return { ok: true, matchedOrigin: requestUrl.origin }
  }
  return { ok: false, matchedOrigin: '' }
}

function checkRateLimit(clientIp) {
  if (!clientIp) return true
  const now = Date.now()
  if (ipRateBuckets.size > 500) {
    for (const [key, entry] of ipRateBuckets.entries()) {
      if (now >= entry.resetAt) ipRateBuckets.delete(key)
    }
  }
  const existing = ipRateBuckets.get(clientIp)
  if (!existing || now >= existing.resetAt) {
    ipRateBuckets.set(clientIp, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS })
    return true
  }
  existing.count += 1
  return existing.count <= RATE_LIMIT_MAX_REQUESTS
}

function buildCorsHeaders(matchedOrigin) {
  if (!matchedOrigin) return {}
  return {
    'Access-Control-Allow-Origin': matchedOrigin,
    Vary: 'Origin',
  }
}

function jsonResponse(payload, status = 200, matchedOrigin = '') {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...buildCorsHeaders(matchedOrigin),
    },
  })
}

export async function onRequestOptions(context) {
  const { request } = context
  const requestUrl = new URL(request.url)
  const origin = (request.headers.get('Origin') || '').trim()
  if (!isAllowedOrigin(origin, requestUrl)) {
    return new Response(null, { status: 403 })
  }
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': origin,
      Vary: 'Origin',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Max-Age': '86400',
    },
  })
}

export async function onRequestPost(context) {
  const { request, env = {} } = context
  const requestUrl = new URL(request.url)

  // 防护 1：同源 Origin / Referer 校验（拦截外站跨域与无来源脚本盗刷）
  const originCheck = verifySameOriginRequest(request, requestUrl)
  if (!originCheck.ok) {
    return jsonResponse(
      { error: { message: '拒绝跨站或非法来源调用，请通过官方网页正常使用。' } },
      403,
    )
  }

  // 防护 2：请求体积限制（拦截异常超大请求包）
  const declaredLen = Number(request.headers.get('Content-Length') || 0)
  if (Number.isFinite(declaredLen) && declaredLen > MAX_BODY_BYTES) {
    return jsonResponse(
      { error: { message: '请求图像体积超出安全上限，请重试。' } },
      413,
      originCheck.matchedOrigin,
    )
  }

  const incomingAuth = (request.headers.get('Authorization') || '').trim()
  const serverKey = (env.GLM_API_KEY || env.VITE_API_KEY || '').trim()
  const usingCustomUserKey =
    incomingAuth && incomingAuth.toLowerCase().startsWith('bearer ') && incomingAuth.length > 10

  const authHeader = usingCustomUserKey
    ? incomingAuth
    : serverKey
      ? `Bearer ${serverKey}`
      : ''

  if (!authHeader) {
    return jsonResponse(
      {
        error: {
          message:
            '服务端未配置 GLM_API_KEY，请在 Cloudflare Pages 环境变量或页面设置中填入智谱 API Key。',
        },
      },
      401,
      originCheck.matchedOrigin,
    )
  }

  // 防护 3：内置免费通道轻量单 IP 频控
  if (!usingCustomUserKey) {
    const clientIp =
      (request.headers.get('CF-Connecting-IP') || '').trim() ||
      (request.headers.get('X-Forwarded-For') || '').split(',')[0].trim()
    if (!checkRateLimit(clientIp)) {
      return jsonResponse(
        { error: { message: FRIENDLY_429_MESSAGE } },
        429,
        originCheck.matchedOrigin,
      )
    }
  }

  let rawBody = ''
  try {
    rawBody = await request.text()
  } catch {
    return jsonResponse(
      { error: { message: '无法读取请求内容' } },
      400,
      originCheck.matchedOrigin,
    )
  }

  if (rawBody.length > MAX_BODY_BYTES) {
    return jsonResponse(
      { error: { message: '请求图像体积超出安全上限，请重试。' } },
      413,
      originCheck.matchedOrigin,
    )
  }

  let forwardBody = rawBody

  // 防护 4：安全白名单锁 + 参数收敛（走内置免费通道时仅放行免费 Flash 视觉模型并锁定输出长度）
  if (!usingCustomUserKey) {
    try {
      const parsedBody = JSON.parse(rawBody)
      const requestedModel = String(parsedBody?.model || '').trim()
      if (!ALLOWED_FREE_MODELS.has(requestedModel)) {
        return jsonResponse(
          {
            error: {
              message:
                '内置免费服务仅开放免费 Flash 视觉模型（glm-4.6v-flash / glm-4v-flash）；如需调用其他模型请在设置中填写个人 API Key。',
            },
          },
          403,
          originCheck.matchedOrigin,
        )
      }

      if (!Array.isArray(parsedBody?.messages) || parsedBody.messages.length === 0 || parsedBody.messages.length > 3) {
        return jsonResponse(
          { error: { message: '请求消息格式不符合安全规范' } },
          400,
          originCheck.matchedOrigin,
        )
      }

      const rawMaxTokens = Number(parsedBody?.max_tokens)
      parsedBody.max_tokens = Number.isFinite(rawMaxTokens)
        ? Math.min(400, Math.max(64, Math.round(rawMaxTokens)))
        : 360
      parsedBody.stream = false
      forwardBody = JSON.stringify(parsedBody)
    } catch {
      return jsonResponse(
        { error: { message: '请求 JSON 格式无效' } },
        400,
        originCheck.matchedOrigin,
      )
    }
  }

  const upstreamUrl = (env.GLM_API_URL || DEFAULT_UPSTREAM_URL).trim()

  try {
    const upstreamRes = await fetch(upstreamUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: authHeader,
      },
      body: forwardBody,
    })

    if (upstreamRes.status === 429 && !usingCustomUserKey) {
      return jsonResponse(
        { error: { message: FRIENDLY_429_MESSAGE } },
        429,
        originCheck.matchedOrigin,
      )
    }

    const resText = await upstreamRes.text()
    return new Response(resText, {
      status: upstreamRes.status,
      headers: {
        'Content-Type':
          upstreamRes.headers.get('Content-Type') || 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        ...buildCorsHeaders(originCheck.matchedOrigin),
      },
    })
  } catch (err) {
    return jsonResponse(
      {
        error: {
          message: err?.message || '边缘代理连接智谱接口失败，请稍后重试',
        },
      },
      502,
      originCheck.matchedOrigin,
    )
  }
}
