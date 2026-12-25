import { GoogleGenAI } from '@google/genai'

const SYSTEM_PROMPT =
    'Bạn là chuyên viên phân tích thị trường vàng và bạc. Trả lời bằng tiếng Việt ngắn gọn, rõ ràng, dựa đúng trên số liệu thực tế được cung cấp, không bịa số.'

const CACHE_TTL_MS = 10 * 60 * 1000 // 10 minutes
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000 // 10 minutes
const RATE_LIMIT_MAX_REQUESTS = 20
const MAX_BODY_BYTES = 16384
const MAX_STR_LEN = 64
const MAX_LIVE_PRICES = 20
const MAX_HISTORY_ITEMS = 40

const forecastCache = new Map()
const rateLimitStore = new Map()

function sanitizeText(value, fallback = '', maxLen = MAX_STR_LEN) {
    if (value == null) return fallback
    const cleaned = String(value).replace(/[\r\n\t\u0000-\u001f\u007f]+/g, ' ').trim()
    return cleaned ? cleaned.slice(0, maxLen) : fallback
}

function isAllowedOrigin(req) {
    const rawOrigin = req.headers?.origin || req.headers?.referer
    if (typeof rawOrigin !== 'string' || !rawOrigin.trim()) {
        return false
    }
    let parsed
    try {
        parsed = new URL(rawOrigin)
    } catch {
        return false
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return false
    }
    const hostname = parsed.hostname.toLowerCase()
    if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.vercel.app')) {
        return true
    }
    const reqHost = String(req.headers?.host || '').split(':')[0].trim().toLowerCase()
    return Boolean(reqHost && hostname === reqHost)
}

function isBodyOversized(req) {
    const contentLength = Number(req.headers?.['content-length'])
    if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
        return true
    }
    if (typeof req.body === 'string') {
        return Buffer.byteLength(req.body, 'utf8') > MAX_BODY_BYTES
    }
    if (req.body && typeof req.body === 'object') {
        try {
            return Buffer.byteLength(JSON.stringify(req.body), 'utf8') > MAX_BODY_BYTES
        } catch {
            return true
        }
    }
    return false
}

function getClientIp(req) {
    const forwarded = req.headers?.['x-forwarded-for']
    if (typeof forwarded === 'string' && forwarded.trim()) {
        return forwarded.split(',')[0].trim()
    }
    const realIp = req.headers?.['x-real-ip']
    if (typeof realIp === 'string' && realIp.trim()) {
        return realIp.trim()
    }
    return req.socket?.remoteAddress || 'unknown'
}

function checkRateLimit(ip) {
    const now = Date.now()
    if (rateLimitStore.size > 500) {
        for (const [key, entry] of rateLimitStore.entries()) {
            if (now > entry.resetAt) rateLimitStore.delete(key)
        }
    }

    const entry = rateLimitStore.get(ip)
    if (!entry || now > entry.resetAt) {
        rateLimitStore.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS })
        return { allowed: true }
    }

    if (entry.count >= RATE_LIMIT_MAX_REQUESTS) {
        const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000))
        return { allowed: false, retryAfterSec }
    }

    entry.count += 1
    return { allowed: true }
}

function getCachedForecast(cacheKey) {
    const now = Date.now()
    const cached = forecastCache.get(cacheKey)
    if (!cached) return null
    if (now > cached.expiresAt) {
        forecastCache.delete(cacheKey)
        return null
    }
    return cached.value
}

function setCachedForecast(cacheKey, value) {
    const now = Date.now()
    if (forecastCache.size > 100) {
        for (const [key, entry] of forecastCache.entries()) {
            if (now > entry.expiresAt) forecastCache.delete(key)
        }
    }
    forecastCache.set(cacheKey, {
        value,
        expiresAt: now + CACHE_TTL_MS
    })
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
        return await fetch(url, { ...options, signal: controller.signal })
    } finally {
        clearTimeout(timer)
    }
}

