/**
 * 跨端中文语音导演播报模块（Web Speech API + 国产安卓/鸿蒙 Web Audio 兜底）
 * - 监听 voiceschanged 异步预加载中文语音（修复安卓/鸿蒙首次 getVoices() 为空的问题）
 * - 针对国产精简 Google TTS 导致调用无声的机型，检测 onstart 超时后自动播放柔和 Web Audio 提示音，
 *   并通知界面给出轻提示，避免“卡死冷却期”或“完全静默无反馈”。
 */

let fallbackTimerId = null
let startWatchdogTimerId = null
let cachedVoices = []
let sharedAudioCtx = null

function refreshVoices() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
  try {
    const list = window.speechSynthesis.getVoices() || []
    if (list.length > 0) {
      cachedVoices = list
    }
  } catch {
    // 忽略异常
  }
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  refreshVoices()
  window.speechSynthesis.addEventListener?.('voiceschanged', refreshVoices)
}

function getAudioContext() {
  if (typeof window === 'undefined') return null
  const Ctor = window.AudioContext || window.webkitAudioContext
  if (!Ctor) return null
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctor()
  }
  return sharedAudioCtx
}

/**
 * 在用户点击启动按钮时同步解锁 Web Speech API 与 Web AudioContext
 */
export function unlockAudioAndSpeech() {
  try {
    const ctx = getAudioContext()
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {})
    }
  } catch {
    // 非阻塞
  }

  try {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      refreshVoices()
      window.speechSynthesis.cancel()
      const utterance = new SpeechSynthesisUtterance('')
      utterance.volume = 0
      window.speechSynthesis.speak(utterance)
    }
  } catch {
    // 非阻塞
  }
}

/**
 * 播放柔和的双音提示音（用于国产安卓/鸿蒙浏览器无 TTS 语音包时的听觉兜底）
 */
export function playSoftDirectorCue(isReady = false) {
  if (typeof document !== 'undefined' && document.hidden) return
  try {
    const ctx = getAudioContext()
    if (!ctx) return
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {})
    }

    const now = ctx.currentTime
    const freqs = isReady ? [587.33, 880] : [523.25, 659.25]

    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, now + idx * 0.11)

      gain.gain.setValueAtTime(0.001, now + idx * 0.11)
      gain.gain.exponentialRampToValueAtTime(0.12, now + idx * 0.11 + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.11 + 0.18)

      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + idx * 0.11)
      osc.stop(now + idx * 0.11 + 0.2)
    })
  } catch {
    // 非阻塞
  }
}

/**
 * 倒计时快门每秒轻滴答提示音（最后 1 秒音调略高提醒准备定格）
 */
export function playCountdownBeep(isFinal = false) {
  if (typeof document !== 'undefined' && document.hidden) return
  try {
    const ctx = getAudioContext()
    if (!ctx) return
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {})
    }

    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()

    osc.type = 'sine'
    osc.frequency.setValueAtTime(isFinal ? 987.77 : 659.25, now)

    gain.gain.setValueAtTime(0.001, now)
    gain.gain.exponentialRampToValueAtTime(0.14, now + 0.015)
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isFinal ? 0.18 : 0.11))

    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + (isFinal ? 0.2 : 0.13))
  } catch {
    // 非阻塞
  }
}

/**
 * 合成轻脆机械快门声（Web Audio 极短双脉冲滤波噪声 + 轻柔机震声，零外部音频依赖）
 */
export function playShutterSound() {
  if (typeof document !== 'undefined' && document.hidden) return
  try {
    const ctx = getAudioContext()
    if (!ctx) return
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {})
    }

    const now = ctx.currentTime
    const sampleRate = ctx.sampleRate || 44100
    const burstLen = Math.floor(sampleRate * 0.045)
    const buffer = ctx.createBuffer(1, burstLen, sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < burstLen; i++) {
      const env = Math.exp(-i / (burstLen * 0.22))
      data[i] = (Math.random() * 2 - 1) * env
    }

    // 前帘轻脆声 + 0.032s 后帘回弹声
    ;[0, 0.032].forEach((offset, idx) => {
      const src = ctx.createBufferSource()
      src.buffer = buffer

      const filter = ctx.createBiquadFilter()
      filter.type = 'bandpass'
      filter.frequency.setValueAtTime(idx === 0 ? 2200 : 1550, now + offset)
      filter.Q.setValueAtTime(1.4, now + offset)

      const gain = ctx.createGain()
      gain.gain.setValueAtTime(idx === 0 ? 0.22 : 0.15, now + offset)
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.044)

      src.connect(filter)
      filter.connect(gain)
      gain.connect(ctx.destination)
      src.start(now + offset)
    })
  } catch {
    // 非阻塞
  }
}

