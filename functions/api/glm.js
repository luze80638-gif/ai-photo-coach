/**
 * 腾讯云 EdgeOne Pages / Cloudflare Pages 边缘函数代理：POST /api/glm
 * 作用：
 * 1. 将智谱 API Key 安全保存在云端环境变量（GLM_API_KEY）中，避免暴露在前端 JS 里
 * 2. 同源转发请求至智谱开放平台，彻底消除手机浏览器 CORS 跨域问题
 * 3. 若用户在页面设置中填写了自定义 API Key，则优先透传用户的 Authorization 头
 */

const DEFAULT_UPSTREAM_URL = 'https://open.bigmodel.cn/api/paas/v4/chat/completions'
const ALLOWED_FREE_MODELS = new Set(['glm-4v-flash', 'glm-4.6v-flash'])

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  })
}

export async function onRequestOptions() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Max-Age': '86400',
    },
  })
}

export async function onRequestPost(context) {
  const { request, env = {} } = context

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
    )
  }

  let rawBody = ''
  try {
    rawBody = await request.text()
  } catch {
    return jsonResponse({ error: { message: '无法读取请求内容' } }, 400)
  }

  // 安全白名单锁：走内置云端免费通道时，强制仅允许免费 Flash 视觉模型，100% 杜绝误调付费模型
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
        )
      }
    } catch {
      return jsonResponse({ error: { message: '请求 JSON 格式无效' } }, 400)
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
      body: rawBody,
    })

    const resText = await upstreamRes.text()
    return new Response(resText, {
      status: upstreamRes.status,
      headers: {
        'Content-Type':
          upstreamRes.headers.get('Content-Type') || 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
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
    )
  }
}