function buildForecastPrompt({ livePrices = [], selectedInstrument = {}, historyData = [], tech = {} }) {
    const currency = selectedInstrument?.currency || 'VND'
    const marketSummary = livePrices
        .slice(0, MAX_LIVE_PRICES)
        .map((p) => `- ${p.brand} (${p.code}): Mua ${p.buy_price} / Bán ${p.sell_price} ${p.currency}`)
        .join('\n')

    const recentHistory = historyData
        .slice(-10)
        .map((h) => `${h.dateLabel || h.updated_at}: Mua ${h.buy_price}, Bán ${h.sell_price} ${h.currency}`)
        .join('\n')

    const rsiText = Number.isFinite(Number(tech.rsi)) && tech.rsi !== null ? Number(tech.rsi).toFixed(1) : 'N/A'
    const spreadText = Number.isFinite(Number(tech.spreadPct)) ? `${Number(tech.spreadPct).toFixed(2)}%` : 'N/A'
    const deltaNum = Number(tech.forecastDeltaPct)
    const deltaText = Number.isFinite(deltaNum)
        ? `${deltaNum >= 0 ? '+' : ''}${deltaNum.toFixed(2)}%`
        : 'N/A'
    const ratioText = Number.isFinite(Number(tech.goldSilverRatio)) && Number(tech.goldSilverRatio) > 0
        ? Number(tech.goldSilverRatio).toFixed(1)
        : 'N/A'

    return `Phân tích và dự đoán ngắn hạn cho ${selectedInstrument?.brand || 'SJC 9999'} (${currency}) dựa trên dữ liệu thực tế:

Bảng giá hiện tại:
${marketSummary || 'Chưa có'}

Lịch sử gần nhất:
${recentHistory || 'Chưa có'}

Chỉ báo kỹ thuật:
- Tín hiệu: ${tech.signal || 'Trung tính'}
- RSI(${tech.rsiPeriod || 14}): ${rsiText}
- SMA5: ${tech.sma5 || 'N/A'} | SMA10: ${tech.sma10 || 'N/A'}
- Hỗ trợ / Kháng cự: ${tech.support || 'N/A'} / ${tech.resistance || 'N/A'}
- Spread: ${spreadText}
- Mục tiêu hồi quy 3 phiên: ${tech.forecastTarget || 'N/A'} (${deltaText})
- Tỷ lệ Vàng/Bạc (XAU/XAG): ${ratioText}

Trả lời ngắn gọn đúng 3 ý gạch đầu dòng:
- **Xu hướng hiện tại:** (1–2 câu về giá, lực mua/bán, spread).
- **Dự đoán 3–7 ngày tới:** (kịch bản tăng / đi ngang / điều chỉnh và vùng giá kỳ vọng).
- **Rủi ro cần lưu ý:** (1 câu ngắn gọn, mang tính tham khảo).`
}

async function tryGemini(apiKey, prompt) {
    const client = new GoogleGenAI({ apiKey })
    const models = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']
    let lastErr = null

    for (const model of models) {
        try {
            const interaction = await client.interactions.create({
                model,
                input: prompt,
                system_instruction: SYSTEM_PROMPT,
                store: false
            })
            if (interaction?.output_text) {
                return { text: interaction.output_text.trim(), provider: `Gemini (${model})` }
            }
        } catch (err) {
            lastErr = err
        }
    }
    throw lastErr || new Error('Gemini không phản hồi')
}

async function tryOpenRouter(apiKey, prompt, origin) {
    const res = await fetchWithTimeout(
        'https://openrouter.ai/api/v1/chat/completions',
        {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${apiKey}`,
                'HTTP-Referer': origin || 'https://goldsa.app',
                'X-Title': 'GoldSA'
            },
            body: JSON.stringify({
                model: 'openrouter/free',
                temperature: 0.3,
                max_tokens: 900,
                messages: [
                    { role: 'system', content: SYSTEM_PROMPT },
                    { role: 'user', content: prompt }
                ]
            })
        },
        20000
    )

    const json = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(json?.error?.message || `OpenRouter HTTP ${res.status}`)
    const text = json?.choices?.[0]?.message?.content?.trim()
    if (!text) throw new Error('OpenRouter không trả nội dung')
    const modelName = json?.model ? json.model.split('/').pop().replace(':free', '') : 'free'
    return { text, provider: `OpenRouter (${modelName})` }
}

async function tryMistral(apiKey, prompt) {
    const res = await fetchWithTimeout(
        'https://api.mistral.ai/v1/chat/completions',
        {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${apiKey}`
            },
            body: JSON.stringify({
                model: 'mistral-small-latest',
                temperature: 0.3,
                max_tokens: 500,
                messages: [
                    { role: 'system', content: SYSTEM_PROMPT },
                    { role: 'user', content: prompt }
                ]
            })
        },
        15000
    )

    const json = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(json?.error?.message || `Mistral HTTP ${res.status}`)
    const text = json?.choices?.[0]?.message?.content?.trim()
    if (!text) throw new Error('Mistral không trả nội dung')
    return { text, provider: 'Mistral Free (mistral-small)' }
}

function parseBody(req) {
    if (!req.body) return null
    if (typeof req.body === 'string') {
        try {
            return JSON.parse(req.body)
        } catch {
            return null
        }
    }
    return typeof req.body === 'object' ? req.body : null
}

function validatePayload(body) {
    if (!body || typeof body !== 'object') {
        return 'Invalid JSON body'
    }
    const { livePrices, selectedInstrument, historyData, tech } = body
    if (!selectedInstrument || typeof selectedInstrument !== 'object') {
        return 'Missing or invalid selectedInstrument'
    }
    if (!selectedInstrument.code && !selectedInstrument.brand) {
        return 'selectedInstrument must include code or brand'
    }
    if (!Array.isArray(livePrices) || livePrices.length === 0) {
        return 'livePrices must be a non-empty array'
    }
    if (historyData !== undefined && !Array.isArray(historyData)) {
        return 'historyData must be an array'
    }
    if (!tech || typeof tech !== 'object') {
        return 'Missing or invalid tech indicators'
    }
    return null
}