function clearTimers() {
  if (fallbackTimerId) {
    window.clearTimeout(fallbackTimerId)
    fallbackTimerId = null
  }
  if (startWatchdogTimerId) {
    window.clearTimeout(startWatchdogTimerId)
    startWatchdogTimerId = null
  }
}

function pickChineseVoice() {
  refreshVoices()
  const voices = cachedVoices.length
    ? cachedVoices
    : window.speechSynthesis?.getVoices?.() || []
  if (!voices.length) return null

  return (
    voices.find(
      (v) =>
        v.lang.toLowerCase() === 'zh-cn' &&
        /Tingting|Mei-Jia|Sinji|Xiaoxiao|Xiaoyi|Yunjian|Huihui|Kangkang|普通话|中文/i.test(
          v.name,
        ),
    ) ||
    voices.find((v) => v.lang.toLowerCase() === 'zh-cn') ||
    voices.find((v) => v.lang.toLowerCase().startsWith('zh')) ||
    null
  )
}

export function stopDirectorSpeech() {
  clearTimers()
  try {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
  } catch {
    // 忽略浏览器异常
  }
}

/**
 * 播报中文语音导演台词
 * @param {string} script
 * @param {{ enabled?: boolean, isReady?: boolean, onStart?: () => void, onEnd?: () => void, onFallbackCue?: () => void }} [options]
 */
export function speakDirectorScript(
  script,
  { enabled = true, isReady = false, onStart, onEnd, onFallbackCue } = {},
) {
  const cleanText = String(script || '').trim()

  if (
    !enabled ||
    !cleanText ||
    (typeof document !== 'undefined' &&
      (document.hidden || document.visibilityState !== 'visible'))
  ) {
    stopDirectorSpeech()
    onEnd?.()
    return
  }

  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    playSoftDirectorCue(isReady)
    onFallbackCue?.()
    onEnd?.()
    return
  }

  stopDirectorSpeech()

  let started = false
  let finished = false

  const finishOnce = () => {
    if (finished) return
    finished = true
    clearTimers()
    onEnd?.()
  }

  const triggerAudioFallback = () => {
    if (finished) return
    try {
      window.speechSynthesis.cancel()
    } catch {
      // ignore
    }
    playSoftDirectorCue(isReady)
    onFallbackCue?.()
    finishOnce()
  }

  try {
    const utterance = new SpeechSynthesisUtterance(cleanText)
    utterance.lang = 'zh-CN'
    utterance.rate = 1.05
    utterance.pitch = 1.0
    utterance.volume = 1.0

    const zhVoice = pickChineseVoice()
    if (zhVoice) {
      utterance.voice = zhVoice
    }

    utterance.onstart = () => {
      started = true
      if (startWatchdogTimerId) {
        window.clearTimeout(startWatchdogTimerId)
        startWatchdogTimerId = null
      }
      onStart?.()
    }
    utterance.onend = finishOnce
    utterance.onerror = () => {
      if (!started) {
        triggerAudioFallback()
      } else {
        finishOnce()
      }
    }

    // 国产安卓/鸿蒙若缺失系统 TTS 语音包，1.6 秒内不会触发 onstart，自动切柔和提示音兜底
    startWatchdogTimerId = window.setTimeout(() => {
      if (!started && !finished) {
        triggerAudioFallback()
      }
    }, 1600)

    // iOS Safari 偶发不触发 onend，按字数估算最长播报时间做安全兜底
    const maxDurationMs = Math.max(4000, cleanText.length * 380 + 2500)
    fallbackTimerId = window.setTimeout(finishOnce, maxDurationMs)

    window.speechSynthesis.speak(utterance)
  } catch {
    triggerAudioFallback()
  }
}