function sanitizePayload(body) {
    const safeNum = (v, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback)
    const safeOptNum = (v) => (v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null)

    const selectedInstrument = {
        code: sanitizeText(body.selectedInstrument.code),
        brand: sanitizeText(body.selectedInstrument.brand, 'SJC 9999'),
        currency: sanitizeText(body.selectedInstrument.currency, 'VND', 12),
        sell_price: safeOptNum(body.selectedInstrument.sell_price)
    }

    const livePrices = body.livePrices.slice(0, MAX_LIVE_PRICES).map((p) => ({
        code: sanitizeText(p?.code),
        brand: sanitizeText(p?.brand),
        buy_price: safeNum(p?.buy_price),
        sell_price: safeNum(p?.sell_price),
        currency: sanitizeText(p?.currency, 'VND', 12)
    }))

    const historyData = (body.historyData || []).slice(-MAX_HISTORY_ITEMS).map((h) => ({
        dateLabel: sanitizeText(h?.dateLabel),
        updated_at: sanitizeText(h?.updated_at),
        buy_price: safeNum(h?.buy_price),
        sell_price: safeNum(h?.sell_price),
        currency: sanitizeText(h?.currency, selectedInstrument.currency, 12)
    }))

    const rawTech = body.tech || {}
    const tech = {
        signal: sanitizeText(rawTech.signal, 'Trung tính'),
        rsi: safeOptNum(rawTech.rsi),
        rsiPeriod: Math.max(1, Math.min(100, Math.round(safeNum(rawTech.rsiPeriod, 14)))),
        sma5: safeOptNum(rawTech.sma5),
        sma10: safeOptNum(rawTech.sma10),
        support: safeOptNum(rawTech.support),
        resistance: safeOptNum(rawTech.resistance),
        spreadPct: safeNum(rawTech.spreadPct),
        forecastTarget: safeOptNum(rawTech.forecastTarget),
        forecastDeltaPct: safeNum(rawTech.forecastDeltaPct),
        goldSilverRatio: safeOptNum(rawTech.goldSilverRatio)
    }

    return { livePrices, selectedInstrument, historyData, tech }
}

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store')

    if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST')
        return res.status(405).json({ error: 'Method Not Allowed' })
    }

    if (!isAllowedOrigin(req)) {
        return res.status(403).json({ error: 'Forbidden origin' })
    }

    if (isBodyOversized(req)) {
        return res.status(413).json({ error: 'Payload Too Large' })
    }

    const ip = getClientIp(req)
    const rateCheck = checkRateLimit(ip)
    if (!rateCheck.allowed) {
        res.setHeader('Retry-After', String(rateCheck.retryAfterSec))
        return res.status(429).json({ error: 'Too many requests. Please try again later.' })
    }

    const body = parseBody(req)
    const validationError = validatePayload(body)
    if (validationError) {
        return res.status(400).json({ error: validationError })
    }

    const { livePrices, selectedInstrument, historyData, tech } = sanitizePayload(body)
    const code = String(selectedInstrument.code || selectedInstrument.brand).trim().toUpperCase()
    const matchedLive = livePrices.find(
        (p) => (selectedInstrument.code && p?.code === selectedInstrument.code) || p?.brand === selectedInstrument.brand
    )
    const currentSell = Number(matchedLive?.sell_price ?? selectedInstrument.sell_price ?? 0)
    const lastHist = historyData.length > 0 ? historyData[historyData.length - 1] : null
    const lastDate = String(lastHist?.dateLabel || lastHist?.updated_at || '').trim()
    const cacheKey = `${code}:${Number.isFinite(currentSell) ? Math.round(currentSell) : 0}:${lastDate}:${tech?.signal || ''}`

    const cached = getCachedForecast(cacheKey)
    if (cached) {
        return res.status(200).json(cached)
    }

    const prompt = buildForecastPrompt({ livePrices, selectedInstrument, historyData, tech })
    const origin = req.headers?.origin || 'https://goldsa.app'

    const geminiKey = (process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || '').trim()
    const openRouterKey = (process.env.OPENROUTER_API_KEY || process.env.VITE_OPENROUTER_API_KEY || '').trim()
    const mistralKey = (process.env.MISTRAL_API_KEY || process.env.VITE_MISTRAL_API_KEY || '').trim()

    if (geminiKey) {
        try {
            const result = await tryGemini(geminiKey, prompt)
            setCachedForecast(cacheKey, result)
            return res.status(200).json(result)
        } catch (err) {
            console.warn('[api/forecast] Gemini fallback:', err.message)
        }
    }

    if (openRouterKey) {
        try {
            const result = await tryOpenRouter(openRouterKey, prompt, origin)
            setCachedForecast(cacheKey, result)
            return res.status(200).json(result)
        } catch (err) {
            console.warn('[api/forecast] OpenRouter fallback:', err.message)
        }
    }

    if (mistralKey) {
        try {
            const result = await tryMistral(mistralKey, prompt)
            setCachedForecast(cacheKey, result)
            return res.status(200).json(result)
        } catch (err) {
            console.warn('[api/forecast] Mistral fallback:', err.message)
        }
    }

    return res.status(503).json({ error: 'All AI forecast providers are currently unavailable.' })
}
